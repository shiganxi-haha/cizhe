window.CizheLibrary.ready.then(lib=>{
  "use strict";
  const localStorage=lib.storage;
  const learn=window.CizheLearning;

  // 词汇页一次渲染多少个分组。按时间分组时一天一组，背半年就是一百多个盒子，
  // 一次全铺出来等于把上万行 DOM 一次塞进页面。
  const WORDS_GROUP_PAGE = 12;
  // 生词卡页一次铺多少张。一万词全铺进去，光 innerHTML 解析就要十几秒。
  const STUDY_CARD_PAGE = 60;
  const WORD_CATEGORIES_KEY = "cizhe.words.categories.v1";
  // 一个词最多挂几条标签。放在这里是因为 state 初始化时就会读词、归一标签，
  // 常量写在下面会撞上暂时性死区，整个词库被 try/catch 吞成空数组。
  const MAX_WORD_TAGS = 8;
  const SETTINGS_KEY = "cizhe.settings.v1";
  const API_CONFIG_KEY = "cizhe.deepseek.v1";
  const GUIDE_TIP_KEY = "cizhe.guide.tip.v1";
  // 视频取词：浏览器扩展把词递过来，但写入仍然由站点自己做——
  // 配额提示、云端同步、分类补齐都还走原有的路，扩展绕过这些会留下静默丢词的口子。
  const VIDEO_CAPTURE_KEY = "cizhe.video.capture.v1";
  const VIDEO_SEEN_KEY = "cizhe.video.seen.v1";
  // 引导条只该出现一次：关掉就记住，后来也不会因为「还没用过」再冒出来。
  const VIDEO_GUIDE_KEY = "cizhe.video.guide.v1";
  const VIDEO_CATEGORY = "看视频";
  const VIDEO_MAX_ITEMS = 300;
  const VIDEO_SEEN_LIMIT = 400;
  // 英文单词或两三个词的短语；不接受数字、标点打头和超长串。
  const VIDEO_TERM_RE = /^[A-Za-z][A-Za-z'’\-]{0,29}(?: [A-Za-z][A-Za-z'’\-]{0,29}){0,2}$/;
  // 划词（扩展在任意网页上收的词）：短语最多 6 个词，和划词浮层的上限一致；分类单独一个「划词」。
  const SELECTION_CATEGORY = "划词";
  const SELECTION_TERM_RE = /^[A-Za-z][A-Za-z'’\-]{0,29}(?: [A-Za-z][A-Za-z'’\-]{0,29}){0,5}$/;
  const OCR_SCRIPT_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
  const CROP_MAX_SIDE = 2400;
  const CROP_MIN_SIZE = 0.05;
  // 自动揭开的秒数上限。预设是 2 秒 / 5 秒，自定义落在这个区间里。
  // 同样要写在 state 之前：loadSettings 初始化时就要用它做清洗。
  const REVEAL_MAX_SECONDS = 60;

  // 更新日志的唯一数据源：发新版本时只在这张表最前面加一条，APP_VERSION 自动跟着走。
  // 每条只填三个字段——kind 限 new / improve / fix，module 限五个模块名，text 一句话。
  const CHANGELOG = [
    {
      v:64,date:"2027-01-01",title:"划词就查，顺手进生词卡",
      items:[
        {kind:"new",module:"词库",text:"首页和阅读器里选中一个英文词或短语，选区旁直接弹出中文释义，点「＋ 生词卡」就收进词库，来源记为划词。"},
        {kind:"new",module:"词库",text:"装上新版扩展后，任意网页上也能这样划词：译文随即弹出，收下的词回到遮词时自动进「划词」分类，可继续用原句练习复习。"},
        {kind:"improve",module:"阅读",text:"划词只认英文词和短语（最多 6 个词），整句拖选不打扰；词已在卡里会直接显示「已在生词卡」并给出入口。"}
      ]
    },
    {
      v:63,date:"2026-12-26",title:"从你读过的句子开始",
      items:[
        {kind:"new",module:"复习",text:"原句练习可以分步提示、对照两个语境、安排下一次复习，也可以专练论文里的搭配。"},
        {kind:"new",module:"阅读",text:"手动收词、稍后补释义、读完练三句。文章和视频都有出处可回看。"},
        {kind:"improve",module:"界面",text:"首页收起筛选和引导，在更多菜单里可找到已掌握、完整备份与示例。"},
        {kind:"fix",module:"数据",text:"统一词库与恢复事务，访客和账号分开保存。初次登录前想带走本机内容，请先导出完整备份。"}
      ]
    },
    {
      v: 62,
      date: "2026-12-11",
      title: "首页多了「看视频收词」的入口",
      items: [
        { kind: "new", module: "词库", text: "首页顶上会有一条引导，点「怎么装」能看到三步安装说明和扩展下载——之前不装扩展的人完全不知道有这功能" },
        { kind: "new", module: "词库", text: "说明里把三种用法写清了：字幕里点词当场收、菜单「收本集生词」扫整集、回来说一句「挑一下」再挑" },
        { kind: "improve", module: "词库", text: "这条引导只出现一次：关掉、或者库里已经有「看视频」的词，就不再冒出来" }
      ]
    },
    {
      v: 61,
      date: "2026-12-11",
      title: "拍照导入：页眉和页码不再混进候选",
      items: [
        { kind: "improve", module: "导入", text: "词表页顶端的章名（Chapter 3 · The Heart）、底端的页码会自动不勾选，并标上「页眉/页码」，候选区一下子少掉四五条" },
        { kind: "improve", module: "导入", text: "想收回来就点「全选」；整页都像目录时判据会自动退让，不会把真词划走" }
      ]
    },
    {
      v: 60,
      date: "2026-12-11",
      title: "同步出错时有退路：用云端那一版覆盖本机",
      items: [
        { kind: "new", module: "词库", text: "账号面板里多了「用云端覆盖本机」：先列出两边的差异（会删掉哪些词、会补进哪些词），确认了才动" },
        { kind: "improve", module: "词库", text: "覆盖前自动在本机留一份备份；云端那份是空的就不执行，不会把词库清空" }
      ]
    },
    {
      v: 59,
      date: "2026-12-11",
      title: "大词库不再卡，词库位置自己说了算",
      items: [
        { kind: "new", module: "词库", text: "已掌握页多了「词库存放位置」：可以随时把词库搬到浏览器数据库，也可以搬回来；词多到搬不回去时，按钮会说明原因" },
        { kind: "improve", module: "词库", text: "词库超过三千个词会提醒一次（只提一次），不用等到写满才动手" },
        { kind: "improve", module: "词库", text: "词汇页一次先铺 12 个盒子、每组 50 行，生词卡一次先铺 60 张——上万词也点得动，需要时再往下展开" }
      ]
    },
    {
      v: 58,
      date: "2026-12-11",
      title: "词库不再受 5MB 限制",
      items: [
        { kind: "improve", module: "词库", text: "词库写到本机存不下时，自己整份搬到浏览器数据库（IndexedDB），不再停在「存储已满」上——医学词库上万词也不用先清数据" },
        { kind: "improve", module: "词库", text: "转存是整体搬家、只存一份；刷新回来照样先读回来再显示，不会出现先空一下再冒出来" }
      ]
    },
    {
      v: 57,
      date: "2026-12-11",
      title: "整集扫词",
      items: [
        { kind: "new", module: "词库", text: "扩展的视频菜单里多了「收本集生词」：扫一遍整条字幕轨，把这一集出现的词按出现次数排好递过来" },
        { kind: "improve", module: "词库", text: "候选区每行写「出现 N 次」和第一次出现的时间点，先挑高频的收" },
        { kind: "improve", module: "词库", text: "同一个词的不同形态不重复收：studies 认出卡里的 study，diagnoses 也认得出 diagnosis" },
        { kind: "fix", module: "词库", text: "视频递来的词处理完就从待办队列里清掉，不会每次打开词库都把同一批重递一遍" },
        { kind: "fix", module: "词库", text: "在别的标签页点「挑一下」也一定会切到导入页，不再因为词库页在后台而停在原处" }
      ]
    },
    {
      v: 56,
      date: "2026-12-11",
      title: "看视频时顺手收词",
      items: [
        { kind: "new", module: "词库", text: "装了取词扩展后，在视频字幕上点一个词就进词库：带那句原文，来源写「字幕 · YouTube/视频ID · 03:12」，归到「看视频」" },
        { kind: "new", module: "词库", text: "整集扫出来的词先攒着，首页顶上会出现「从视频收到 N 个词」，回来点「挑一下」再决定收哪些" },
        { kind: "improve", module: "词库", text: "同一个词、同一分钟重复点不会重复入库；已经在卡里的词会回一句「已在单词卡」，不再静默跳过" }
      ]
    },
    {
      v: 55,
      date: "2026-12-10",
      title: "识别到几个，说清楚",
      items: [
        { kind: "improve", module: "导入", text: "每次导入都提示「识别到 N 个词，其中 K 个已在单词卡，新词 M 个」，不再只在有重复时才弹" },
        { kind: "fix", module: "导入", text: "已在单词卡的数量按词算，不按出现次数算；同一个词在页面上出现三次也不再算成三个" },
        { kind: "improve", module: "导入", text: "去重只比单词卡，不跟词书比——词书里的词只要还没进卡，照样会被提出来" }
      ]
    },
    {
      v: 54,
      date: "2026-12-10",
      title: "「怎么只有几个词」说清楚了",
      items: [
        { kind: "improve", module: "导入", text: "候选区会写明有几个词已在词库，点「看看是哪些」能展开列出，不再只留一个数字" },
        { kind: "improve", module: "导入", text: "被词库全部跳过、或一个词都没提出来时，也把识别到的字数摆出来，一眼分清是照片没读出来还是都重复了" }
      ]
    },
    {
      v: 53,
      date: "2026-12-10",
      title: "手机上也能按天看词",
      items: [
        { kind: "new", module: "词库", text: "词汇页的分组多了「按时间」：一天一组，组头写「今天 / 昨天 / 12月9日」和当天几个词" },
        { kind: "improve", module: "词库", text: "筛到「已掌握」再点按时间，就是按哪天背会的看——手机上没有「已掌握」独立页的入口，走这条" }
      ]
    },
    {
      v: 52,
      date: "2026-12-10",
      title: "已掌握的词，按天排",
      items: [
        { kind: "new", module: "词库", text: "已掌握页多了「按时间」：一天一组从今天往回排，组头写着「今天 / 昨天 / 12月9日」和当天背会几个词" },
        { kind: "new", module: "词库", text: "顶上一条概览：从哪天开始背、几天有记录、一共多少个词" },
        { kind: "improve", module: "词库", text: "想找某个词可以切到「按字母」；两种排法会记住，下次进来还是上次那个" }
      ]
    },
    {
      v: 51,
      date: "2026-12-10",
      title: "导入后释义一次补齐",
      items: [
        { kind: "fix", module: "导入", text: "导入后自动补中文释义不再只补前 24 个，一批多少就补多少" },
        { kind: "improve", module: "导入", text: "补全时显示进度；翻译接口限流或超时会停下说明，点「补全释义」可以接着补" }
      ]
    },
    {
      v: 50,
      date: "2026-12-10",
      title: "四角框能自己找页边",
      items: [
        { kind: "improve", module: "导入", text: "「四角拉正」里加了「自动找页边」：点一下四个点就贴到纸张边缘，再拖几下微调" },
        { kind: "improve", module: "导入", text: "整页扫描、或在浅色桌面上拍的照片分不出纸和底色，会直接提示手动拖，不乱套框" }
      ]
    },
    {
      v: 49,
      date: "2026-12-10",
      title: "斜着拍的页面能拉正了",
      items: [
        { kind: "new", module: "导入", text: "拍照裁切多了「四角拉正」：四个点拖到页面四角，斜拍、带透视的照片会被拉平成正面再识别" },
        { kind: "improve", module: "导入", text: "四角拖成交叉或凹进去的形状会拦住并提示，不会把文字切成两半；转 90° 时四个点跟着一起转" },
        { kind: "improve", module: "导入", text: "矩形框选照旧，两种方式随时切换，拖偏二三十像素也不影响识别" }
      ]
    },
    {
      v: 48,
      date: "2026-12-09",
      title: "揭开后停几秒再翻",
      items: [
        { kind: "improve", module: "背诵", text: "「揭开后自动下一张」改成可填秒数：关 / 2 秒 / 5 秒 / 自定义，默认关、停在当前这张" },
        { kind: "new", module: "背诵", text: "答案露出来后翻页条会倒数「N 秒后下一张」，中途点一下卡片就不再自动翻" }
      ]
    },
    {
      v: 47,
      date: "2026-12-09",
      title: "遮住的部分会自己露出来",
      items: [
        { kind: "new", module: "背诵", text: "遮住中文或英文后，2 秒 / 5 秒 / 自定义秒数到点自动显示，先自己回想一遍再对答案" },
        { kind: "new", module: "背诵", text: "遮罩上会倒数，底下一条细线走完就揭开；点一下也能立刻看" }
      ]
    },
    {
      v: 45,
      date: "2026-12-09",
      title: "拍照导入修好了",
      items: [
        { kind: "fix", module: "导入", text: "照片一半落在阴影里时那一半整片认不出来：88 词的样张原来只认出 42 个，现在 86 个" },
        { kind: "improve", module: "导入", text: "识别前先把光照拉平，阴影和暗角不再吃掉文字" },
        { kind: "improve", module: "导入", text: "词表不再丢两字母词、不套散文的停用词表，单次上限从 100 提到 400" },
        { kind: "improve", module: "导入", text: "导入后直接告诉你识别了多少、收入多少、多少已在词库" }
      ]
    },
    {
      v: 44,
      date: "2026-12-09",
      title: "12 月更新",
      items: [
        { kind: "new", module: "词库", text: "自建分类，一个词可挂多个标签" },
        { kind: "new", module: "词库", text: "单词可标重点，能只背重点" },
        { kind: "new", module: "导入", text: "导入时直接选分类" },
        { kind: "new", module: "背诵", text: "按「分类 + 掌握状态」筛着背，已掌握可放回" },
        { kind: "new", module: "词库", text: "词库索引按来源分组，可从文章框选挑词" },
        { kind: "new", module: "词库", text: "可导出 Anki / Quizlet 词表" },
        { kind: "new", module: "设置", text: "更新后首次打开会提示改了什么，设置旁可查完整日志" },
        { kind: "improve", module: "阅读器", text: "版面解析重写，表格、多栏、标题不再串行" },
        { kind: "fix", module: "导入", text: "空导入不再谎报成功" },
        { kind: "fix", module: "词库", text: "旧备份缺分类字段时不再清空本机分类" }
      ]
    }
  ];
  const APP_VERSION = CHANGELOG.length ? String(CHANGELOG[0].v) : "1";
  const RELEASE_KINDS = [
    { key: "new", label: "新增" },
    { key: "improve", label: "改进" },
    { key: "fix", label: "修复" }
  ];
  const RELEASE_SEEN_KEY = "cizhe.release.seen.v1";
  const RELEASE_POP_KEY = "cizhe.release.pop.v1";

  const OCR_LANGS = {
    eng: {
      label: "英文",
      workers: ["eng"],
      note: "只认英文字母，速度最快，适合英文书页与文献。"
    },
    chi_sim: {
      label: "中文",
      workers: ["chi_sim"],
      note: "只认简体中文。中文模型比英文大得多，首次识别要下载模型、等待更久；识别出的是中文文本，不会提取英文生词。"
    },
    "eng+chi_sim": {
      label: "中英",
      workers: ["eng", "chi_sim"],
      note: "中英文一起认，适合中英对照的教材和双语论文。中文模型首次下载较慢，识别速度也比只认英文慢。"
    }
  };

  // 一个预设 = 一套协议 + 默认地址 + 默认模型 + 密钥入口。
  // protocol 决定请求怎么发：openai 走 /chat/completions（Bearer），anthropic 走原生 /messages（x-api-key）。
  const API_PROVIDERS = {
    deepseek: {
      label: "DeepSeek",
      mark: "D",
      protocol: "openai",
      baseUrl: "https://api.deepseek.com",
      model: "deepseek-chat",
      models: ["deepseek-chat", "deepseek-reasoner"],
      keyPlaceholder: "sk-...",
      keyUrl: "https://platform.deepseek.com/api_keys",
      keyUrlTitle: "打开 DeepSeek 开放平台",
      keyUrlHint: "登录后创建或管理 API Key",
      endpointHint: "可填基础地址或带 <code>/v1</code> 的地址，应用会自动补 <code>/chat/completions</code>。",
      note: "国内直连最稳，支持余额查询。deepseek-chat 便宜够用，deepseek-reasoner 更慢也更贵。",
      consoleName: "DeepSeek 开放平台",
      balance: true
    },
    openai: {
      label: "OpenAI",
      mark: "O",
      protocol: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-5-mini",
      models: ["gpt-6-luna", "gpt-5-mini", "gpt-5-nano", "gpt-5.1", "gpt-4o-mini"],
      keyPlaceholder: "sk-proj-...",
      keyUrl: "https://platform.openai.com/api-keys",
      keyUrlTitle: "打开 OpenAI 平台",
      keyUrlHint: "创建 API Key，并确认账户有余额",
      endpointHint: "填到 <code>/v1</code> 即可，应用会自动补 <code>/chat/completions</code>。国内访问通常需要代理。",
      note: "ChatGPT 背后的官方接口。GPT-5 之后的部分模型不接受自定义 temperature 与 max_tokens，应用会自动换用 max_completion_tokens 重试。不提供余额查询。",
      consoleName: "OpenAI 平台",
      balance: false
    },
    anthropic: {
      label: "Claude",
      mark: "C",
      protocol: "anthropic",
      baseUrl: "https://api.anthropic.com/v1",
      model: "claude-haiku-5-5",
      models: ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-1"],
      keyPlaceholder: "sk-ant-api03-...",
      keyUrl: "https://console.anthropic.com/settings/keys",
      keyUrlTitle: "打开 Claude Console",
      keyUrlHint: "创建 API Key，并给账户充值",
      endpointHint: "填到 <code>/v1</code> 即可，应用会自动补 <code>/messages</code>。",
      note: "用 x-api-key + anthropic-version 鉴权，已带上浏览器直连所需的请求头；system 提示词走顶层字段。claude-haiku-5-5 最便宜最快，适合逐词释义。不提供余额查询。",
      consoleName: "Claude Console",
      balance: false
    },
    gemini: {
      label: "Gemini",
      mark: "G",
      protocol: "openai",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-3.8-flash",
      models: ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-4-hydrogen", "gemini-3.1-pro-preview"],
      keyPlaceholder: "AIza...",
      keyUrl: "https://aistudio.google.com/app/apikey",
      keyUrlTitle: "打开 Google AI Studio",
      keyUrlHint: "用 Google 账号创建 API Key",
      endpointHint: "填 Google 的 OpenAI 兼容地址即可，应用会自动补 <code>/chat/completions</code>。",
      note: "走 Google 官方的兼容端点，密钥是 AI Studio 里 AIza 开头的那串。免费额度较宽松，flash 系列最划算。不提供余额查询。",
      consoleName: "Google AI Studio",
      balance: false
    },
    moonshot: {
      label: "Moonshot",
      mark: "M",
      protocol: "openai",
      baseUrl: "https://api.moonshot.cn/v1",
      model: "moonshot-v1-8k",
      models: ["moonshot-v1-8k", "moonshot-v1-32k", "kimi-latest"],
      keyPlaceholder: "sk-...",
      keyUrl: "https://platform.moonshot.cn/console/api-keys",
      keyUrlTitle: "打开 Moonshot 开放平台",
      keyUrlHint: "登录后创建 API Key",
      endpointHint: "填到 <code>/v1</code> 即可，应用会自动补 <code>/chat/completions</code>。",
      note: "Kimi 的官方接口，兼容 OpenAI 协议，中文释义比较自然。不提供余额查询。",
      consoleName: "Moonshot 控制台",
      balance: false
    },
    custom: {
      label: "自定义接口",
      mark: "API",
      protocol: "openai",
      baseUrl: "",
      model: "",
      models: [],
      keyPlaceholder: "sk-...（代理可留空）",
      keyUrl: "",
      keyUrlTitle: "",
      keyUrlHint: "",
      endpointHint: "填任意 OpenAI 兼容地址（OpenRouter、通义千问兼容模式、硅基流动、本地 Ollama 等），应用会自动补 <code>/chat/completions</code>。",
      note: "用于接自建代理或中转站。密钥按需填写，地址要能直接接受 /chat/completions 请求。",
      consoleName: "",
      balance: false
    }
  };

  const API_PRESETS = Object.fromEntries(
    Object.entries(API_PROVIDERS).map(([key, provider]) => [
      key,
      { baseUrl: provider.baseUrl, model: provider.model, protocol: provider.protocol }
    ])
  );

  const API_PROVIDER_LABELS = Object.fromEntries(
    Object.entries(API_PROVIDERS).map(([key, provider]) => [key, provider.label])
  );

  const API_MODEL_OPTIONS = Object.fromEntries(
    Object.entries(API_PROVIDERS).map(([key, provider]) => [key, provider.models])
  );

  function providerInfo(preset) {
    return API_PROVIDERS[preset] || API_PROVIDERS.custom;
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

  // 细致度只影响提示词与 token 预算，不伪造接口参数。
  const DETAIL_LEVELS = {
    brief: {
      label: "精简",
      tokenScale: 0.7,
      temperature: 0.15,
      meaning: "释义只保留最相关的一个义项，例句不超过 14 个单词。",
      proofread: "只报告明显的拼写错误（形近字母、连字、大小写），不要检查释义措辞。"
    },
    standard: {
      label: "标准",
      tokenScale: 1,
      temperature: 0.2,
      meaning: "释义保留最相关的 1-2 个义项，例句不超过 22 个单词。",
      proofread: "拼写错误与明显的中文释义错别字都要报告，没有把握就跳过。"
    },
    detailed: {
      label: "细致",
      tokenScale: 1.45,
      temperature: 0.3,
      meaning: "释义可保留 2-3 个义项并补充一个常见搭配；例句不超过 26 个单词，可以比原句稍难。",
      proofread: "除了拼写和错别字，还要检查词形、单复数与专有名词大小写；仍然只报告有把握的问题。"
    }
  };

  const DISPLAY_DEFAULTS = {
    theme: "paper",
    systemLight: "paper",
    systemDark: "night",
    typeScale: "standard",
    density: "cozy",
    motion: true,
    pageTransition: "push",
    showPhonetic: true,
    showSource: true,
    showContext: true,
    showExample: true,
    showExampleZh: true,
    showTools: true
  };

  const THEMES = ["paper", "plain", "night", "black"];
  const PAGE_TRANSITIONS = ["push", "fade", "zoom", "none"];

  const STOP_WORDS = new Set(`
    a about above after again against all am an and any are aren't as at be because been before
    being below between both but by can can't cannot could couldn't did didn't do does doesn't
    doing don't down during each few for from further had hadn't has hasn't have haven't having
    he he'd he'll he's her here here's hers herself him himself his how how's i i'd i'll i'm
    i've if in into is isn't it it's its itself just let's me more most mustn't my myself no nor
    not of off on once only or other ought our ours ourselves out over own same shan't she she'd
    she'll she's should shouldn't so some such than that that's the their theirs them themselves
    then there there's these they they'd they'll they're they've this those through to too under
    until up very was wasn't we we'd we'll we're we've were weren't what what's when when's where
    where's which while who who's whom why why's with won't would wouldn't you you'd you'll you're
    you've your yours yourself yourselves also may might must shall will upon among within without
    one two three four five six seven eight nine ten us use used using per via etc
  `.trim().split(/\s+/));

  // 词表页顶端/底端会印 running head 与页码（「Chapter 3 · The Heart」「Page 42」），
  // 扫成候选就得多点五下去掉。这些词只在页首/页尾那两行里当页眉信号用，
  // 正文中间出现 page / chapter 一律不动。
  const CHROME_LINE_WORDS = new Set(`
    page pages chapter chap unit units lesson lessons section sections part parts book volume vol
    appendix module topic vocabulary word words list exercise exercises grade level total score
    date name class number review contents index answer answers key practice test quiz
  `.trim().split(/\s+/));

  const BUILT_IN_MEANINGS = {
    resilient: "有韧性的；能迅速恢复的",
    subtle: "微妙的；不易察觉的",
    retain: "保留；记住",
    deliberate: "深思熟虑的；故意的",
    procrastinate: "拖延",
    ambiguous: "模棱两可的；含糊的",
    inevitable: "不可避免的",
    coherent: "连贯的；条理清楚的",
    compelling: "令人信服的；引人入胜的",
    reluctant: "不情愿的；勉强的",
    perceive: "察觉；理解",
    perspective: "视角；观点",
    insight: "洞察力；深刻理解",
    threshold: "门槛；临界点",
    constraint: "限制；约束",
    accommodate: "容纳；适应；顾及",
    acknowledge: "承认；确认收到",
    advocate: "提倡；拥护者",
    alleviate: "减轻；缓解",
    ambiguous: "模棱两可的",
    anticipate: "预期；预料",
    arbitrary: "任意的；武断的",
    assess: "评估；判断",
    assumption: "假设；假定",
    attribute: "把……归因于；特征",
    authentic: "真实的；可信的",
    coherent: "连贯的",
    comprehensive: "全面的；综合的",
    conceive: "构想；设想",
    consistent: "一致的；持续的",
    controversy: "争议；争论",
    conventional: "传统的；常规的",
    crucial: "至关重要的",
    cumulative: "累积的",
    deteriorate: "恶化；变坏",
    differentiate: "区分；使不同",
    diminish: "减少；削弱",
    distinguish: "区分；辨别",
    diverse: "多样的；不同的",
    elaborate: "详尽说明；精心制作的",
    emerge: "出现；显露",
    empirical: "以经验为依据的；实证的",
    enhance: "增强；提高",
    equivalent: "等同的；等价物",
    ethical: "道德的；伦理的",
    evaluate: "评价；评估",
    evident: "明显的；清楚的",
    exaggerate: "夸大；夸张",
    facilitate: "促进；使便利",
    feasible: "可行的",
    fluctuate: "波动；起伏",
    fundamental: "根本的；基础的",
    hypothesis: "假设；假说",
    implement: "实施；执行",
    imply: "暗示；意味着",
    incentive: "激励；动机",
    indicate: "表明；指出",
    inevitable: "不可避免的",
    infer: "推断；推论",
    inherent: "固有的；内在的",
    innovative: "创新的",
    interpret: "解释；理解",
    intuitive: "直觉的；易懂的",
    justify: "证明……合理；为……辩护",
    maintain: "维持；主张",
    manipulate: "操纵；巧妙处理",
    mechanism: "机制；原理",
    mitigate: "减轻；缓和",
    modify: "修改；调整",
    notion: "概念；看法",
    objective: "客观的；目标",
    obtain: "获得；得到",
    obstacle: "障碍；阻碍",
    perceive: "察觉；理解",
    persistent: "持续的；坚持不懈的",
    plausible: "看似合理的；可信的",
    preliminary: "初步的；预备性的",
    presume: "推测；假定",
    prevalent: "普遍的；流行的",
    profound: "深刻的；深远的",
    promote: "促进；推广",
    prospect: "前景；可能性",
    reinforce: "加强；强化",
    relevant: "相关的；切题的",
    resolve: "解决；决心",
    resource: "资源；资料",
    skeptical: "怀疑的",
    substantial: "大量的；实质性的",
    sustain: "维持；支撑",
    tentative: "暂定的；试探性的",
    transform: "改变；转变",
    undermine: "削弱；破坏",
    vague: "模糊的；不明确的",
    vulnerable: "脆弱的；易受伤害的"
  };

  const DEMO_WORDS = [
    {
      term: "resilient",
      phonetic: "rɪˈzɪliənt",
      meaning: "有韧性的；能迅速恢复的",
      context: "A resilient reader does not abandon a difficult book after the first confusing page.",
      example: "The team remained resilient after its first attempt failed.",
      exampleZh: "团队在第一次尝试失败后仍然保持韧性。",
      source: "示例卡"
    },
    {
      term: "retain",
      phonetic: "rɪˈteɪn",
      meaning: "保留；记住",
      context: "We retain more when a new word appears inside a meaningful sentence.",
      example: "Writing the word in context helps you retain it longer.",
      exampleZh: "把单词写在语境中能帮助你记得更久。",
      source: "示例卡"
    },
    {
      term: "deliberate",
      phonetic: "dɪˈlɪbərət",
      meaning: "深思熟虑的；故意的",
      context: "Her reading habit is not accidental; it is a deliberate daily practice.",
      example: "He made a deliberate choice to read for twenty minutes every morning.",
      exampleZh: "他刻意选择每天早上阅读二十分钟。",
      source: "示例卡"
    },
    {
      term: "subtle",
      phonetic: "ˈsʌtl",
      meaning: "微妙的；不易察觉的",
      context: "The difference between the two expressions is subtle but important.",
      example: "There is a subtle difference between being confident and being arrogant.",
      exampleZh: "自信与傲慢之间存在微妙的区别。",
      source: "示例卡"
    }
  ];

  const SAMPLE_TEXT = `The best reading habit is rarely dramatic. A resilient reader chooses a few difficult passages, returns to them deliberately, and does not confuse familiarity with real understanding. When a word feels subtle or uncertain, write it down with the sentence that made it memorable. A small, curated list is easier to retain than a large collection of words you have never had to use.`;

  const WORD_BOOKS = [
    {
      id: "gaokao",
      title: "高考词汇",
      badge: "高考",
      tone: "green",
      count: 3737,
      desc: "高中三年核心词，覆盖高考阅读、完形与写作。",
      file: "./data/wordbooks/gaokao.txt"
    },
    {
      id: "cet4",
      title: "四级词汇",
      badge: "CET-4",
      tone: "coral",
      count: 4188,
      desc: "四级常考词，阅读和听力里反复出现的那一批。",
      file: "./data/wordbooks/cet4.txt"
    },
    {
      id: "cet6",
      title: "六级词汇",
      badge: "CET-6",
      tone: "ink",
      count: 3991,
      desc: "六级进阶词，长难句和学术文章里的高频面孔。",
      file: "./data/wordbooks/cet6.txt"
    },
    {
      id: "kaoyan",
      title: "考研词汇",
      badge: "考研",
      tone: "sand",
      count: 5044,
      desc: "考研英语一、二的常见词，含学术语境常用表达。",
      file: "./data/wordbooks/kaoyan.txt"
    },
    {
      id: "medical",
      title: "医学词汇",
      badge: "医学",
      tone: "teal",
      count: 980,
      desc: "解剖、生理、病理、药理与临床常用术语，读文献和病例够用。",
      file: "./data/wordbooks/medical.txt"
    }
  ];

  const BOOK_PAGE_SIZE = 60;
  const BOOK_SORT_KEY = "cizhe.books.sort.v1";
  const ARCHIVE_GROUP_KEY = "cizhe.archive.group.v1";
  const BOOK_FREQ_FILE = "./data/wordbooks/exam-frequency.txt";

  const state = {
    words: lib.snapshot.words.map(normalizeWord),
    // 分类列表单独存：空分类要能留着。启动时会用词上的分类补齐（见 initWordCategories）。
    wordCategories: [],
    settings: loadSettings(),
    api: loadApiConfig(),
    apiBalance: {
      status: "idle",
      amount: "",
      currency: "CNY",
      granted: "",
      toppedUp: "",
      message: "",
      testedAt: 0
    },
    currentView: "study",
    viewTransitionBusy: false,
    search: "",
    studyIndex: 0,
    // 非单张模式下一共铺了多少张卡片；筛选一变就回到第一屏。
    studyLimit: STUDY_CARD_PAGE,
    candidates: [],
    // 视频里收到、还没确认入库的词。先攒着，用户回来再挑——扩展不应该替他决定收哪些。
    videoPending:lib.snapshot.pending || loadVideoPending(),
    // 最近处理过的「词 + 视频 + 秒数」，只用来防扩展重投，丢了最多多收一次。
    videoSeen:lib.snapshot.seen || loadVideoSeen(),
    candidateSource: "粘贴文本",
    // 上一次提取的统计（识别字数 / 新词数 / 已在词库数），用来解释「怎么只有几个词」。
    extractStats: null,
    skipOpen: false,
    // 导入时选的分类：这批词一起归到这个盒子里，"" = 未分类。
    candidateCategory: "",
    archiveFilter: "known",
    // 归档页怎么排：按时间（一天一组，看「哪天背会的」）还是按字母（回头找某个词）。
    archiveGroup: loadArchiveGroup(),
    // 生词卡按标签收窄：读文章时挑出来的那批词，回头只背这一批。
    studyTag: "",
    // 分类筛选："all" 全部 / "__uncat__" 未分类 / 其他是分类名。
    studyCategory: "all",
    // 看哪一批：active = 未掌握，known = 已掌握（同一个分类里两边都能看）。
    studyStatus: "active",
    // 只看重点：和标签是「与」的关系，两个都开就只留同时满足的。
    studyStarred: false,
    wordsStatus: "all",
    wordsTag: "",
    wordsStarred: false,
    wordsQuery: "",
    // 分组默认按用户自己的分类；也可以切回按来源（哪篇文章、哪本词书）。
    wordsGroupBy: "category",
    // 分类名列表单独存：空分类要能留着，不能只从词上反推。
    wordCategories: [],
    // 导出卡组：范围沿用词汇页的筛选，格式二选一，牌组名给个默认值但可改。
    deckFormat: "anki",
    deckName: "",
    // 空 = 沿用整个筛选；type 决定 key 是分类名还是来源分组 key，两者相交。
    deckScope: "",
    deckScopeType: "category",
    // 词库上限是一万多词，一次全铺进 DOM 会卡；每组先给一小批，需要再点。
    wordsLimits: {},
    // 已经铺出去多少个分组（时间视图一天一组，盒子能有上百个）。
    wordsGroupLimit: WORDS_GROUP_PAGE,
    books: {
      activeId: "",
      cache: new Map(),
      loadingIds: new Set(),
      errors: new Map(),
      query: "",
      filter: "all",
      pageSize: BOOK_PAGE_SIZE,
      selected: new Set(),
      sort: loadBookSort(),
      seed: Math.floor(Math.random() * 1e9),
      frequency: new Map(),
      freqStatus: "idle"
    },
    photoUrl: "",
    crop: null,
    ocrWorker: null,
    ocrRunning: false,
    aiBusy: false,
    // 候选释义的自动补全状态：{} 表示没在跑，跑起来后带 done / total / limited。
    meaningFill: null,
    review: {
      running: false,
      queued: false,
      issues: []
    },
    generatingWordIds: new Set(),
    // 自动揭开的计时器：换卡、切页、手动点开都要清，不然会对着旧卡片揭一次。
    revealTimer: null,
    revealTicker: null,
    // 揭开后翻页的计时器，和上面两个一起清。
    revealNextTimer: null,
    revealNextTicker: null
  };

  const elements = {
    views: [...document.querySelectorAll(".view")],
    viewButtons: [...document.querySelectorAll("[data-view-target]")],
    activeNavCount: document.querySelector("#activeNavCount"),
    heroCount: document.querySelector("#heroCount"),
    activeCount: document.querySelector("#activeCount"),
    knownCount: document.querySelector("#knownCount"),
    weekCount: document.querySelector("#weekCount"),
    wordGrid: document.querySelector("#wordGrid"),
    studyEmpty: document.querySelector("#studyEmpty"),
    searchEmpty: document.querySelector("#searchEmpty"),
    searchInput: document.querySelector("#searchInput"),
    clearSearchButton: document.querySelector("#clearSearchButton"),
    maskModeControl: document.querySelector("#maskModeControl"),
    autoNextToggle: document.querySelector("#autoNextToggle"),
    revealToggle: document.querySelector("#revealToggle"),
    revealLabel: document.querySelector("#revealLabel"),
    revealDelayControl: document.querySelector("#revealDelayControl"),
    revealCustomRow: document.querySelector("#revealCustomRow"),
    revealCustomInput: document.querySelector("#revealCustomInput"),
    revealNextControl: document.querySelector("#revealNextControl"),
    revealNextCustomRow: document.querySelector("#revealNextCustomRow"),
    revealNextInput: document.querySelector("#revealNextInput"),
    revealNextHint: document.querySelector("#revealNextHint"),
    studyPager: document.querySelector("#studyPager"),
    pagerCount: document.querySelector("#pagerCount"),
    pagerPrev: document.querySelector("#pagerPrev"),
    pagerNext: document.querySelector("#pagerNext"),
    loadDemoButton: document.querySelector("#loadDemoButton"),
    sourceInput: document.querySelector("#sourceInput"),
    importText: document.querySelector("#importText"),
    loadSampleTextButton: document.querySelector("#loadSampleTextButton"),
    extractTextButton: document.querySelector("#extractTextButton"),
    videoCaptureBar: document.querySelector("#videoCaptureBar"),
    videoCaptureText: document.querySelector("#videoCaptureText"),
    videoCaptureOpen: document.querySelector("#videoCaptureOpen"),
    videoCaptureDismiss: document.querySelector("#videoCaptureDismiss"),
    videoGuideBar: document.querySelector("#videoGuideBar"),
    videoGuideOpen: document.querySelector("#videoGuideOpen"),
    videoGuideClose: document.querySelector("#videoGuideClose"),
    videoGuideDialog: document.querySelector("#videoGuideDialog"),
    closeVideoGuideDialog: document.querySelector("#closeVideoGuideDialog"),
    videoGuideDownload: document.querySelector("#videoGuideDownload"),
    videoGuideSize: document.querySelector("#videoGuideSize"),
    candidateSection: document.querySelector("#candidateSection"),
    candidateList: document.querySelector("#candidateList"),
    candidateSummary: document.querySelector("#candidateSummary"),
    candidateSkip: document.querySelector("#candidateSkip"),
    toggleAllCandidatesButton: document.querySelector("#toggleAllCandidatesButton"),
    addCandidatesButton: document.querySelector("#addCandidatesButton"),
    generateCandidatesAIButton: document.querySelector("#generateCandidatesAIButton"),
    fillMeaningsButton: document.querySelector("#fillMeaningsButton"),
    candidateAiStatus: document.querySelector("#candidateAiStatus"),
    proofreadBar: document.querySelector("#proofreadBar"),
    proofreadStatus: document.querySelector("#proofreadStatus"),
    proofreadButton: document.querySelector("#proofreadButton"),
    reviewDialog: document.querySelector("#reviewDialog"),
    reviewIntro: document.querySelector("#reviewIntro"),
    reviewList: document.querySelector("#reviewList"),
    reviewListFade: document.querySelector("#reviewListFade"),
    reviewProgress: document.querySelector("#reviewProgress"),
    reviewAcceptAllButton: document.querySelector("#reviewAcceptAllButton"),
    reviewSaveButton: document.querySelector("#reviewSaveButton"),
    cameraInput: document.querySelector("#cameraInput"),
    photoInput: document.querySelector("#photoInput"),
    ocrLangControl: document.querySelector("#ocrLangControl"),
    ocrLangNote: document.querySelector("#ocrLangNote"),
    photoDrop: document.querySelector("#photoDrop"),
    photoPreview: document.querySelector("#photoPreview"),
    photoPreviewImage: document.querySelector("#photoPreviewImage"),
    ocrStatus: document.querySelector("#ocrStatus"),
    ocrPercent: document.querySelector("#ocrPercent"),
    ocrProgressBar: document.querySelector("#ocrProgressBar"),
    ocrDetail: document.querySelector("#ocrDetail"),
    cropDialog: document.querySelector("#cropDialog"),
    cropStage: document.querySelector("#cropStage"),
    cropFrame: document.querySelector("#cropFrame"),
    cropCanvas: document.querySelector("#cropCanvas"),
    cropBox: document.querySelector("#cropBox"),
    cropQuad: document.querySelector("#cropQuad"),
    cropQuadShade: document.querySelector("#cropQuadShade"),
    cropQuadEdge: document.querySelector("#cropQuadEdge"),
    cropModeControl: document.querySelector("#cropModeControl"),
    cropFindEdgeButton: document.querySelector("#cropFindEdgeButton"),
    cropHint: document.querySelector("#cropHint"),
    cropSizeLabel: document.querySelector("#cropSizeLabel"),
    cropConfirmButton: document.querySelector("#cropConfirmButton"),
    manualWordForm: document.querySelector("#manualWordForm"),
    manualTerm: document.querySelector("#manualTerm"),
    manualMeaning: document.querySelector("#manualMeaning"),
    manualContext: document.querySelector("#manualContext"),
    archiveBigCount: document.querySelector("#archiveBigCount"),
    archiveFilterControl: document.querySelector("#archiveFilterControl"),
    archiveGroupControl: document.querySelector("#archiveGroupControl"),
    archiveList: document.querySelector("#archiveList"),
    studyTagFilter: document.querySelector("#studyTagFilter"),
    studyCategoryFilter: document.querySelector("#studyCategoryFilter"),
    studyStatusControl: document.querySelector("#studyStatusControl"),
    studyActiveInCategory: document.querySelector("#studyActiveInCategory"),
    studyKnownInCategory: document.querySelector("#studyKnownInCategory"),
    studyStarredFilter: document.querySelector("#studyStarredFilter"),
    studyStarredCount: document.querySelector("#studyStarredCount"),
    candidateCategory: document.querySelector("#candidateCategory"),
    manualCategory: document.querySelector("#manualCategory"),
    bookCategory: document.querySelector("#bookCategory"),
    wordsStatusControl: document.querySelector("#wordsStatusControl"),
    wordsGroupByControl: document.querySelector("#wordsGroupByControl"),
    wordsGroups: document.querySelector("#wordsGroups"),
    wordsEmpty: document.querySelector("#wordsEmpty"),
    wordsBigCount: document.querySelector("#wordsBigCount"),
    wordsSearch: document.querySelector("#wordsSearch"),
    wordsTagFilter: document.querySelector("#wordsTagFilter"),
    wordsTagOptions: document.querySelector("#wordsTagOptions"),
    wordsStarredFilter: document.querySelector("#wordsStarredFilter"),
    wordsStarredCount: document.querySelector("#wordsStarredCount"),
    wordsNewCategory: document.querySelector("#wordsNewCategory"),
    categoryDialog: document.querySelector("#categoryDialog"),
    categoryDialogTitle: document.querySelector("#categoryDialogTitle"),
    categoryDialogLead: document.querySelector("#categoryDialogLead"),
    categoryDialogName: document.querySelector("#categoryDialogName"),
    categoryDialogError: document.querySelector("#categoryDialogError"),
    categoryDialogSave: document.querySelector("#categoryDialogSave"),
    categoryDialogCancel: document.querySelector("#categoryDialogCancel"),
    categoryDialogClose: document.querySelector("#categoryDialogClose"),
    categoryDialogDelete: document.querySelector("#categoryDialogDelete"),
    deckButton: document.querySelector("#deckButton"),
    deckDialog: document.querySelector("#deckDialog"),
    deckClose: document.querySelector("#deckClose"),
    deckCancel: document.querySelector("#deckCancel"),
    deckExport: document.querySelector("#deckExport"),
    deckName: document.querySelector("#deckName"),
    deckCount: document.querySelector("#deckCount"),
    deckScopes: document.querySelector("#deckScopes"),
    deckHidden: document.querySelector("#deckHidden"),
    deckSteps: document.querySelector("#deckSteps"),
    deckFormatControl: document.querySelector("#deckFormatControl"),
    deckLead: document.querySelector("#deckLead"),
    archiveEmpty: document.querySelector("#archiveEmpty"),
    booksHeading: document.querySelector("#booksHeading"),
    bookShelf: document.querySelector("#bookShelf"),
    bookTotalCount: document.querySelector("#bookTotalCount"),
    bookPanel: document.querySelector("#bookPanel"),
    bookBackButton: document.querySelector("#bookBackButton"),
    bookPanelEyebrow: document.querySelector("#bookPanelEyebrow"),
    bookPanelTitle: document.querySelector("#bookPanelTitle"),
    bookPanelSummary: document.querySelector("#bookPanelSummary"),
    bookSearchInput: document.querySelector("#bookSearchInput"),
    bookFilterControl: document.querySelector("#bookFilterControl"),
    bookSortControl: document.querySelector("#bookSortControl"),
    bookSortNote: document.querySelector("#bookSortNote"),
    bookSelectPageButton: document.querySelector("#bookSelectPageButton"),
    bookAddButton: document.querySelector("#bookAddButton"),
    bookWordList: document.querySelector("#bookWordList"),
    bookLoading: document.querySelector("#bookLoading"),
    bookError: document.querySelector("#bookError"),
    bookErrorText: document.querySelector("#bookErrorText"),
    bookRetryButton: document.querySelector("#bookRetryButton"),
    bookListFoot: document.querySelector("#bookListFoot"),
    bookMoreButton: document.querySelector("#bookMoreButton"),
    bookListInfo: document.querySelector("#bookListInfo"),
    exportButton: document.querySelector("#exportButton"),
    importBackupButton: document.querySelector("#importBackupButton"),
    backupInput: document.querySelector("#backupInput"),
    autoBackupList: document.querySelector("#autoBackupList"),
    backupDialog: document.querySelector("#backupDialog"),
    backupLead: document.querySelector("#backupLead"),
    backupAddCount: document.querySelector("#backupAddCount"),
    backupUpdateCount: document.querySelector("#backupUpdateCount"),
    backupStayCount: document.querySelector("#backupStayCount"),
    backupMergeButton: document.querySelector("#backupMerge"),
    backupReplaceButton: document.querySelector("#backupReplace"),
    backupCancelButton: document.querySelector("#backupCancel"),
    backupCloseButton: document.querySelector("#backupCloseButton"),
    autoBackupNow: document.querySelector("#autoBackupNow"),
    wordStoreCard: document.querySelector("#wordStoreCard"),
    wordStoreNote: document.querySelector("#wordStoreNote"),
    wordStoreBadge: document.querySelector("#wordStoreBadge"),
    wordStoreSwitch: document.querySelector("#wordStoreSwitch"),
    studyMore: document.querySelector("#studyMore"),
    editDialog: document.querySelector("#editDialog"),
    editForm: document.querySelector("#editForm"),
    editWordId: document.querySelector("#editWordId"),
    editTerm: document.querySelector("#editTerm"),
    editPhonetic: document.querySelector("#editPhonetic"),
    editMeaning: document.querySelector("#editMeaning"),
    editContext: document.querySelector("#editContext"),
    editExample: document.querySelector("#editExample"),
    editExampleZh: document.querySelector("#editExampleZh"),
    editSource: document.querySelector("#editSource"),
    apiSettingsButton: document.querySelector("#apiSettingsButton"),
    apiStatusDot: document.querySelector("#apiStatusDot"),
    settingsButton: document.querySelector("#settingsButton"),
    changelogButton: document.querySelector("#changelogButton"),
    changelogDot: document.querySelector("#changelogDot"),
    changelogDialog: document.querySelector("#changelogDialog"),
    changelogClose: document.querySelector("#changelogClose"),
    changelogVersion: document.querySelector("#changelogVersion"),
    changelogList: document.querySelector("#changelogList"),
    releaseDialog: document.querySelector("#releaseDialog"),
    releaseClose: document.querySelector("#releaseClose"),
    releaseTitle: document.querySelector("#releaseTitle"),
    releaseMeta: document.querySelector("#releaseMeta"),
    releaseBody: document.querySelector("#releaseBody"),
    releaseLogButton: document.querySelector("#releaseLogButton"),
    releaseConfirm: document.querySelector("#releaseConfirm"),
    settingsDialog: document.querySelector("#settingsDialog"),
    closeSettingsButton: document.querySelector("#closeSettingsButton"),
    settingsTabs: [...document.querySelectorAll("[data-settings-tab]")],
    settingsPanes: [...document.querySelectorAll("[data-settings-pane]")],
    refreshApiButton: document.querySelector("#refreshApiButton"),
    connectionMark: document.querySelector("#connectionMark"),
    connectionName: document.querySelector("#connectionName"),
    connectionMeta: document.querySelector("#connectionMeta"),
    connectionBalance: document.querySelector("#connectionBalance"),
    connectionState: document.querySelector("#connectionState"),
    connectionStateText: document.querySelector("#connectionStateText"),
    connectionNote: document.querySelector("#connectionNote"),
    meaningModelSelect: document.querySelector("#meaningModelSelect"),
    meaningLevelSelect: document.querySelector("#meaningLevelSelect"),
    proofreadModelSelect: document.querySelector("#proofreadModelSelect"),
    proofreadLevelSelect: document.querySelector("#proofreadLevelSelect"),
    apiPreset: document.querySelector("#apiPreset"),
    apiBaseUrl: document.querySelector("#apiBaseUrl"),
    apiBaseUrlGroup: document.querySelector("#apiBaseUrlGroup"),
    apiBaseUrlHint: document.querySelector("#apiBaseUrlHint"),
    apiPlatformLink: document.querySelector("#apiPlatformLink"),
    apiPlatformTitle: document.querySelector("#apiPlatformTitle"),
    apiPlatformHint: document.querySelector("#apiPlatformHint"),
    apiProviderNote: document.querySelector("#apiProviderNote"),
    apiModel: document.querySelector("#apiModel"),
    apiModelOptions: document.querySelector("#apiModelOptions"),
    apiKey: document.querySelector("#apiKey"),
    apiKeyHint: document.querySelector("#apiKeyHint"),
    apiSaveKey: document.querySelector("#apiSaveKey"),
    apiTimeout: document.querySelector("#apiTimeout"),
    apiBatchSize: document.querySelector("#apiBatchSize"),
    apiAdvanced: document.querySelector("#apiAdvanced"),
    apiAdvancedSummaryMeta: document.querySelector("#apiAdvancedSummaryMeta"),
    apiTestStatus: document.querySelector("#apiTestStatus"),
    testApiButton: document.querySelector("#testApiButton"),
    saveApiButton: document.querySelector("#saveApiButton"),
    themeControl: document.querySelector("#themeControl"),
    systemThemeRows: document.querySelector("#systemThemeRows"),
    systemLightControl: document.querySelector("#systemLightControl"),
    systemDarkControl: document.querySelector("#systemDarkControl"),
    typeScaleControl: document.querySelector("#typeScaleControl"),
    densityControl: document.querySelector("#densityControl"),
    motionToggle: document.querySelector("#motionToggle"),
    pageTransitionControl: document.querySelector("#pageTransitionControl"),
    settingsMaskControl: document.querySelector("#settingsMaskControl"),
    displayChecks: [...document.querySelectorAll("[data-display-toggle]")],
    resetDisplayButton: document.querySelector("#resetDisplayButton"),
    toast: document.querySelector("#toast"),
    toastMessage: document.querySelector("#toastMessage"),
    toastAction: document.querySelector("#toastAction")
  };

  let toastTimer = 0;
  let toastCallback = null;
  let tesseractLoadPromise = null;

  /* ---------------- 账号与跨设备同步 ---------------- */

  const SYNC_META_KEY = "cizhe.sync.v1";
  const SYNC_TABLE = "cizhe_snapshots";
  const SYNC_DEBOUNCE = 1400;

  // 后端配置集中在 cloud.config.js，只包含可公开的前端凭据（项目 URL 与 anon key）。
  const CLOUD_CONFIG = window.CIZHE_CLOUD_CONFIG || {};

  const sync = {
    cloud: null,
    user: null,
    rowId: null,
    rev: 0,
    status: "signed-out",
    busy: false,
    suppress: false,
    started: false,
    probed: false,
    unsupported: false,
    timer: 0,
    mode: "signin",
    view: "login",
    // 「用云端覆盖本机」的预览结果：确认之前只放在内存里，关掉对话框就作废。
    overwrite: null,
    message: ""
  };

  const syncEl = {
    button: document.querySelector("#accountButton"),
    buttonLabel: document.querySelector("#accountButtonLabel"),
    dialog: document.querySelector("#accountDialog"),
    signedOut: document.querySelector("#accountSignedOut"),
    loginForm: document.querySelector("#accountLoginForm"),
    signedIn: document.querySelector("#accountSignedIn"),
    email: document.querySelector("#accountEmail"),
    password: document.querySelector("#accountPassword"),
    verify: document.querySelector("#accountVerify"),
    switchMode: document.querySelector("#accountSwitchMode"),
    error: document.querySelector("#accountError"),
    identity: document.querySelector("#accountIdentity"),
    meta: document.querySelector("#accountSyncMeta"),
    syncNow: document.querySelector("#accountSyncNow"),
    signOut: document.querySelector("#accountSignOut"),
    close: document.querySelector("#closeAccountDialog"),
    forgot: document.querySelector("#accountForgot"),
    forgotPanel: document.querySelector("#accountForgotPanel"),
    forgotEmail: document.querySelector("#accountForgotEmail"),
    forgotError: document.querySelector("#accountForgotError"),
    forgotSubmit: document.querySelector("#accountForgotSubmit"),
    forgotBack: document.querySelector("#accountForgotBack"),
    newPasswordPanel: document.querySelector("#accountNewPasswordPanel"),
    newPassword: document.querySelector("#accountNewPassword"),
    newPassword2: document.querySelector("#accountNewPassword2"),
    newPasswordError: document.querySelector("#accountNewPasswordError"),
    newPasswordSubmit: document.querySelector("#accountNewPasswordSubmit"),
    overwriteStart: document.querySelector("#accountOverwriteStart"),
    overwritePanel: document.querySelector("#accountOverwritePanel"),
    overwriteLead: document.querySelector("#accountOverwriteLead"),
    overwriteNote: document.querySelector("#accountOverwriteNote"),
    overwriteCancel: document.querySelector("#accountOverwriteCancel"),
    overwriteConfirm: document.querySelector("#accountOverwriteConfirm")
  };

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function readSyncMeta() {
    try {
      return JSON.parse(localStorage.getItem(SYNC_META_KEY) || "{}") || {};
    } catch {
      return {};
    }
  }

  function writeSyncMeta(patch) {
    try {
      localStorage.setItem(SYNC_META_KEY, JSON.stringify({ ...readSyncMeta(), ...patch }));
    } catch {
      /* 隐私模式下写不进去也不该中断主流程 */
    }
  }

  // 云端错误有三种形状：Error 实例、PostgREST 风格对象、以及后端直接返回的
  // {error, error_description}（跨域被拒时就是这种，没有 message 字段）。
  function cloudErrorDetail(error) {
    if (!error) return "";
    if (typeof error === "string") return error;
    const parts = [
      error.message,
      error.error_description,
      error.error,
      error.code,
      error.details,
      error.hint
    ];
    return parts.filter((part) => typeof part === "string" && part.trim()).join(" ").trim();
  }

  function describeCloudError(error) {
    const raw = cloudErrorDetail(error);
    const code = String((error && (error.code || error.status)) || "").toLowerCase();
    if (/invalid.*(login|credential|password)|invalid_grant|invalid_credentials/i.test(raw) || code === "invalid_credentials") {
      return "邮箱或密码不对，再试一次。";
    }
    if (/email.*not.*confirmed|not.*confirmed/i.test(raw) || code === "email_not_confirmed") {
      return "这个邮箱还没验证。请到 Supabase 后台把「Confirm email」关掉，或先点邮件里的确认链接。";
    }
    if (/already.*(registered|exists)|user_already_exists|email_exists/i.test(raw) || code === "user_already_exists") {
      return "这个邮箱已经注册过了，直接登录就行。";
    }
    if (/password.*(short|length|weak)|weak_password/i.test(raw)) return "密码太短，至少 6 位。";
    if (/rate limit|too many|over_.*rate/i.test(raw)) return "试得太频繁了，等一分钟再试。";
    if (/email_address_invalid|invalid.*email|validation_failed/i.test(raw)) return "邮箱格式不对，换一个真实邮箱。";
    if (/signups? not allowed|signup.*disabled/i.test(raw) || code === "signup_disabled") {
      return "后端关掉了注册。请在 Supabase 后台确认 Email provider 是开启的。";
    }
    if (/network|failed to fetch|timeout|abort/i.test(raw)) return "网络不通，稍后再试。";
    return raw || "云同步暂时不可用，稍后再试。";
  }

  function ensureCloud() { return lib.cloud; }

  function maskAccountLabel(user) {
    if (user && user.email) return String(user.email);
    const phone = String((user && user.phone) || "").replace(/[^\d+]/g, "").replace(/^\+?86/, "");
    if (/^\d{11}$/.test(phone)) return `手机尾号 ${phone.slice(-4)}`;
    if (user && user.name) return String(user.name);
    return "已登录";
  }

  function formatSyncTime(timestamp) {
    if (!timestamp) return "还没同步过";
    const diff = Date.now() - Number(timestamp);
    if (diff < 0 || diff < 60000) return "刚刚同步";
    if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前同步`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前同步`;
    return `${new Date(timestamp).toLocaleDateString("zh-CN")} 同步`;
  }

  function setSyncStatus(status, message = "") {
    sync.status = status;
    if (message) sync.message = message;
    if (status !== "error") sync.message = status === "idle" ? "" : sync.message;
    renderAccount();
  }

  function renderAccount() {
    if (!syncEl.button) return;
    // 走重置链接时已经建好了 recovery 会话，但界面上要停在"设置新密码"而不是已登录面板。
    const settingPassword = sync.view === "newpass";
    const signedIn = Boolean(sync.user);
    const showSignedIn = signedIn && !settingPassword;
    if (syncEl.signedOut) syncEl.signedOut.hidden = showSignedIn;
    if (syncEl.signedIn) syncEl.signedIn.hidden = !showSignedIn;
    syncEl.button.classList.toggle("is-signed-in", signedIn);
    syncEl.button.classList.toggle("is-syncing", sync.status === "syncing");
    if (syncEl.buttonLabel) {
      syncEl.buttonLabel.textContent = signedIn
        ? (sync.status === "syncing" ? "同步中" : sync.status === "error" ? "待同步" : "已同步")
        : "登录";
    }
    if (signedIn) {
      if (syncEl.identity) syncEl.identity.textContent = `已登录 · ${maskAccountLabel(sync.user)}`;
      if (syncEl.meta) {
        const meta = readSyncMeta();
        const localCount = state.words.filter((word) => word.status !== "deleted").length;
        const parts = [`本机 ${localCount} 个词`];
        if (sync.rev > 0) parts.push(`云端第 ${sync.rev} 版`);
        parts.push(formatSyncTime(meta.lastSyncedAt));
        if (sync.status === "error" && sync.message) parts.push(sync.message);
        syncEl.meta.textContent = parts.join(" · ");
      }
    }
    if (syncEl.syncNow) syncEl.syncNow.disabled = sync.busy;
    if (syncEl.overwriteStart) syncEl.overwriteStart.hidden = !showSignedIn;
    if (syncEl.overwriteStart) syncEl.overwriteStart.disabled = sync.busy;
    if (syncEl.overwritePanel) {
      const plan = sync.overwrite;
      syncEl.overwritePanel.hidden = !showSignedIn || !plan;
      if (plan && syncEl.overwriteLead) {
        const parts = [
          `云端第 ${plan.rev} 版有 ${plan.remoteCount} 个词，本机有 ${plan.localCount} 个`
        ];
        if (plan.onlyLocal.length) parts.push(`只在本机的 ${plan.onlyLocal.length} 个会被删掉`);
        if (plan.onlyRemote.length) parts.push(`只在那边的 ${plan.onlyRemote.length} 个会补进来`);
        const both = plan.localCount - plan.onlyLocal.length;
        if (both > 0) parts.push(`两边都有的 ${both} 个以云端那一版为准`);
        syncEl.overwriteLead.textContent = parts.join("；") + "。";
        const preview = plan.onlyLocal.slice(0, 6);
        if (preview.length) {
          syncEl.overwriteNote.textContent =
            `会删掉：${preview.join("、")}${plan.onlyLocal.length > preview.length ? ` 等 ${plan.onlyLocal.length} 个` : ""}。覆盖前会自动在本机留一份备份。`;
        } else {
          syncEl.overwriteNote.textContent = "本机没有多出来的词，覆盖只会把两边的差异按云端那一版对齐。";
        }
      }
      if (syncEl.overwriteConfirm) syncEl.overwriteConfirm.disabled = sync.busy;
    }
    if (syncEl.loginForm) syncEl.loginForm.hidden = showSignedIn || sync.view !== "login";
    if (syncEl.forgotPanel) syncEl.forgotPanel.hidden = showSignedIn || sync.view !== "forgot";
    if (syncEl.newPasswordPanel) syncEl.newPasswordPanel.hidden = !settingPassword;
    if (syncEl.forgotSubmit) syncEl.forgotSubmit.disabled = sync.busy;
    if (syncEl.newPasswordSubmit) syncEl.newPasswordSubmit.disabled = sync.busy;
    if (syncEl.verify) {
      syncEl.verify.disabled = sync.busy;
      if (!sync.busy) syncEl.verify.textContent = sync.mode === "signup" ? "注册并登录" : "登录";
    }
    if (syncEl.switchMode) {
      syncEl.switchMode.textContent = sync.mode === "signup" ? "已经有账号？去登录" : "还没有账号？注册一个";
    }
  }

  async function ensureSyncAvailable() {
    if (sync.probed) return;
    sync.probed = true;
    if (!ensureCloud()) {
      setAccountError(sync.message || "登录组件没加载成功，检查网络后刷新页面");
      return;
    }
    try {
      await fetchRemoteMeta();
    } catch (error) {
      const raw = cloudErrorDetail(error);
      // 未登录时行级权限会挡住这次只读探测（permission denied / 42501），属于正常现象，
      // 不能当成故障提示 —— 否则用户一打开弹窗就先看到一行红字。
      const anonymous = /permission denied|42501|40[13]|no session|row-level|unauthor|jwt/i.test(raw);
      if (!anonymous) {
        // 网络抖动不锁表单，只提示一次，下次打开弹窗再探测。
        sync.probed = false;
        setAccountError(describeCloudError(error));
      }
    }
    renderAccount();
  }

  function setAccountError(message) {
    if (syncEl.error) syncEl.error.textContent = message || "";
  }

  function setAccountForgotError(message) {
    if (syncEl.forgotError) syncEl.forgotError.textContent = message || "";
  }

  function setAccountNewPasswordError(message) {
    if (syncEl.newPasswordError) syncEl.newPasswordError.textContent = message || "";
  }

  function showAccountView(view) {
    sync.view = view;
    setAccountError("");
    setAccountForgotError("");
    setAccountNewPasswordError("");
    if (view === "forgot" && syncEl.forgotSubmit) syncEl.forgotSubmit.textContent = "发送重置邮件";
    renderAccount();
    const target =
      view === "forgot" ? syncEl.forgotEmail : view === "newpass" ? syncEl.newPassword : syncEl.email;
    if (target) setTimeout(() => target.focus(), 40);
  }

  // 请求一封重置邮件。redirectTo 必须是 Supabase 后台 Redirect URLs 白名单里的地址，
  // 否则点击邮件会被改写到 Site URL。
  async function requestPasswordReset() {
    const cloud = ensureCloud();
    if (!cloud) {
      setAccountForgotError(sync.message || "登录组件没加载成功，检查网络后刷新页面");
      return;
    }
    const email = String((syncEl.forgotEmail && syncEl.forgotEmail.value) || "").trim();
    if (!EMAIL_RE.test(email)) {
      setAccountForgotError("请输入正确的邮箱地址");
      return;
    }
    setAccountForgotError("");
    sync.busy = true;
    renderAccount();
    const result = await cloud.auth.resetPasswordForEmail(email, `${location.origin}${location.pathname}`);
    sync.busy = false;
    renderAccount();
    if (result && result.error) {
      setAccountForgotError(describeCloudError(result.error));
      return;
    }
    if (syncEl.forgotEmail) syncEl.forgotEmail.value = email;
    if (syncEl.forgotSubmit) syncEl.forgotSubmit.textContent = "已发送 · 再发一次";
    showToast("重置邮件已发出，去收件箱（和垃圾箱）看看");
  }

  async function submitNewPassword() {
    const cloud = ensureCloud();
    if (!cloud) {
      setAccountNewPasswordError(sync.message || "登录组件没加载成功，检查网络后刷新页面");
      return;
    }
    const password = String((syncEl.newPassword && syncEl.newPassword.value) || "");
    const repeat = String((syncEl.newPassword2 && syncEl.newPassword2.value) || "");
    if (password.length < 6) {
      setAccountNewPasswordError("密码至少 6 位");
      return;
    }
    if (password !== repeat) {
      setAccountNewPasswordError("两次输入的密码不一致");
      return;
    }
    setAccountNewPasswordError("");
    sync.busy = true;
    renderAccount();
    const result = await cloud.auth.updatePassword(password);
    sync.busy = false;
    if (result && result.error) {
      renderAccount();
      setAccountNewPasswordError(describeCloudError(result.error));
      return;
    }
    if (syncEl.newPassword) syncEl.newPassword.value = "";
    if (syncEl.newPassword2) syncEl.newPassword2.value = "";
    const user = (result && result.data && result.data.user) || null;
    sync.view = "login";
    if (user) sync.user = { ...(sync.user || {}), ...user };
    renderAccount();
    closeAccountDialog();
    showToast("密码已更新，正在同步");
    if (sync.user) await enterSignedIn(user || sync.user);
  }

  async function detectRecoveryLink() {
    const result=lib.recovery;
    if(!result) return false;
    sync.view=result.ok?"newpass":"forgot";
    if(result.ok) sync.user=result.user;
    openAccountDialog();
    if(!result.ok) setAccountForgotError("重置链接无效或已失效，请重新申请。");
    return true;
  }

  function buildSnapshot() {
    return {
      v: 1,
      savedAt: new Date().toISOString(),
      words: state.words,
      categories: state.wordCategories,
      settings: state.settings
    };
  }

  function wordStamp(word) {return lib.stamp(word);}
  function mergeWordLists(local,remote) {return lib.merge(local,remote).map(normalizeWord);}
  async function applySnapshot(payload, { merge = false } = {}) {
    if (!payload || !Array.isArray(payload.words)) throw new Error("云端快照格式不正确，已保留本机数据。");
    await refreshWords();
    const expected=lib.snapshot.revision;
    const remoteWords=lib.parseList(payload.words).map(normalizeWord);
    const remoteCategories = Array.isArray(payload.categories)
      ? payload.categories.map(cleanCategoryName).filter(Boolean)
      : [];
    sync.suppress = true;
    try {
      state.words=merge ? (needsPush()?mergeWordLists(state.words,remoteWords):mergeWordLists(remoteWords,state.words)) : remoteWords;
      if(!await saveWords({replace:true,expected,remote:!merge})) throw new Error("本机词库发生变化，未覆盖。请重新同步。");
      if (merge) {
        for (const name of remoteCategories) {
          if (!categoryExists(name)) state.wordCategories.push(name);
        }
      } else if (Array.isArray(payload.categories)) {
        // 旧版客户端推上来的快照没有 categories，这时别把本机的空分类清掉。
        state.wordCategories = [...new Set(remoteCategories)];
      }
      reconcileWordCategories();
      saveWordCategories();
      if (payload.settings && typeof payload.settings === "object") {
        state.settings = { ...state.settings, ...payload.settings };
        // 云端可能是旧客户端推上来的，缺字段或写了坏值，这里统一再洗一次。
        state.settings.revealDelay = clampRevealSeconds(state.settings.revealDelay);
        if (payload.settings.revealNextDelay === undefined && payload.settings.revealAutoNext) {
          state.settings.revealNextDelay = 2;
        }
        state.settings.revealNextDelay = clampRevealSeconds(state.settings.revealNextDelay);
      }
      saveSettings();
    } finally {
      sync.suppress = false;
    }
    renderAll();
    return remoteWords.length;
  }

  async function fetchRemoteMeta() {
    const cloud = ensureCloud();
    if (!cloud) throw new Error("网络组件没有加载成功");
    const { data, error } = await cloud.database
      .from(SYNC_TABLE)
      .select("id, rev, updated_at")
      .maybeSingle();
    if (error) throw error;
    return data || null;
  }

  async function fetchRemotePayload() {
    const cloud = ensureCloud();
    if (!cloud) throw new Error("网络组件没有加载成功");
    const { data, error } = await cloud.database
      .from(SYNC_TABLE)
      .select("id, rev, payload")
      .maybeSingle();
    if (error) throw error;
    return data || null;
  }

  function needsPush(meta=readSyncMeta()){
    return Boolean(lib.snapshot.dirty || meta.pending || Number(meta.localSavedAt || 0)>Number(meta.lastSyncedAt || 0));
  }
  async function pushSnapshot({baseRev=sync.rev,rowId=sync.rowId,retried=false}={}) {
    const cloud=ensureCloud();
    if(!cloud || !sync.user?.id || !lib.active || lib.account!==sync.user.id || !await lib.validate()) throw new Error("请重新登录后同步");
    const {revision}=await refreshWords();
    const generation=readSyncMeta().generation;
    const payload=lib.clone(buildSnapshot());
    sync.busy=true;
    setSyncStatus("syncing");
    writeSyncMeta({pending:true});
    try {
      const nextRev=rowId ? Number(baseRev)+1 : 1;
      const query=cloud.database.from(SYNC_TABLE);
      const result=rowId
        ? await query.update({rev:nextRev,payload,updated_at:new Date().toISOString()}).eq("id",rowId).eq("rev",baseRev).select("id, rev")
        : await query.insert({owner_id:lib.account,rev:1,payload}).select("id, rev");
      const {data,error}=result;
      if(error && error.code!=="23505") throw error;
      const row=Array.isArray(data) ? data[0] : data;
      if(!row?.id || error){
        if(retried) throw new Error("云端刚刚更新过，稍后再同步一次。");
        const remote=await fetchRemotePayload();
        if (!remote || !lib.active) throw new Error("没有收到云端写入确认，请重试。");
        await applySnapshot(remote.payload,{merge:true});
        sync.rowId=remote.id;
        sync.rev=Number(remote.rev) || 0;
        return await pushSnapshot({baseRev:sync.rev,rowId:sync.rowId,retried:true});
      }
      sync.rowId=row.id;
      sync.rev=Number(row.rev) || nextRev;
      const saved=await lib.confirmUpload(revision);
      const current=saved && readSyncMeta().generation===generation && !applying();
      writeSyncMeta({rev:sync.rev,userId:lib.account,pending:!current,...(current?{lastSyncedAt:Date.now()}:{})});
      if(current) setSyncStatus("idle");
      else {setSyncStatus("syncing");queueCloudPush();}
      return current;
    } finally {
      sync.busy=false;
      renderAccount();
    }
  }
  function queueCloudPush() {
    if (sync.suppress || !sync.user || !lib.active) return;
    window.clearTimeout(sync.timer);
    setSyncStatus("syncing");
    sync.timer=window.setTimeout(()=>{
      if (sync.busy) {queueCloudPush();return;}
      if(!needsPush()) {setSyncStatus("idle");return;}
      pushSnapshot().catch(error=>setSyncStatus("error",describeCloudError(error)));
    },SYNC_DEBOUNCE);
  }
  function markLocalChange() {
    if(sync.suppress || !lib.account || !lib.active) return;
    writeSyncMeta({localSavedAt:Date.now(),pending:true,generation:lib.uid()});
    queueCloudPush();
  }
  async function enterSignedIn(user) {
    if(!user?.id || !await lib.changeProfile(user)) return;
    sync.user=user;
    setAccountError("");
    await syncNow({silent:true});
  }
  async function syncNow({silent=false}={}) {
    if(!sync.user || sync.busy || !lib.active) return;
    sync.busy=true;
    window.clearTimeout(sync.timer);
    setSyncStatus("syncing");
    try {
      if(!await lib.validate()) return;
      await refreshWords();
      const remote=await fetchRemoteMeta();
      if(!lib.active) return;
      const meta=readSyncMeta();
      sync.rowId=remote?.id || null;
      sync.rev=Number(remote?.rev) || 0;
      if(remote && (meta.userId!==lib.account || Number(meta.rev)!==sync.rev)) {
        const full=await fetchRemotePayload();
        if(!full || !lib.active) throw new Error("还没有取到最新备份，请重试。");
        const combine=Boolean(state.words.length || needsPush());
        await applySnapshot(full.payload,{merge:combine});
        sync.rev=Number(full.rev) || sync.rev;
        if(!combine) {
          writeSyncMeta({rev:sync.rev,userId:lib.account,lastSyncedAt:Date.now(),pending:false});
          setSyncStatus("idle");
          showToast(`已从账号恢复 ${state.words.length} 个词`);
          return;
        }
        writeSyncMeta({pending:true});
      }
      if(needsPush() || !remote && state.words.length) {
        const done=await pushSnapshot();
        if(done && !silent) showToast("词库已同步");
      } else {
        writeSyncMeta({userId:lib.account,rev:sync.rev,lastSyncedAt:Date.now()});
        setSyncStatus("idle");
        if(!silent) showToast("已经是最新的了");
      }
    } catch(error) {
      setSyncStatus("error",describeCloudError(error));
      if(!silent) showToast(sync.message);
    } finally {
      sync.busy=false;
      renderAccount();
    }
  }

  // 冲突默认一律合并，两侧各留一份——这带来一个盲区：本机被试验性改动搞乱了，
  // 或者想「回到昨天云端那一版」，没有退路。下面这条是唯一会删数据的通道，
  // 所以它不自动执行：先把差异摊开给用户看，确认了才动。
  function sameTermKey(term) {
    return String(term || "").trim().toLowerCase();
  }

  async function previewCloudOverwrite() {
    if (!sync.user) {
      showToast("先登录才能从云端拉一份");
      return;
    }
    sync.busy = true;
    renderAccount();
    try {
      const remote = await fetchRemoteMeta();
      if (!remote) {
        showToast("云端还没有词库，没有可覆盖的版本");
        return;
      }
      const full = await fetchRemotePayload();
      const remoteWords = (full?.payload?.words || []).filter(isValidWord).map(normalizeWord);
      if (!remoteWords.length) {
        showToast("云端那份是空的，覆盖过来会把词库清掉，不做");
        return;
      }
      const localKeys = new Set(state.words.filter((word) => word.status !== "deleted").map((word) => sameTermKey(word.term)).filter(Boolean));
      const remoteKeys = new Set(remoteWords.map((word) => sameTermKey(word.term)).filter(Boolean));
      const onlyLocal = [...localKeys].filter((key) => !remoteKeys.has(key));
      const onlyRemote = [...remoteKeys].filter((key) => !localKeys.has(key));
      sync.overwrite = {
        rev: Number(remote.rev) || 0,
        payload: full.payload,
        remoteCount: remoteWords.length,
        localCount: localKeys.size,
        onlyLocal,
        onlyRemote,
        updateAt: remote.updated_at || ""
      };
    } catch (error) {
      showToast(describeCloudError(error) || "拉不动云端那份，等会儿再试");
    } finally {
      sync.busy = false;
      renderAccount();
    }
  }

  function cancelCloudOverwrite() {
    sync.overwrite = null;
    renderAccount();
  }

  async function confirmCloudOverwrite() {
    const plan = sync.overwrite;
    if (!plan || !plan.payload) return;
    sync.busy = true;
    renderAccount();
    try {
      // 覆盖前先在本机留一份，万一用户后悔了还能从自动备份里捞回来。
      const backup = await writeAutoBackup().catch(() => null);
      const replaced = await applySnapshot(plan.payload, { merge: false });
      sync.rev = plan.rev;
      writeSyncMeta({ rev:plan.rev,pending:false,lastSyncedAt:Date.now(),localSavedAt:0 });
      sync.overwrite = null;
      setSyncStatus("idle");
      renderAccount();
      showToast(
        backup
          ? `已用云端第 ${plan.rev} 版覆盖本机（${replaced} 个词），覆盖前那版存进本机备份了`
          : `已用云端第 ${plan.rev} 版覆盖本机（${replaced} 个词）`,
        "", null, 9000
      );
    } catch (error) {
      showToast(describeCloudError(error) || "覆盖没完成，本机词库没有改动");
    } finally {
      sync.busy = false;
      renderAccount();
    }
  }

  async function submitCredentials() {    const cloud = ensureCloud();
    if (!cloud) {
      setAccountError(sync.message || "登录组件没加载成功，检查网络后刷新页面");
      return;
    }
    const email = String((syncEl.email && syncEl.email.value) || "").trim();
    const password = String((syncEl.password && syncEl.password.value) || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setAccountError("请输入正确的邮箱地址");
      return;
    }
    if (password.length < 6) {
      setAccountError("密码至少 6 位");
      return;
    }
    setAccountError("");
    sync.busy = true;
    renderAccount();
    const mode = sync.mode;
    const result = mode === "signup"
      ? await cloud.auth.signUp({ email, password })
      : await cloud.auth.signInWithPassword({ email, password });
    sync.busy = false;
    renderAccount();
    if (result && result.error) {
      setAccountError(describeCloudError(result.error));
      return;
    }
    const user = (result && result.data && result.data.user) || null;
    if (!user) {
      setAccountError(mode === "signup" ? "注册成功，但需要先点邮件里的确认链接（或让站长关掉 Confirm email）。" : "登录没有完成，请重试");
      return;
    }
    if (syncEl.password) syncEl.password.value = "";
    await enterSignedIn(user);
    closeAccountDialog();
    showToast(mode === "signup" ? "账号已创建，开始同步" : "已登录，开始同步");
  }

  function toggleAuthMode() {
    sync.mode = sync.mode === "signup" ? "signin" : "signup";
    setAccountError("");
    renderAccount();
  }

  async function signOutAccount() {
    window.clearTimeout(sync.timer);
    try {
      await refreshWords();
      const answer=await ensureCloud()?.auth.signOut();
      if(answer?.error) throw answer.error;
      sync.user=null;
      await lib.changeProfile(null);
    } catch(error) { showToast("未能退出，请重试。"+describeCloudError(error)); }
  }

  function openAccountDialog() {
    if (sync.view !== "newpass") sync.view = "login";
    renderAccount();
    setAccountError("");
    if (syncEl.dialog && !syncEl.dialog.open) syncEl.dialog.showModal();
    if (!sync.user) ensureSyncAvailable();
  }

  function closeAccountDialog() {
    // 预览只是内存里的一份，关掉就作废：下次打开重新拉，免得拿旧差异去覆盖。
    sync.overwrite = null;
    if (syncEl.dialog && syncEl.dialog.open) syncEl.dialog.close();
    renderAccount();
  }

  function bindAccountEvents() {
    if (sync.started) return;
    sync.started = true;
    const guard = (handler) => (...args) => {
      Promise.resolve(handler(...args)).catch((error) => setAccountError(describeCloudError(error)));
    };
    syncEl.button?.addEventListener("click", openAccountDialog);
    syncEl.close?.addEventListener("click", closeAccountDialog);
    syncEl.verify?.addEventListener("click", guard(submitCredentials));
    syncEl.switchMode?.addEventListener("click", guard(toggleAuthMode));
    syncEl.forgot?.addEventListener("click", () => showAccountView("forgot"));
    syncEl.forgotBack?.addEventListener("click", () => showAccountView("login"));
    syncEl.forgotSubmit?.addEventListener("click", guard(requestPasswordReset));
    syncEl.newPasswordSubmit?.addEventListener("click", guard(submitNewPassword));
    syncEl.forgotEmail?.addEventListener("input", () => setAccountForgotError(""));
    syncEl.forgotEmail?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") requestPasswordReset();
    });
    syncEl.newPassword2?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") submitNewPassword();
    });
    syncEl.syncNow?.addEventListener("click", () => syncNow());
    syncEl.signOut?.addEventListener("click", guard(signOutAccount));
    syncEl.overwriteStart?.addEventListener("click", guard(previewCloudOverwrite));
    syncEl.overwriteCancel?.addEventListener("click", cancelCloudOverwrite);
    syncEl.overwriteConfirm?.addEventListener("click", guard(confirmCloudOverwrite));
    syncEl.email?.addEventListener("input", () => setAccountError(""));
    syncEl.password?.addEventListener("input", () => setAccountError(""));
    syncEl.password?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") submitCredentials();
    });
    window.addEventListener("online", () => syncNow({ silent: true }));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") syncNow({ silent: true });
    });
  }

  async function initAccount() {
    bindAccountEvents();
    renderAccount();
    const cloud = ensureCloud();
    if (!cloud) return;
    try {
      // 从重置邮件点回来时，链接里带 recovery token，先走设置新密码的流程。
      if (await detectRecoveryLink()) return;
      const { data: session } = await cloud.auth.getSession();
      if (!session || !session.user) {
        setSyncStatus("signed-out");
        return;
      }
      await enterSignedIn(session.user);
    } catch (error) {
      setSyncStatus("error", describeCloudError(error));
    }
  }


  // ── 用户自己的分类 ──────────────────────────────────────────────
  // 分类不是文件夹路径，就是一层盒子：一个词归一处，名字用户自己起。
  // 列表单独存一份，否则「新建了但还没放词」的盒子一刷新就没了。
  function cleanCategoryName(raw) {
    return String(raw || "").trim().replace(/\s+/g, " ").slice(0, 24);
  }

  function loadWordCategories() {
    let stored = [];
    try {
      const parsed = JSON.parse(localStorage.getItem(WORD_CATEGORIES_KEY) || "[]");
      if (Array.isArray(parsed)) stored = parsed.map(cleanCategoryName).filter(Boolean);
    } catch {
      stored = [];
    }
    // 词上出现过、列表里没有的，是旧数据或从云端/备份拉来的分类，也得认。
    for (const word of state.words) {
      const name = cleanCategoryName(word.category);
      if (name) stored.push(name);
    }
    return [...new Set(stored)];
  }

  function saveWordCategories() {
    // 空分类只在列表里，不跟着词库走，所以这里也得推一次云端，否则新建的盒子换台设备就没了。
    if (writeLocal(WORD_CATEGORIES_KEY, JSON.stringify(state.wordCategories), "分类")) markLocalChange();
  }

  function wordCategoryLabel(word) {
    return cleanCategoryName(word && word.category) || "未分类";
  }

  function initWordCategories() {
    state.wordCategories = loadWordCategories();
  }

  function categoryExists(name) {
    const needle = cleanCategoryName(name).toLowerCase();
    return Boolean(needle) && state.wordCategories.some((item) => item.toLowerCase() === needle);
  }

  // 在词上发现新分类（同步合并、导入备份）时补齐列表，不改用户的顺序。
  function reconcileWordCategories() {
    let added = false;
    for (const word of state.words) {
      const name = cleanCategoryName(word.category);
      if (name && !categoryExists(name)) {
        state.wordCategories.push(name);
        added = true;
      }
    }
    if (added) saveWordCategories();
    return added;
  }

  function createCategory(raw) {
    const name = cleanCategoryName(raw);
    if (!name) return { ok: false, error: "分类名不能为空" };
    if (name === WORDS_UNCATEGORIZED_KEY) return { ok: false, error: "「未分类」是兜底盒子，不能当分类名" };
    if (categoryExists(name)) return { ok: false, error: `已经有「${name}」这个分类了` };
    state.wordCategories.push(name);
    saveWordCategories();
    return { ok: true, name };
  }

  function renameCategory(from, raw) {
    const oldName = cleanCategoryName(from);
    const name = cleanCategoryName(raw);
    if (!oldName) return { ok: false, error: "没有找到要改名的分类" };
    if (!name) return { ok: false, error: "分类名不能为空" };
    if (name === oldName) return { ok: true, name, changed: false };
    if (name === WORDS_UNCATEGORIZED_KEY) return { ok: false, error: "「未分类」是兜底盒子，不能当分类名" };
    if (categoryExists(name)) return { ok: false, error: `已经有「${name}」这个分类了` };
    const at = state.wordCategories.findIndex((item) => item.toLowerCase() === oldName.toLowerCase());
    if (at < 0) return { ok: false, error: "没有找到要改名的分类" };
    state.wordCategories.splice(at, 1, name);
    let touched = 0;
    for (const word of state.words) {
      if (cleanCategoryName(word.category) !== oldName) continue;
      word.category = name;
      touched += 1;
    }
    saveWordCategories();
    if (touched) saveWords();
    return { ok: true, name, changed: true, touched };
  }

  function removeCategory(name) {
    const target = cleanCategoryName(name);
    if (!target) return 0;
    state.wordCategories = state.wordCategories.filter((item) => item !== target);
    let touched = 0;
    for (const word of state.words) {
      if (cleanCategoryName(word.category) !== target) continue;
      word.category = "";
      touched += 1;
    }
    saveWordCategories();
    if (touched) saveWords();
    return touched;
  }

  function setWordCategory(id, raw) {
    const word = getWordById(id);
    if (!word) return;
    const name = ensureCategory(raw);
    if ((word.category || "") === name) return;
    word.category = name;
    saveWords();
    renderWordsView();
  }

  // 导入时也可能选到列表里还没有的分类（云端带回来的、或刚建没来得及刷新）：
  // 先把它登记进列表，免得词上有分类、盒子里却没有。
  function ensureCategory(raw) {
    const name = cleanCategoryName(raw);
    if (name && !categoryExists(name)) {
      state.wordCategories.push(name);
      saveWordCategories();
    }
    return name;
  }

  function loadSettings() {
    const defaults = {
      maskMode: "hide-zh",
      ocrLang: "eng",
      autoNext: false,
      // 遮住的部分等几秒自动露出来：0 = 关，其余是秒数。
      revealDelay: 0,
      // 揭开之后再停几秒才翻下一张：0 = 停住等用户自己翻。
      revealNextDelay: 0,
      ...DISPLAY_DEFAULTS
    };
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
      const stored = { ...defaults, ...raw };
      if (!OCR_LANGS[stored.ocrLang]) stored.ocrLang = defaults.ocrLang;
      stored.revealDelay = clampRevealSeconds(stored.revealDelay);
      // 旧版只有一个「揭开后自动下一张」的布尔值（实际停 0.65 秒），升级时折成 2 秒，别让偏好凭空消失。
      if (raw.revealNextDelay === undefined && raw.revealAutoNext) stored.revealNextDelay = 2;
      stored.revealNextDelay = clampRevealSeconds(stored.revealNextDelay);
      delete stored.revealAutoNext;
      if (!THEMES.includes(stored.theme) && stored.theme !== "system") stored.theme = defaults.theme;
      if (!["paper", "plain"].includes(stored.systemLight)) stored.systemLight = defaults.systemLight;
      if (!["night", "black"].includes(stored.systemDark)) stored.systemDark = defaults.systemDark;
      stored.typeScale = stored.typeScale === "large" ? "large" : "standard";
      stored.density = stored.density === "compact" ? "compact" : "cozy";
      stored.motion = stored.motion !== false;
      if (!PAGE_TRANSITIONS.includes(stored.pageTransition)) stored.pageTransition = defaults.pageTransition;
      [
        "showPhonetic",
        "showSource",
        "showContext",
        "showExample",
        "showExampleZh",
        "showTools"
      ].forEach((key) => {
        stored[key] = stored[key] !== false;
      });
      return stored;
    } catch {
      return defaults;
    }
  }

  // 词书排序：alpha（字母）/ freq（真题词频）/ random（乱序）
  function loadBookSort() {
    const stored = localStorage.getItem(BOOK_SORT_KEY);
    return ["alpha", "freq", "random"].includes(stored) ? stored : "alpha";
  }

  // 归档页排法：time（按学会/移除的那天分组）/ alpha（按字母）。默认按时间。
  function loadArchiveGroup() {
    try {
      const stored = localStorage.getItem(ARCHIVE_GROUP_KEY);
      return stored === "alpha" ? "alpha" : "time";
    } catch {
      return "time";
    }
  }

  function saveArchiveGroup(mode) {
    try {
      localStorage.setItem(ARCHIVE_GROUP_KEY, mode === "alpha" ? "alpha" : "time");
    } catch {
      /* 偏好存不下不影响当前这次浏览，刷新后会回到默认值。 */
    }
  }

  function normalizeRole(role, fallbackLevel) {
    const level = DETAIL_LEVELS[role?.level] ? role.level : fallbackLevel;
    return {
      model: typeof role?.model === "string" ? role.model.trim() : "",
      level
    };
  }

  function loadApiConfig() {
    const defaults = {
      preset: "deepseek",
      baseUrl: API_PRESETS.deepseek.baseUrl,
      model: API_PRESETS.deepseek.model,
      apiKey: "",
      saveKey:false,
      timeoutSec: 120,
      batchSize: 8,
      roles: {
        meaning: { model: "", level: "standard" },
        proofread: { model: "", level: "brief" }
      }
    };
    try {
      const stored = { ...defaults, ...JSON.parse(localStorage.getItem(API_CONFIG_KEY) || "{}") };
      // 旧版本或手工改过的配置里可能出现不认识的预设，回落而不是让表单空着。
      if (!API_PROVIDERS[stored.preset]) stored.preset = "deepseek";
      if (!String(stored.baseUrl || "").trim()) stored.baseUrl = API_PRESETS[stored.preset].baseUrl;
      stored.timeoutSec = Math.min(300, Math.max(15, Number(stored.timeoutSec) || 120));
      stored.batchSize = Math.min(20, Math.max(1, Number(stored.batchSize) || 8));
      stored.roles = {
        meaning: normalizeRole(stored.roles?.meaning, "standard"),
        proofread: normalizeRole(stored.roles?.proofread, "brief")
      };
      return stored;
    } catch {
      return defaults;
    }
  }

  function isValidWord(word) {
    return word && typeof word.term === "string" && word.term.trim();
  }

  // 一个词可以挂多条标签（「方法」「统计」「待背」能同时挂着），
  // 旧数据里只有一个 tag，读进来时补成数组；tag 继续等于第一条——
  // 阅读器、云端快照和旧备份都还认这个字段，不回退。
  function cleanWordTags(list) {
    const tags = [];
    for (const raw of list || []) {
      const tag = String(raw || "").trim().replace(/\s+/g, " ").slice(0, 24);
      if (!tag) continue;
      if (tags.some((item) => item.toLowerCase() === tag.toLowerCase())) continue;
      tags.push(tag);
      if (tags.length >= MAX_WORD_TAGS) break;
    }
    return tags;
  }

  function wordTags(word) {
    if (!word) return [];
    if (Array.isArray(word.tags) && word.tags.length) return word.tags;
    const legacy = String(word.tag || "").trim();
    return legacy ? [legacy] : [];
  }

  function normalizeWord(word) {
    const tags = cleanWordTags(Array.isArray(word.tags) ? word.tags : [word.tag]);
    return {
      id: word.id || makeId(),
      term: String(word.term || "").trim(),
      phonetic: String(word.phonetic || "").trim(),
      meaning: String(word.meaning || "").trim(),
      context: String(word.context || "").trim(),
      example: String(word.example || "").trim(),
      exampleZh: String(word.exampleZh || "").trim(),
      source: String(word.source || "未注明来源").trim(),
      // 标签最多 8 条；分类是用户自己建的盒子，一个词只归一处，留空就是未分类。
      tags,
      tag: tags[0] || "",
      category: String(word.category || "").trim().slice(0, 24),
      // 「重点」是一个跨分类、跨标签的全局标记：一个词标不标重点，与它归哪个盒子、
      // 挂哪些标签互不影响。不占标签名额，也不单独存一张表——跟着词走，备份和同步都自动带上。
      starred: word.starred === true,
      status: ["active", "known", "deleted"].includes(word.status) ? word.status : "active",
      createdAt: word.createdAt || new Date().toISOString(),
      statusChangedAt: word.statusChangedAt || null,
      updatedAt: word.updatedAt || word.statusChangedAt || word.createdAt || null,
      ...learn.fields(word)
    };
  }

  // localStorage 写满时 setItem 会直接抛错，界面却看不出来：用户以为存上了，
  // 刷新之后词就没了。所有写入统一走这里，写失败要明确说出来。
  function isQuotaError(error) {
    if (!error) return false;
    return error.name === "QuotaExceededError"
      || error.name === "NS_ERROR_DOM_QUOTA_REACHED"
      || error.code === 22
      || error.code === 1014;
  }

  let storageWarned = false;

  // 写失败不能只靠 toast：紧接着的成功提示会把它盖掉，用户看到的还是「已保存」。
  // 这里挂一条常驻横幅，直到刷新页面为止。
  function showStorageBanner() {
    if (document.querySelector("#storageFullBanner")) return;
    const bar = document.createElement("div");
    bar.className = "storage-banner";
    bar.id = "storageFullBanner";
    bar.setAttribute("role", "alert");
    bar.innerHTML = '<div><strong>本机存储已满，刚才的改动没有保存</strong><span>先导出备份，再清理旧数据。</span></div><button type="button">导出备份</button>';
    bar.querySelector("button").addEventListener("click", exportBackup);
    document.body.appendChild(bar);
    // 顶栏是吸顶的，横幅要落在它下面，别把导航盖住。
    const barHeight = document.querySelector(".topbar")?.getBoundingClientRect().height || 0;
    bar.style.top = `calc(${Math.round(barHeight) + 8}px + env(safe-area-inset-top))`;
  }

  function writeLocal(key, value, label = "改动") {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (error) {
      if (isQuotaError(error)) {
        showStorageBanner();
        if (!storageWarned) {
          storageWarned = true;
          // 让调用方的「已保存」提示先出现，再把这条覆盖上去。
          window.setTimeout(() => {
            showToast(
              `浏览器存储已满，${label}没有保存。先导出备份，再清理旧数据。`,
              "导出备份",
              exportBackup,
              9000
            );
          }, 60);
        }
      } else {
        showToast(`当前浏览器不允许保存${label}，可能正处在无痕模式`);
      }
      return false;
    }
  }

  // 词库原形索引的缓存，词库一变就作废。声明放在这里而不是用它的地方，
  // 免得 saveWords 在顶层初始化阶段被调到、撞上暂时性死区。
  let lemmaIndexCache = null;

  // state.words 在交互时先更新。基线只用于提取本页实际改过的字段，
  // 成功后重用原对象，确保“撤销”回调仍作用于现在这张卡。
  let baseline = lib.clone(state.words);
  let pendingSaves=0, appliedRevision=lib.snapshot.revision;
  let lastSave=Promise.resolve(true);
  const applying = () => pendingSaves>0;
  function adoptWords(record,draw=true) {
    if (record.revision<appliedRevision) return;
    const byId=new Map(state.words.map(w=>[w.id,w]));
    state.words=record.words.filter(isValidWord).map(entry=>{
      const next=normalizeWord(entry);
      const old=byId.get(next.id);
      if(!old) return next;
      for(const field of Object.keys(old)) if(!(field in next)) delete old[field];
      return Object.assign(old,next);
    });
    lemmaIndexCache=null;
    baseline=lib.clone(state.words);
    appliedRevision=record.revision;
    reconcileWordCategories();
    if (draw) renderAll();
  }
  lib.onChange((record,origin)=>{
    if(record.pending) {state.videoPending=record.pending;renderVideoCaptureBar();}
    if(record.seen) state.videoSeen=record.seen;
    if(origin==="home" || origin==="remote" || applying()) return;
    adoptWords(record);
    if(record.dirty) queueCloudPush();
    scheduleAutoBackup();
  });
  function saveWords({replace=false,expected,remote=false}={}) {
    lemmaIndexCache=null;
    const before=baseline;
    const after=lib.clone(state.words);
    const origin=remote ? "remote" : "home";
    const dirty=!remote;
    const startRevision=appliedRevision;
    baseline=after;
    pendingSaves++;
    let ok=false, conflict=false;
    const commit=lib.change(words=>replace
      ? {words:lib.merge([],after)}
      : lib.applyDelta(words,before,after),{origin,dirty,expected});
    lastSave=commit.then(out=>{
      ok=true;
      conflict=out.conflict || !replace && startRevision+1!==out.record.revision;
      if(dirty) markLocalChange();
      scheduleAutoBackup();
      if (out.conflict) showToast("其他页面已更改同一个词，已保留最新内容。");
      return true;
    }).catch(error=>{
      if(isQuotaError(error)) showStorageBanner();
      showToast(error?.message || "改动没有保存，已恢复上一次保存的词库。","",null,8500);
      return false;
    }).finally(()=>{
      pendingSaves--;
      if(!applying()) adoptWords(lib.snapshot,!ok || conflict);
    });
    return lastSave;
  }
  async function refreshWords() {
    while(applying()) await lastSave;
    await lib.refresh();
    if(!applying() && lib.snapshot.revision>appliedRevision) adoptWords(lib.snapshot);
    return lib.snapshot;
  }
  window.addEventListener("beforeunload",event=>{
    if(!applying() || !lib.active) return;
    event.preventDefault(); event.returnValue="";
  });

  function saveSettings() {
    writeLocal(SETTINGS_KEY, JSON.stringify(state.settings), "设置");
    markLocalChange();
  }

  function saveApiConfig() {
    const persisted = {
      preset: state.api.preset,
      baseUrl: state.api.baseUrl,
      model: state.api.model,
      saveKey: Boolean(state.api.saveKey),
      apiKey: state.api.saveKey ? state.api.apiKey : "",
      timeoutSec: state.api.timeoutSec,
      batchSize: state.api.batchSize,
      roles: state.api.roles
    };
    writeLocal(API_CONFIG_KEY, JSON.stringify(persisted), "接口配置");
  }

  function isApiConfigured() {
    const hasConnection = Boolean(state.api.baseUrl?.trim() && state.api.model?.trim());
    if (!hasConnection) return false;
    return state.api.preset === "custom" || Boolean(state.api.apiKey?.trim());
  }

  // 某个任务实际使用的模型与细致度；模型留空时跟随默认模型。
  function resolveTaskConfig(roleKey) {
    const role = state.api.roles?.[roleKey] || {};
    const levelKey = DETAIL_LEVELS[role.level] ? role.level : "standard";
    return {
      ...state.api,
      model: String(role.model || "").trim() || state.api.model,
      taskLevel: levelKey,
      level: DETAIL_LEVELS[levelKey]
    };
  }

  function updateApiUi() {
    const configured = isApiConfigured();
    elements.apiStatusDot.classList.toggle("is-configured", configured);
    elements.apiSettingsButton.title = configured
      ? `${state.api.model || "AI"} 已配置，点击修改`
      : "配置 AI 接口";
    elements.apiSettingsButton.setAttribute(
      "aria-label",
      configured ? "修改 AI 接口设置" : "配置 AI 接口"
    );
  }

  /* ---------------- 显示设置：主题 / 字号 / 卡片内容 ---------------- */

  const themeMedia = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function resolvedThemeName() {
    const pref = state.settings.theme;
    if (pref !== "system") return THEMES.includes(pref) ? pref : "paper";
    return themeMedia?.matches ? state.settings.systemDark : state.settings.systemLight;
  }

  function applyDisplayPreferences() {
    const root = document.documentElement;
    const resolved = resolvedThemeName();
    root.dataset.theme = THEMES.includes(resolved) ? resolved : "paper";
    root.dataset.themePref = state.settings.theme;
    root.dataset.typeScale = state.settings.typeScale === "large" ? "large" : "standard";
    root.dataset.density = state.settings.density === "compact" ? "compact" : "cozy";
    root.dataset.motion = state.settings.motion === false ? "off" : "on";
    root.dataset.pageTransition = PAGE_TRANSITIONS.includes(state.settings.pageTransition)
      ? state.settings.pageTransition
      : "push";

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const color = resolved === "black"
        ? "#000000"
        : resolved === "night"
          ? "#17191c"
          : resolved === "plain"
            ? "#f1f4f6"
            : "#f3eee4";
      meta.setAttribute("content", color);
    }
  }

  function markSegmented(container, activeValue, attribute) {
    if (!container) return;
    container.querySelectorAll(`[${attribute}]`).forEach((button) => {
      const active = button.getAttribute(attribute) === activeValue;
      button.classList.toggle("is-selected", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function syncDisplayControls() {
    const settings = state.settings;
    markSegmented(elements.themeControl, settings.theme, "data-theme-choice");
    markSegmented(elements.systemLightControl, settings.systemLight, "data-system-light");
    markSegmented(elements.systemDarkControl, settings.systemDark, "data-system-dark");
    markSegmented(elements.typeScaleControl, settings.typeScale, "data-type-scale");
    markSegmented(elements.densityControl, settings.density, "data-density");
    markSegmented(elements.pageTransitionControl, settings.pageTransition, "data-page-transition");
    markSegmented(elements.settingsMaskControl, settings.maskMode, "data-mask-mode");

    elements.systemThemeRows.hidden = settings.theme !== "system";
    elements.motionToggle.classList.toggle("is-on", settings.motion !== false);
    elements.motionToggle.setAttribute("aria-checked", settings.motion !== false ? "true" : "false");

    elements.displayChecks.forEach((input) => {
      input.checked = settings[input.dataset.displayToggle] !== false;
    });

    updateRevealControls();
  }

  function setDisplaySetting(key, value, { rerender = false } = {}) {
    state.settings[key] = value;
    saveSettings();
    applyDisplayPreferences();
    syncDisplayControls();
    if (rerender) renderStudy();
  }

  function resetDisplaySettings() {
    Object.assign(state.settings, DISPLAY_DEFAULTS);
    // 遮挡方式不属于纯显示项，但恢复默认时一起回到「遮中文」。
    state.settings.maskMode = "hide-zh";
    // 自动揭开也一起关掉，否则「恢复默认」还会自己倒数。
    state.settings.revealDelay = 0;
    state.settings.revealNextDelay = 0;
    saveSettings();
    applyDisplayPreferences();
    syncDisplayControls();
    applyMaskModeToButtons();
    updateRevealControls();
    setMaskGroup("en", false);
    setMaskGroup("zh", true);
    renderStudy();
    showToast("显示设置已恢复默认");
  }

  function makeId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function normalizePhonetic(value) {
    return String(value || "")
      .trim()
      .replace(/^[/\[\s]+/, "")
      .replace(/[/\]\s]+$/, "")
      .trim();
  }

  function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function replaceTermInText(text, from, to) {
    if (!text || !from || !to) return text;
    return text.replace(new RegExp(`\\b${escapeRegex(from)}\\b`, "gi"), to);
  }

  function formatDate(isoDate) {
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("zh-CN", {
      month: "short",
      day: "numeric"
    }).format(date);
  }

  function getWordById(id) {
    return state.words.find((word) => word.id === id);
  }

  function renderAll() {
    updateCounts();
    renderVideoCaptureBar();
    renderVideoGuideBar();
    renderStudy();
    if(state.currentView==="archive"){renderArchive();renderWordStoreCard();}
    if (state.currentView === "words") renderWordsView();
    renderBookShelf();
    applyMaskModeToButtons();
    syncAutoNextUi();
    syncOcrLang();
    updateApiUi();
    applyDisplayPreferences();
    syncDisplayControls();
  }

  function updateCounts() {
    const active = state.words.filter((word) => word.status === "active");
    const known = state.words.filter((word) => word.status === "known");
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const thisWeek = state.words.filter((word) => new Date(word.createdAt).getTime() >= weekAgo);

    elements.activeNavCount.textContent = active.length;
    elements.activeCount.textContent = active.length;
    elements.knownCount.textContent = known.length;
    elements.weekCount.textContent = thisWeek.length;
  }

  // 分类筛选对生词卡和统计用同一张嘴：屏幕上怎么算，按钮上的数就怎么算。
  function studyCategoryMatches(word) {
    if (state.studyCategory === "all") return true;
    const name = cleanCategoryName(word.category);
    if (state.studyCategory === STUDY_UNCATEGORIZED) return !name;
    return name === state.studyCategory;
  }

  function getStudyWords() {
    const base = state.words
      .filter((word) => word.status === state.studyStatus && studyCategoryMatches(word))
      .sort((a, b) => {
        // 已掌握按「什么时候会的」排，未掌握按「什么时候加的」排，都是新的在前。
        const left = state.studyStatus === "known" ? (a.statusChangedAt || a.createdAt) : a.createdAt;
        const right = state.studyStatus === "known" ? (b.statusChangedAt || b.createdAt) : b.createdAt;
        return new Date(right) - new Date(left);
      });

    // 标签是「这批」的唯一入口：阅读器一次挑出来的词共用一个标签；
    // 一个词挂了几条标签，就同时属于几批。重点再叠一层，两个条件都要满足。
    const tagged = state.studyTag
      ? base.filter((word) => wordTags(word).includes(state.studyTag))
      : base;
    const scoped = state.studyStarred
      ? tagged.filter((word) => word.starred)
      : tagged;

    const query = state.search.trim().toLowerCase();
    const visible = query
      ? scoped.filter((word) => [
        word.term,
        word.phonetic,
        word.meaning,
        word.context,
        ...(word.contexts || []).map(c=>c.text+" "+c.meaning),
        word.example,
        word.exampleZh
      ].join(" ").toLowerCase().includes(query))
      : scoped;

    return { base, scoped, visible, query };
  }

  // 重点筛选按钮的计数与开合状态：生词卡只数当前分类、当前状态下待复习的，
  // 词汇页跟着状态筛选走。
  function updateStarFilterCounts() {
    const studyStarred = state.words.filter((word) => (
      word.status === state.studyStatus && word.starred && studyCategoryMatches(word)
    )).length;
    const listStarred = state.words.filter((word) => {
      if (!word.starred) return false;
      return state.wordsStatus === "all" ? word.status !== "deleted" : word.status === state.wordsStatus;
    }).length;
    syncStarFilterUi(elements.studyStarredFilter, elements.studyStarredCount, studyStarred, state.studyStarred);
    syncStarFilterUi(elements.wordsStarredFilter, elements.wordsStarredCount, listStarred, state.wordsStarred);
  }

  function syncStarFilterUi(button, countEl, count, active) {
    if (button) {
      button.classList.toggle("is-on", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    }
    if (countEl) countEl.textContent = String(count);
  }

  // 标 / 取消重点：只改这一个词，再把屏幕上对应的卡片、行、按钮就地改掉，
  // 不整页重画——重画会让正在看的那张卡跳走。只有词要从「只看重点」里消失时才重排。
  function setWordStar(id, value) {
    const word = getWordById(id);
    if (!word) return false;
    const next = typeof value === "boolean" ? value : !word.starred;
    if (Boolean(word.starred) === next) return false;
    word.starred = next;
    saveWords();
    reflectStar(word);
    updateStarFilterCounts();
    if (!next && state.currentView === "study" && state.studyStarred) renderStudy();
    else if (!next && state.currentView === "words" && state.wordsStarred) renderWordsView();
    showToast(next ? `已标为重点：${word.term}` : `取消重点：${word.term}`, "", null, 1800);
    return true;
  }

  function reflectStar(word) {
    const on = Boolean(word.starred);
    const nodes = document.querySelectorAll(`[data-word-id="${cssEscape(word.id)}"]`);
    nodes.forEach((node) => {
      node.classList.toggle("is-starred", on);
      node.querySelectorAll('[data-action="star"], [data-word-star]').forEach((button) => {
        button.classList.toggle("is-on", on);
        button.setAttribute("aria-pressed", on ? "true" : "false");
        button.title = on ? "取消重点" : "标为重点";
        button.setAttribute("aria-label",button.title);
      });
    });
  }

  function cssEscape(value) {
    if (window.CSS && typeof CSS.escape === "function") return CSS.escape(String(value));
    return String(value).replace(/["\\]/g, "\\$&");
  }

  // 只列当前状态下还有词的标签：这一批背完了，它就从下拉里消失，自动回到全部。
  function studyTagList() {
    const tags = new Set();
    for (const word of state.words) {
      if (word.status !== state.studyStatus) continue;
      for (const tag of wordTags(word)) tags.add(tag);
    }
    return [...tags].sort((left, right) => left.localeCompare(right, "zh-CN"));
  }

  // 切卡会重渲染整页，下拉不能每次都重建，否则正在用的选项会闪。
  let studyTagSignature = null;

  function renderStudyTagOptions() {
    if (!elements.studyTagFilter) return;
    const tags = studyTagList();
    if (state.studyTag && !tags.includes(state.studyTag)) state.studyTag = "";
    const signature = tags.join("\u0001");
    if (signature !== studyTagSignature) {
      studyTagSignature = signature;
      elements.studyTagFilter.innerHTML = ['<option value="">全部标签</option>']
        .concat(tags.map((tag) => `<option value="${escapeHtml(tag)}">${escapeHtml(tag)}</option>`))
        .join("");
    }
    elements.studyTagFilter.value = state.studyTag;
    elements.studyTagFilter.hidden = tags.length === 0;
  }

  // 分类下拉在生词卡上方：默认「全部分类」，末项是兜底的「未分类」。
  // 分类名列表变了才重建，否则切卡刷新时下拉会闪。
  const STUDY_UNCATEGORIZED = "__uncat__";
  const STUDY_STATUS_LABELS = { active: "未掌握", known: "已掌握" };
  let studyCategorySignature = null;

  function renderStudyCategoryOptions() {
    const select = elements.studyCategoryFilter;
    if (!select) return;
    const names = state.wordCategories.slice();
    const signature = names.join("\u0001");
    if (signature !== studyCategorySignature) {
      studyCategorySignature = signature;
      select.innerHTML = ['<option value="all">全部分类</option>']
        .concat(names.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`))
        .concat([`<option value="${STUDY_UNCATEGORIZED}">未分类</option>`])
        .join("");
    }
    // 分类被删掉后，筛选不该卡在一个不存在的名字上。
    if (state.studyCategory !== "all"
      && state.studyCategory !== STUDY_UNCATEGORIZED
      && !names.includes(state.studyCategory)) {
      state.studyCategory = "all";
    }
    select.value = state.studyCategory;
  }

  // 两个状态按钮上的数字：只按分类算，不受标签/搜索影响——它回答的是
  // 「这个分类里还有多少没背、多少已经会了」。
  function renderStudyStatusCounts() {
    let active = 0;
    let known = 0;
    for (const word of state.words) {
      if (!studyCategoryMatches(word)) continue;
      if (word.status === "active") active += 1;
      else if (word.status === "known") known += 1;
    }
    if (elements.studyActiveInCategory) elements.studyActiveInCategory.textContent = String(active);
    if (elements.studyKnownInCategory) elements.studyKnownInCategory.textContent = String(known);
    if (elements.studyStatusControl) {
      elements.studyStatusControl.querySelectorAll("[data-study-status]").forEach((button) => {
        const on = button.dataset.studyStatus === state.studyStatus;
        button.classList.toggle("is-selected", on);
        button.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
  }

  // 筛选一变，列表从头铺：否则换完筛选还停在「已展开到 300 张」的位置。
  function resetStudyPaging() {
    state.studyIndex = 0;
    state.studyLimit = STUDY_CARD_PAGE;
  }

  const one=id=>document.getElementById(id);
  let roundActive=false,practicePill=false;
  const canPractice=w=>Boolean(w.meaning || learn.contexts(w).some(c=>learn.matches(c.text,w.term,c.surface).length));
  const dueSelection=()=>{
    const all=getStudyWords().visible.filter(canPractice);
    if(state.studyStatus==="known" || one("roundScope").value==="all") return all;
    return learn.schedule(all);
  };
  const recall=CizheRecall.make({
    lib,host:one("recallHost"),
    onExit(){
      roundActive=false;
      renderStudy();
      one("startRecall").focus({preventScroll:true});
    },
    onLocate(c,w){
      const url=new URL("./reader/",location.href);
      url.searchParams.set("doc",c.docId);
      if(c.blockId) url.searchParams.set("at",c.blockId);
      url.searchParams.set("card",w.id);
      url.searchParams.set("clip",String(Math.max(0,learn.contexts(w).findIndex(x=>learn.signature(x)===learn.signature(c)))));
      window.open(url.href,"_blank","noopener,noreferrer");
      return false;
    },
    onEdit(id){const item=getWordById(id);if(item) openEditDialog(item);},
    onNext(check){const n=one("roundScope").value==="due" && state.studyStatus==="active"?dueSelection().length:0;
      if(check) return n;if(n) startRound();
    },
    onLibrary(){setView("import");}
  });
  function startRound(options={}){
    const {word,medical=false,pair=false,demo=false}=options;
    let pool=word?[word]:dueSelection();
    if(!demo && !pool.length) pool=getStudyWords().visible.filter(canPractice);
    if(word && !canPractice(word) && !demo){openEditDialog(word);return;}
    const picked=medical ? pool.filter(w=>w.medical || learn.medicalType(w)!=="term" || /医学|论文|medical/i.test(w.source+" "+w.category)) :pool;
    const sample=demo || medical && !picked.length;
    if(!sample && !picked.length){
      const first=getStudyWords().visible[0];
      if(!first) {showToast("当前筛选没有词卡，可以换一组。");return;}
      openEditDialog(first);
      return;
    }
    roundActive=true;
    clearRevealTimer();
    one("studyOptions").hidden=true;
    one("openFilters").setAttribute("aria-expanded","false");
    one("studyView").classList.add("practicing");
    one("studyEmpty").hidden=true;
    const limit=Number(one("roundSize").value) || 10;
    recall.open(picked.slice(0,limit),{medical,pair,demo:sample});
    one("recallHost").scrollIntoView({block:"start",behavior:"instant"});
  }
  function updateStudyTop(visible,narrowed){
    const empty=!state.words.length;
    if(!empty && recall.active() && recall.isDemo() && !roundActive) {recall.exit();return;}
    one("studyView").classList.toggle("practicing",roundActive);
    one("studyView").classList.toggle("is-first",empty && !roundActive);
    if(empty && !roundActive && !recall.active()) recall.open([],{demo:true,welcome:true,focus:false});
    const count=state.studyStatus==="known" ? visible.length : visible.filter(w=>learn.due(w)).length;
    const total=visible.length;
    one("studyTitle").textContent=state.studyStatus==="known"?"已掌握":narrowed?"筛选结果":"今天复习";
    one("heroCount").textContent=String(narrowed ? total:count)+" 个词";
    one("openFilters").classList.toggle("narrowed",narrowed);
    const can=visible.filter(canPractice);
    one("openFilters").setAttribute("aria-label","遮挡方式、搜索与筛选，当前"+one("openFilters").textContent.trim());
    const current=state.studyStatus==="known" || one("roundScope").value==="all"?can:can.filter(w=>learn.due(w));
    one("startRecall").disabled=!total;
    one("startRecallText").textContent=!can.length && total?"补充释义":!current.length && total?"自由练习":"原句练习";
    one("startRecall").title=current.length?"本轮最多 "+Math.min(current.length,Number(one("roundSize").value))+" 个词，找不到原句时改用普通词卡":"没有到期词卡时，可以自行选择练习";
    one("studyDone").hidden=empty || narrowed || count>0 || roundActive;
    if(!one("studyDone").hidden){
      const next=Math.min(...visible.map(w=>Number(w.review?.due || Infinity)));
      one("doneTitle").textContent=total?"今天的复习已完成":"生词卡已整理完";
      one("doneDetail").textContent=total && Number.isFinite(next) ?
        "下次复习 "+new Date(next).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})+"，也可以提前练习。" :
        "你可以回看已掌握的词，或从阅读中收下新词。";
    }
    one("roundSummary").textContent="本轮最多 "+one("roundSize").value+" 个词，先练到期词，再练新词。";
    if(roundActive) clearRevealTimer();
  }
  function refreshAccessibility(card){
    if(!card)return;
    const hidden=card.classList.contains("is-en-hidden");
    for(const node of card.querySelectorAll(".maskable")){
      const covered=node.classList.contains("is-hidden"), content=node.querySelector(".mask-block-content");
      content.setAttribute("aria-hidden",String(covered));
      const name=node.dataset.maskGroup==="en"?"英文":"中文";
      node.setAttribute("aria-label",node.querySelector(".missing-meaning")?"补充释义，打开编辑":covered?"显示"+name:content.textContent.replace(/\s+/g," ").trim()+"，点按遮住"+name);
      const speak=node.querySelector("[data-speak]"); if(speak) speak.tabIndex=covered?-1:0;
    }
    card.querySelectorAll(".example-panel").forEach(el=>el.setAttribute("aria-hidden",String(el.classList.contains("is-hidden"))));
    card.querySelectorAll("mark").forEach(el=>{
      el.setAttribute("aria-hidden",String(hidden));
      if(hidden && !el.previousElementSibling?.classList.contains("ux-spoken-blank")) {
        const blank=document.createElement("span");
        blank.className="ux-spoken-blank";blank.textContent="（填空）";el.before(blank);
      } else if(!hidden && el.previousElementSibling?.classList.contains("ux-spoken-blank")) {
        el.previousElementSibling.remove();
      }
    });
    const source=card.querySelector(".source-chip");
    if(source) source.textContent=(hidden?source.dataset.covered:source.dataset.source) || "未注明来源";
  }
  function focusAfterCard(index){
    const cards=elements.wordGrid.querySelectorAll(".word-card");
    const card=cards[Math.min(index,cards.length-1)];
    const target=card?.querySelector(".maskable.is-hidden") || card?.querySelector(".maskable") ||
      (!one("studyDone").hidden?one("doneTitle"):!elements.searchEmpty.hidden?elements.clearSearchButton:one("openFilters"));
    target?.focus({preventScroll:true});
  }
  function bindStudyUi(){
    const panel=one("studyOptions"),trigger=one("openFilters");
    trigger.addEventListener("click",()=>{
      panel.hidden=!panel.hidden;trigger.setAttribute("aria-expanded",String(!panel.hidden));
      if(!panel.hidden) elements.searchInput.setAttribute("aria-label","搜索单词、释义或原句");
    });
    one("startRecall").addEventListener("click",()=>startRound());
    one("paperRound").addEventListener("click",()=>startRound({medical:true}));
    one("sampleRound").addEventListener("click",()=>startRound({demo:true}));
    one("paperDemo").addEventListener("click",()=>startRound({demo:true,medical:true}));
    one("roundSize").value=localStorage.getItem("cizhe.round.size") || "10";
    one("roundSize").addEventListener("change",()=>{writeLocal("cizhe.round.size",one("roundSize").value);renderStudy();});
    one("roundScope").addEventListener("change",renderStudy);
    one("layoutChoice").value=localStorage.getItem("cizhe.card.layout") || "auto";
    one("layoutChoice").addEventListener("change",()=>{writeLocal("cizhe.card.layout",one("layoutChoice").value);resetStudyPaging();renderStudy();});
    window.matchMedia("(max-width: 680px)").addEventListener("change",()=>{if(!roundActive) renderStudy();});
    document.addEventListener("click",e=>{
      for(const popup of document.querySelectorAll(".ux-more[open],.ux-card-menu[open]")){
        if(!popup.contains(e.target) || e.target.closest("button,a")) popup.open=false;
      }
    });
    document.addEventListener("keydown",event=>{
      if(event.key!=="Escape" || document.querySelector("dialog[open]")) return;
      const popup=document.querySelector(".ux-more[open],.ux-card-menu[open]");
      if(popup){popup.open=false;popup.querySelector("summary").focus();}
      else if(roundActive && state.currentView==="study") recall.exit();
      else if(!panel.hidden){panel.hidden=true;trigger.setAttribute("aria-expanded","false");trigger.focus();}
    });
    document.addEventListener("visibilitychange",()=>{
      if(!document.hidden && !roundActive && state.currentView==="study") renderStudy();
    });
    const refreshDue=()=>{if(!roundActive && state.currentView==="study" && !document.hidden) {
      const {visible,query}=getStudyWords();
      updateStudyTop(visible,Boolean(query || state.studyTag || state.studyStarred || state.studyCategory!=="all" || state.studyStatus==="known"));
    }};
    window.setInterval(refreshDue,60000);
  }
  function renderStudy() {
    renderStudyCategoryOptions();
    renderStudyTagOptions();
    renderStudyStatusCounts();
    updateStarFilterCounts();
    const { visible, query } = getStudyWords();
    // 开了自动揭开也进单张卡视图：一次只背一张，倒数才有意义。
    const layout=one("layoutChoice").value;
    const compact=layout==="single" || layout==="auto" && window.matchMedia("(max-width: 680px)").matches;
    const focus=(compact || Boolean(state.settings.autoNext) || revealDelaySeconds()>0) && visible.length>0;
    const narrowed = Boolean(query) || Boolean(state.studyTag) || Boolean(state.studyStarred)
      || state.studyCategory !== "all" || state.studyStatus === "known";
    const hasAnyWord = state.words.length > 0;

    elements.studyEmpty.hidden = hasAnyWord || narrowed;
    elements.searchEmpty.hidden = !hasAnyWord || !narrowed || visible.length > 0;
    if (!elements.searchEmpty.hidden) {
      const title = elements.searchEmpty.querySelector("h2");
      const text = elements.searchEmpty.querySelector("p");
      const clear = elements.searchEmpty.querySelector("button");
      const statusLabel = STUDY_STATUS_LABELS[state.studyStatus] || "待复习";
      const categoryLabel = state.studyCategory === "all"
        ? ""
        : (state.studyCategory === STUDY_UNCATEGORIZED ? "未分类" : state.studyCategory);
      if (categoryLabel) {
        if (title) title.textContent = `「${categoryLabel}」里还没有${statusLabel}的词`;
        if (text) text.textContent = state.studyStatus === "known"
          ? "这个分类的词都还在待复习里，先去背几张。"
          : "换个分类或状态看看，也可以在词汇页把词归进来。";
        if (clear) clear.textContent = "清除筛选";
      } else if (state.studyStatus === "known") {
        if (title) title.textContent = "还没有已掌握的词";
        if (text) text.textContent = "在生词卡上点「移入已掌握」，词就会来这里。";
        if (clear) clear.textContent = "回未掌握";
      } else if (state.studyStarred && !state.studyTag && !query) {
        if (title) title.textContent = "还没有标重点的词";
        if (text) text.textContent = "在卡片右上角点一下星号，要紧的词就能单独收成一批。";
        if (clear) clear.textContent = "看全部生词";
      } else if (state.studyTag) {
        if (title) title.textContent = `「${state.studyTag}」下还没有词`;
        if (text) text.textContent = "换个标签，或者先把这批词背完。";
        if (clear) clear.textContent = "清除筛选";
      } else {
        if (title) title.textContent = "没有找到这个词";
        if (text) text.textContent = "换一个关键词试试。";
        if (clear) clear.textContent = "清除搜索";
      }
    }
    updateStudyTop(visible,narrowed);
    if(roundActive){elements.studyEmpty.hidden=true;return;}
    elements.studyPager.hidden = !focus;
    elements.wordGrid.classList.toggle("is-focus", focus);

    if (!focus) {
      state.studyIndex = 0;
      clearRevealTimer();
      // 一万词全铺进去，光 innerHTML 解析就要十几秒。先给 60 张，不够再点。
      const limit = Math.max(STUDY_CARD_PAGE, Number(state.studyLimit) || STUDY_CARD_PAGE);
      const shown = visible.slice(0, limit);
      const rest = visible.length - shown.length;
      elements.wordGrid.innerHTML = shown.map(renderWordCard).join("");
      elements.wordGrid.querySelectorAll(".word-card").forEach(refreshAccessibility);
      if (elements.studyMore) {
        elements.studyMore.hidden = rest <= 0;
        elements.studyMore.textContent = rest > 0
          ? `再显示 ${Math.min(STUDY_CARD_PAGE, rest)} 张${rest > STUDY_CARD_PAGE ? `（还有 ${rest} 张）` : ""}`
          : "";
      }
      updateRevealControls();
      return;
    }

    if (elements.studyMore) elements.studyMore.hidden = true;

    state.studyIndex = Math.min(Math.max(0, state.studyIndex), visible.length - 1);
    elements.wordGrid.innerHTML = renderWordCard(visible[state.studyIndex]);
    refreshAccessibility(elements.wordGrid.firstElementChild);
    elements.pagerCount.textContent = `${state.studyIndex + 1} / ${visible.length}`;
    elements.pagerPrev.disabled = state.studyIndex === 0;
    elements.pagerNext.disabled = state.studyIndex >= visible.length - 1;
    restartReveal();
    updateRevealControls();
  }

  function moveStudy(step) {
    const { visible } = getStudyWords();
    if (!visible.length) return;
    const next = Math.min(Math.max(0, state.studyIndex + step), visible.length - 1);
    if (next === state.studyIndex) return;
    state.studyIndex = next;
    renderStudy();
  }

  function renderWordCard(word) {
    const hiddenEnglish = state.settings.maskMode === "hide-en" || state.settings.maskMode === "hide-both";
    const hiddenChinese=Boolean(word.meaning) && ["hide-zh","hide-both"].includes(state.settings.maskMode);
    const show = {
      phonetic: state.settings.showPhonetic !== false,
      source: state.settings.showSource !== false,
      context: state.settings.showContext !== false,
      example: state.settings.showExample !== false,
      exampleZh: state.settings.showExampleZh !== false,
      tools: state.settings.showTools !== false
    };
    const meaning = word.meaning || "释义待补充 · 点按编辑";
    const phonetic = show.phonetic ? normalizePhonetic(word.phonetic) : "";
    const contexts=learn.contexts(word);
    const primary=contexts[0];
    const context=word.context ? `<p class="context-text">${learn.highlight(word.context,word.term,primary?.surface)}</p>`:"";
    const next=word.review?.due && !learn.due(word) ? new Date(word.review.due).toLocaleDateString("zh-CN",{month:"numeric",day:"numeric"})+" 复习":"";
    const media=primary && learn.media(primary);
    const example = word.example && show.example
      ? `
        <div class="example-panel ${hiddenChinese ? "is-hidden" : ""}" data-mask-partner="zh">
          <span class="example-label">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m12 3 1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3Z"></path>
            </svg>
            补充例句
          </span>
          <p class="example-text">${highlightTerm(word.example, word.term)}</p>
          ${word.exampleZh && show.exampleZh ? `<p class="example-translation">${escapeHtml(word.exampleZh)}</p>` : ""}
        </div>
      `
      : "";
    const aiLoading = state.generatingWordIds.has(word.id);
    const starred = Boolean(word.starred);
    const originalSource=word.source || "未注明来源";
    const coveredSource=learn.decorate(originalSource,learn.matches(originalSource,word.term,primary?.surface),()=>"···");
    const sourceChip = show.source
      ? `<span class="source-chip" data-source="${escapeHtml(originalSource)}" data-covered="${coveredSource}">${hiddenEnglish?coveredSource:escapeHtml(originalSource)}</span>`
      : "";
    const speakTool = show.tools
      ? `
              <span class="word-tools">
                <span class="speak-button" role="button" tabindex="0" data-speak="${escapeHtml(word.term)}">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 10v4h3l4 3V7l-4 3H5Z"></path>
                    <path d="M15 9.5a4 4 0 0 1 0 5M17.5 7a7 7 0 0 1 0 10"></path>
                  </svg>
                  朗读
                </span>
              </span>`
      : "";

    return `
      <article class="word-card ${hiddenEnglish ? "is-en-hidden" : ""} ${starred ? "is-starred" : ""}" data-word-id="${escapeHtml(word.id)}">
        <div class="card-top">
          ${sourceChip}
          <div class="card-top-actions">
            <button class="icon-button star-button ${starred ? "is-on" : ""}" data-action="star"
              aria-pressed="${starred ? "true" : "false"}"
              aria-label="${starred ? "取消" : "标为"}重点"
              title="${starred ? "取消重点" : "标为重点"}">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m12 3.4 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.6l5.9-.9Z"></path>
              </svg>
            </button>
            <button class="icon-button" data-action="edit" aria-label="编辑当前词" title="编辑单词卡">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m4 16-.5 4.5L8 20 19 9l-4-4L4 16Z"></path>
                <path d="m13.5 6.5 4 4"></path>
              </svg>
            </button>
            <details class="ux-card-menu"><summary class="ux-card-more" aria-label="更多词卡操作">•••</summary>
              <div class="ux-card-list">
                <button data-action="practice">练这张卡</button>
                <button data-action="research">论文练习</button>
                <button data-action="ai-enrich" class="ai-enrich-button" ${aiLoading?"disabled":""}>${aiLoading?"正在生成…":"AI 补充释义"}</button>
                <button class="remove-button" data-action="delete">移出词库</button>
              </div>
            </details>
          </div>
        </div>

        <div class="word-stage">
          <button class="maskable english-block ${hiddenEnglish ? "is-hidden" : ""}" data-maskable="en" data-mask-group="en" aria-label="英文区域，点按显示或遮挡">
            <span class="mask-block-content">
              <span class="english-word">${escapeHtml(word.term)}${phonetic ? `<span class="word-phonetic">/${escapeHtml(phonetic)}/</span>` : ""}</span>
              ${speakTool}
            </span>
            <span class="mask-placeholder">
              <span class="mask-hint">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"></path>
                  <circle cx="12" cy="12" r="2.5"></circle>
                </svg>
                <span data-mask-hint>点按显示英文</span>
              </span>
              <span class="reveal-bar" aria-hidden="true"></span>
            </span>
          </button>

          <div class="maskable meaning-block ${hiddenChinese ? "is-hidden" : ""}" data-maskable="zh" data-mask-group="zh" role="button" tabindex="0" aria-label="中文区域，点按显示或遮挡">
            <span class="mask-block-content">
              <span class="meaning-text ${word.meaning ? "" : "missing-meaning"}">${escapeHtml(meaning)}</span>
            </span>
            <span class="mask-placeholder">
              <span class="mask-hint">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"></path>
                  <circle cx="12" cy="12" r="2.5"></circle>
                </svg>
                <span data-mask-hint>点按显示中文</span>
              </span>
              <span class="reveal-bar" aria-hidden="true"></span>
            </span>
          </div>
        </div>

        ${show.context && context ? `
        <div class="context-row">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 6h14M5 11h14M5 16h9"></path>
          </svg>
          ${context}
        </div>` : ""}
        <div class="card-context-actions">
          ${word.context?'<button data-action="practice">练这句</button>':'<button data-action="edit">补充原句</button>'}
          ${contexts.length>1?`<button data-action="compare">${contexts.length} 个语境 · 对照</button>`:""}
          ${media?`<a href="${escapeHtml(media)}" rel="noopener noreferrer" target="_blank">回看 ${videoClock(primary.at)}</a>`:primary?.docId?'<button data-action="source">回到原文</button>':""}
          ${next?`<small>${next}</small>`:""}
        </div>

        <div class="card-actions">
          ${word.status === "known" ? `
          <button class="known-button is-restore" data-action="restore">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 5h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9"></path>
              <path d="M4 12h10M11 9l3 3-3 3"></path>
            </svg>
            放回生词卡
          </button>` : `
          <button class="known-button" data-action="known">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m5 12 4.2 4.2L19 6.5"></path>
            </svg>
            移入已掌握
          </button>`}
        </div>
        ${example}
      </article>
    `;
  }

  function highlightTerm(context, term) {
    return learn.highlight(context,term);
  }

  function archiveStamp(word) {
    return new Date(word.statusChangedAt || word.createdAt);
  }

  // 本地日历日（不按 UTC 切，否则晚上 8 点后背的词会算到第二天）。
  function archiveDayKey(word) {
    const date = archiveStamp(word);
    if (Number.isNaN(date.getTime())) return "0000-00-00";
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function archiveDayParts(key) {
    const [year, month, day] = key.split("-").map(Number);
    return year ? { year, month, day } : null;
  }

  // 组头写两个层次：先说人话（今天 / 昨天），再给绝对日期和星期，翻旧账时不至于靠猜。
  function archiveDayLabel(key) {
    const parts = archiveDayParts(key);
    if (!parts) return "时间未知";
    const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const diffDays = Math.round((startOfDay(new Date()) - startOfDay(new Date(parts.year, parts.month - 1, parts.day))) / 86400000);
    if (diffDays === 0) return "今天";
    if (diffDays === 1) return "昨天";
    if (diffDays === 2) return "前天";
    return `${parts.month}月${parts.day}日`;
  }

  function archiveDayDateText(key) {
    const parts = archiveDayParts(key);
    if (!parts) return "";
    const date = new Date(parts.year, parts.month - 1, parts.day);
    // 年月日和星期分开取，拼的时候留一个间隔；不然 zh-CN 会贴成「12月10日周四」。
    const day = new Intl.DateTimeFormat("zh-CN", {
      month: "long",
      day: "numeric",
      ...(parts.year === new Date().getFullYear() ? {} : { year: "numeric" })
    }).format(date);
    const weekday = new Intl.DateTimeFormat("zh-CN", { weekday: "short" }).format(date);
    return `${day} · ${weekday}`;
  }

  function syncArchiveGroupControl() {
    elements.archiveGroupControl?.querySelectorAll("[data-archive-group]").forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.archiveGroup === state.archiveGroup);
    });
  }

  let archiveLimit=80;
  function renderArchive() {
    const archived = state.words
      .filter((word) => word.status === state.archiveFilter)
      .sort((a, b) => archiveStamp(b) - archiveStamp(a) || new Date(b.createdAt) - new Date(a.createdAt));

    syncArchiveGroupControl();
    elements.archiveBigCount.textContent = archived.length;
    elements.archiveBigCount.nextElementSibling.textContent=state.archiveFilter==="deleted"?"个词已移除":"个词已掌握";
    elements.archiveEmpty.hidden = archived.length > 0;

    if (!archived.length) {
      elements.archiveList.innerHTML = "";
    } else if (state.archiveGroup === "alpha") {
      const ordered = archived.slice().sort((a, b) => a.term.localeCompare(b.term, "en", { sensitivity: "base" }));
      elements.archiveList.innerHTML = `<div class="archive-list">${ordered.slice(0,archiveLimit).map((word) => renderArchiveRow(word, true)).join("")}</div>`;
    } else {
      // 归档本来就按时间倒序，分组用 Map 的插入顺序，不用再排一遍。
      const byDay = new Map();
      for (const word of archived.slice(0,archiveLimit)) {
        const key = archiveDayKey(word);
        if (!byDay.has(key)) byDay.set(key, []);
        byDay.get(key).push(word);
      }
      const keys = [...byDay.keys()];
      const span=renderArchiveSpan([...new Set(archived.map(archiveDayKey))],archived.length);
      elements.archiveList.innerHTML = `<div class="archive-days">${span}${keys.map((key) => {
        const dayWords = byDay.get(key);
        return `
          <section class="archive-day">
            <div class="archive-day-head">
              <strong>${escapeHtml(archiveDayLabel(key))}</strong>
              <time datetime="${escapeHtml(key)}">${escapeHtml(archiveDayDateText(key))}</time>
              <span class="archive-day-count">${dayWords.length} 个词</span>
            </div>
            <div class="archive-list">${dayWords.map((word) => renderArchiveRow(word, false)).join("")}</div>
          </section>`;
      }).join("")}</div>`;
    }

    const more=document.getElementById("archiveNext");
    more.hidden=archived.length<=archiveLimit;
    more.textContent=`再看 ${Math.min(80,archived.length-archiveLimit)} 个 · 剩余 ${archived.length-archiveLimit} 个`;
    const emptyTitle = elements.archiveEmpty.querySelector("h2");
    const emptyText = elements.archiveEmpty.querySelector("p");
    if (state.archiveFilter === "known") {
      emptyTitle.textContent="还没有标记为已掌握的词";
      emptyText.textContent="在生词卡上选择“移入已掌握”，词就会来到这里。";
    } else {
      emptyTitle.textContent = "没有移除的单词";
      emptyText.textContent = "从生词卡或已掌握页面移除的单词会暂存在这里。";
    }
  }

  // 一条时间概览：从哪天开始、横跨多少天、一共多少词。天数按有记录的日历日算，不是首尾相减。
  function renderArchiveSpan(keys, total) {
    const valid = keys.map(archiveDayParts).filter(Boolean).sort((left, right) =>
      (left.year - right.year) || (left.month - right.month) || (left.day - right.day));
    if (!valid.length) return "";
    const first = valid[0];
    const last = valid[valid.length - 1];
    const firstText = `${first.month}月${first.day}日`;
    const lastText = first === last ? firstText : `${last.month}月${last.day}日`;
    const noun = state.archiveFilter === "known" ? "背会" : "移除";
    const days = valid.length;
    return `<p class="archive-span">从 ${firstText} 到 ${lastText}，${days} 天里有${noun}记录 · 共 ${total} 个词</p>`;
  }

  function renderArchiveRow(word, showDate) {
    const isDeleted = word.status === "deleted";
    const primaryAction = isDeleted ? "restore" : "restore";
    const secondaryAction = isDeleted ? "permanent-delete" : "soft-delete";
    // 按时间分组时日期已经在组头上，行里不再重复一遍。
    const metaText = `${isDeleted ? "已移除" : "已掌握"}${showDate ? ` · ${formatDate(word.statusChangedAt || word.createdAt)}` : ""}`;
    return `
      <article class="archive-row" data-word-id="${escapeHtml(word.id)}">
        <div>
          <strong class="archive-word">${escapeHtml(word.term)}</strong>
          <span class="archive-meaning">${escapeHtml(word.meaning || "释义未填写")}</span>
          <span class="archive-meta">${metaText}</span>
        </div>
        <div class="archive-row-actions">
          <button data-action="${primaryAction}">${isDeleted ? "恢复" : "放回生词卡"}</button>
          <button class="danger-action" data-action="${secondaryAction}">${isDeleted ? "彻底删除" : "移除"}</button>
        </div>
      </article>
    `;
  }

  // ── 词汇视图：状态筛选 + 分类/来源分组 + 多标签 ──────────────────
  // 分类是用户自己起的盒子，一层、一个词归一处；标签可以挂好几条，用来交叉找词。
  // 来源分组仍保留：它能回答「这些词是哪篇文章里攒的」，分类回答不了。
  const WORDS_STATUS_LABELS = { active: "生词", known: "已掌握", deleted: "已移除" };
  const WORDS_GROUP_ORDER = ["reading", "summary", "book", "other"];
  // 来源分组名只写一份：页面上显示、导出时取默认牌组名，都用这表。
  const WORDS_GROUPS = {
    reading: { title: "阅读器攒的词", hint: "读文章时点的生词" },
    summary: { title: "文章摘要里的术语", hint: "概览页点「加入遮词」的术语" },
    book: { title: "从词书挑的", hint: "词书页勾选加入" },
    other: { title: "手动添加或其他", hint: "粘贴、照片识别、演示词" }
  };
  const WORDS_GROUP_BY_LABELS = { category: "按分类", source: "按来源", time: "按时间" };
  // 「未分类」是兜底盒子：可以当范围导出，但不能改名、不能删，也不许用户建同名分类。
  const WORDS_UNCATEGORIZED_KEY = "未分类";

  function wordsSourceLabel(source) {
    const text = String(source || "未注明来源");
    const cut = text.indexOf(" · ");
    return cut > 0 ? (text.slice(cut + 3).trim() || text) : text;
  }

  function wordsSourceGroup(word) {
    const source = String(word.source || "");
    let key = "other";
    if (source.startsWith("阅读器摘要 · ")) key = "summary";
    else if (source.startsWith("阅读器 · ")) key = "reading";
    else if (WORD_BOOKS.some((book) => book.title === source)) key = "book";
    return { key, ...WORDS_GROUPS[key] };
  }

  // 分页计数按「分组类型 + 组名」记，分类改了名也不串组。
  function wordsGroupKey(groupType, key) {
    if (groupType === "source") return `src:${key}`;
    if (groupType === "time") return `time:${key}`;
    return `cat:${key}`;
  }

  function resetWordsLimits() {
    state.wordsLimits = {};
    state.wordsGroupLimit = WORDS_GROUP_PAGE;
  }

  function collectWordTags() {
    const tags = new Set();
    for (const word of state.words) {
      if (word.status === "deleted") continue;
      for (const tag of wordTags(word)) tags.add(tag);
    }
    return [...tags].sort((left, right) => left.localeCompare(right, "zh-CN"));
  }

  function renderWordsTagOptions() {
    const tags = collectWordTags();
    if (elements.wordsTagOptions) {
      elements.wordsTagOptions.innerHTML = tags
        .map((tag) => `<option value="${escapeHtml(tag)}"></option>`)
        .join("");
    }
    if (!elements.wordsTagFilter) return;
    if (!tags.includes(state.wordsTag)) state.wordsTag = "";
    elements.wordsTagFilter.innerHTML = ['<option value="">全部标签</option>']
      .concat(tags.map((tag) => `<option value="${escapeHtml(tag)}">${escapeHtml(tag)}</option>`))
      .join("");
    elements.wordsTagFilter.value = state.wordsTag;
  }

  // 筛选是词汇页的公共口径：屏幕上看到什么，导出就导出什么。
  function visibleWords() {
    const query = state.wordsQuery.trim().toLowerCase();
    return state.words.filter((word) => {
      if (state.wordsStatus !== "all" && word.status !== state.wordsStatus) return false;
      if (state.wordsStarred && !word.starred) return false;
      if (state.wordsTag && !wordTags(word).includes(state.wordsTag)) return false;
      if (query) {
        const hay = [
          word.term,
          word.meaning || "",
          wordTags(word).join(" "),
          word.category || "",
          word.source || ""
        ].join(" ").toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  function wordsGroupHint(words, name = "") {
    if (!words.length) return name ? "空分类，行里的下拉能把词挪进来" : "";
    if (!name) return "还没归到盒子里 · 行里的下拉能归类";
    const sources = new Set(words.map((word) => wordsSourceLabel(word.source)));
    if (sources.size === 1) return [...sources][0];
    if (sources.size > 1) return `${sources.size} 个来源`;
    return "";
  }

  // 分类分组：用户建的每个盒子都出现（空盒子也出现，否则建完看不见）；
  // 「未分类」只在有词时垫底，没有词就不占位。
  function wordsGroupBlocks(visible) {
    // 按时间：一天一组，从今天往回排。手机上没有「已掌握」独立页的入口，这条路是主路径
    // ——筛到「已掌握」再按时间，就是按哪天背会的看。
    if (state.wordsGroupBy === "time") {
      const days = new Map();
      const ordered = visible.slice().sort((left, right) => archiveStamp(right) - archiveStamp(left));
      for (const word of ordered) {
        const key = archiveDayKey(word);
        if (!days.has(key)) days.set(key, []);
        days.get(key).push(word);
      }
      return [...days.entries()].map(([key, words]) => ({
        key,
        groupType: "time",
        title: archiveDayLabel(key),
        hint: archiveDayDateText(key),
        words
      }));
    }

    if (state.wordsGroupBy === "source") {
      const groups = new Map();
      for (const word of visible) {
        const group = wordsSourceGroup(word);
        if (!groups.has(group.key)) groups.set(group.key, { ...group, words: [] });
        groups.get(group.key).words.push(word);
      }
      return [...groups.values()]
        .sort((left, right) => WORDS_GROUP_ORDER.indexOf(left.key) - WORDS_GROUP_ORDER.indexOf(right.key))
        .map((group) => ({ ...group, groupType: "source" }));
    }

    const buckets = new Map();
    // 「只看重点」是横切筛选：这时空分类不占位，屏幕只留真有重点词的盒子。
    if (!state.wordsStarred) {
      for (const name of state.wordCategories) buckets.set(name, []);
    }
    for (const word of visible) {
      const name = wordCategoryLabel(word);
      const bucketKey = name === WORDS_UNCATEGORIZED_KEY ? "" : name;
      if (!buckets.has(bucketKey)) buckets.set(bucketKey, []);
      buckets.get(bucketKey).push(word);
    }
    return [...buckets.entries()].map(([name, words]) => ({
      key: name || WORDS_UNCATEGORIZED_KEY,
      groupType: "category",
      title: name || WORDS_UNCATEGORIZED_KEY,
      hint: wordsGroupHint(words, name),
      words
    }));
  }

  // 分类下拉的选项只写一份：词汇页每行、导入时的「这批词」、手动添加、词书加入都用它。
  // 「未分类」是空值；末尾保留「＋ 新建分类…」，由各处的 change 处理去开对话框。
  function categoryOptionHtml(current) {
    const value = cleanCategoryName(current);
    const known = state.wordCategories.includes(value);
    const options = [`<option value="">未分类</option>`];
    for (const name of state.wordCategories) {
      options.push(`<option value="${escapeHtml(name)}"${name === value ? " selected" : ""}>${escapeHtml(name)}</option>`);
    }
    // 云端或旧备份带进来的分类名，列表里可能还没来得及补，先挂在选项里。
    if (value && !known) {
      options.push(`<option value="${escapeHtml(value)}" selected>${escapeHtml(value)}</option>`);
    }
    options.push('<option value="__new__">＋ 新建分类…</option>');
    return options.join("");
  }

  function wordsCategoryOptions(word) {
    return categoryOptionHtml(word && word.category);
  }

  // 导入面板里的分类下拉：新建分类后要能把新名字填回去，所以统一在这里重建。
  // force = true 时无视当前值，直接落到 fallback（刚建好的分类）。
  function refreshCategorySelect(select, fallback = "", force = false) {
    if (!select) return;
    let value = force ? fallback
      : (select.value === "__new__" ? fallback : (select.value || fallback));
    if (value && !state.wordCategories.includes(value)) value = fallback;
    select.innerHTML = categoryOptionHtml(value);
    select.value = value;
  }

  function refreshImportCategorySelects() {
    refreshCategorySelect(elements.candidateCategory, state.candidateCategory);
    refreshCategorySelect(elements.manualCategory, "");
    refreshCategorySelect(elements.bookCategory, "");
  }

  function renderWordTagChips(word) {
    const chips = wordTags(word).map((tag) => `
      <span class="words-tag">${escapeHtml(tag)}<button class="words-tag-remove" type="button"
        data-tag-remove="${escapeHtml(word.id)}" data-tag-value="${escapeHtml(tag)}"
        aria-label="移除标签 ${escapeHtml(tag)}">×</button></span>`).join("");
    return `${chips}
      <input class="words-tag-input" type="text" data-word-tag="${escapeHtml(word.id)}"
        maxlength="24" placeholder="＋ 标签" list="wordsTagOptions"
        aria-label="给 ${escapeHtml(word.term)} 加标签" autocomplete="off">`;
  }

  function renderWordsView() {
    if (!elements.wordsGroups) return;
    renderWordsTagOptions();
    updateStarFilterCounts();
    const visible = visibleWords();
    elements.wordsBigCount.textContent = visible.length.toLocaleString("zh-CN");
    syncWordsGroupByControl();

    // 词一多，两处一起收：每组先铺 50 行而不是 100，盒子也只渲染前 12 个。
    // 一万词按时间分组是「上百个盒子 × 每组上百行」，不收的话这张页面根本滚不动。
    const crowded = visible.length > 2000;
    const rowBase = crowded ? 50 : 100;
    const allBlocks = wordsGroupBlocks(visible);
    const groupLimit = Math.max(WORDS_GROUP_PAGE, Number(state.wordsGroupLimit) || WORDS_GROUP_PAGE);
    const blocks = allBlocks.slice(0, groupLimit);
    const groupsRest = allBlocks.length - blocks.length;

    elements.wordsGroups.innerHTML = blocks.map((group) => {
      const limitKey = wordsGroupKey(group.groupType, group.key);
      const limit = Math.max(50, Number(state.wordsLimits[limitKey]) || rowBase);
      const ordered = group.words
        .slice()
        .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt));
      const shown = ordered.slice(0, limit);
      const rest = ordered.length - shown.length;
      const step = Math.min(rowBase, rest || rowBase);
      const rows = shown.map(renderWordsRow).join("");
      const more = rest > 0
        ? `<button class="words-more" type="button" data-words-more="${escapeHtml(limitKey)}" data-words-more-step="${step}">再显示 ${step} 个${rest > step ? `（还有 ${rest} 个）` : ""}</button>`
        : "";
      // 未分类是兜底盒子，不给改名和删除；用户建的分类都能改、能删。
      const editable = group.groupType === "category" && group.key && group.key !== WORDS_UNCATEGORIZED_KEY;
      const manage = editable
        ? `<button class="words-group-link" type="button" data-category-edit="${escapeHtml(group.key)}">改名</button>
           <button class="words-group-link is-danger" type="button" data-category-delete="${escapeHtml(group.key)}">删除</button>`
        : "";
      // 时间组是一次性视图，不是可以导出的盒子，所以不给「导出这组」。
      const exportButton = group.words.length && group.groupType !== "time"
        ? `<button class="words-group-export" type="button" data-words-export="${escapeHtml(group.key)}"
             data-words-export-type="${group.groupType}">导出这组</button>`
        : "";
      return `
        <section class="words-group">
          <div class="words-group-head">
            <h2>${escapeHtml(group.title)}<span class="words-group-count">${group.words.length}</span></h2>
            <p>${escapeHtml(group.hint || "")}</p>
            <div class="words-group-actions">${manage}${exportButton}</div>
          </div>
          <div class="words-rows">${rows}</div>
          ${more}
        </section>
      `;
    }).join("") + (groupsRest > 0
      ? `<button class="words-more words-groups-more" type="button" data-words-groups-more="${Math.min(WORDS_GROUP_PAGE, groupsRest)}">再看 ${Math.min(WORDS_GROUP_PAGE, groupsRest)} 组（还有 ${groupsRest} 组）</button>`
      : "");
    elements.wordsEmpty.hidden = allBlocks.length > 0;
  }

  function renderWordsRow(word) {
    const status = WORDS_STATUS_LABELS[word.status] || "生词";
    const starred = Boolean(word.starred);
    return `
      <article class="words-row ${starred ? "is-starred" : ""}" data-word-id="${escapeHtml(word.id)}">
        <div class="words-row-main">
          <strong class="words-term">${escapeHtml(word.term)}</strong>
          <span class="words-meaning">${escapeHtml(word.meaning || "释义未填写")}</span>
        </div>
        <div class="words-row-meta">
          <button class="words-star-button ${starred ? "is-on" : ""}" type="button" data-word-star="${escapeHtml(word.id)}"
            aria-pressed="${starred ? "true" : "false"}"
            aria-label="${starred ? "取消" : "标为"}重点：${escapeHtml(word.term)}"
            title="${starred ? "取消重点" : "标为重点"}">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m12 3.4 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.6l5.9-.9Z"></path>
            </svg>
          </button>
          <span class="words-status is-${escapeHtml(word.status)}">${status}</span>
          <span class="words-source" title="${escapeHtml(word.source || "")}">${escapeHtml(wordsSourceLabel(word.source))}</span>
        </div>
        <div class="words-row-taxonomy">
          <select class="words-category-select" data-word-category="${escapeHtml(word.id)}"
            aria-label="给 ${escapeHtml(word.term)} 选分类">${wordsCategoryOptions(word)}</select>
          <div class="words-tags" data-word-tags="${escapeHtml(word.id)}">${renderWordTagChips(word)}</div>
        </div>
      </article>
    `;
  }

  function refreshWordRowTags(word) {
    const holder = elements.wordsGroups?.querySelector(`[data-word-tags="${word.id}"]`);
    if (!holder) return;
    holder.innerHTML = renderWordTagChips(word);
    holder.querySelector("[data-word-tag]")?.focus();
  }

  // 加一条标签：去重、掐到 8 条，改完只重画这一行的标签区，输入框不丢焦点。
  function addWordTag(id, raw) {
    const word = getWordById(id);
    if (!word) return false;
    const tag = String(raw || "").trim().replace(/\s+/g, " ").slice(0, 24);
    if (!tag) return false;
    const current = wordTags(word);
    if (current.some((item) => item.toLowerCase() === tag.toLowerCase())) {
      showToast(`这个词已经挂着「${tag}」了`);
      return false;
    }
    if (current.length >= MAX_WORD_TAGS) {
      showToast(`一个词最多 ${MAX_WORD_TAGS} 个标签`);
      return false;
    }
    word.tags = cleanWordTags([...current, tag]);
    word.tag = word.tags[0] || "";
    saveWords();
    renderWordsTagOptions();
    refreshWordRowTags(word);
    return true;
  }

  function removeWordTag(id, raw) {
    const word = getWordById(id);
    if (!word) return;
    const tag = String(raw || "").trim();
    const next = wordTags(word).filter((item) => item !== tag);
    if (next.length === wordTags(word).length) return;
    word.tags = next;
    word.tag = next[0] || "";
    saveWords();
    renderWordsTagOptions();
    // 正在按这条标签筛，删完它就该整页重排。
    if (state.wordsTag === tag) renderWordsView();
    else refreshWordRowTags(word);
  }

  // ── 分类管理：新建 / 改名 / 删除（可撤销）──────────────────────
  let pendingCategory = null;

  function syncWordsGroupByControl() {
    const control = elements.wordsGroupByControl;
    if (!control) return;
    control.querySelectorAll("[data-words-groupby]").forEach((button) => {
      const active = button.dataset.wordsGroupby === state.wordsGroupBy;
      button.classList.toggle("is-selected", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function openCategoryDialog(mode = "create", name = "", assignWordId = "", onCreated = null) {
    if (!elements.categoryDialog) return;
    pendingCategory = { mode, name: cleanCategoryName(name), assignWordId, onCreated };
    elements.categoryDialogTitle.textContent = mode === "rename" ? "给分类改名" : "新建分类";
    elements.categoryDialogLead.textContent = mode === "rename"
      ? `「${pendingCategory.name}」里的词会跟着一起改名，一个都不会落下。`
      : "分类是你自己的盒子：一个词归一处，名字随时能改，也能删。";
    elements.categoryDialogName.value = mode === "rename" ? pendingCategory.name : "";
    elements.categoryDialogError.textContent = "";
    elements.categoryDialogDelete.hidden = mode !== "rename";
    elements.categoryDialog.showModal();
    elements.categoryDialogName.focus();
    elements.categoryDialogName.select();
  }

  function closeCategoryDialog() {
    pendingCategory = null;
    elements.categoryDialog?.close();
  }

  function submitCategoryDialog() {
    if (!pendingCategory) return;
    const raw = elements.categoryDialogName.value;
    const result = pendingCategory.mode === "rename"
      ? renameCategory(pendingCategory.name, raw)
      : createCategory(raw);
    if (!result.ok) {
      elements.categoryDialogError.textContent = result.error;
      elements.categoryDialogName.focus();
      return;
    }
    const { mode, assignWordId, onCreated } = pendingCategory;
    const name = result.name;
    closeCategoryDialog();
    if (mode === "create") {
      // 从行里的下拉点「新建分类」进来的，建完直接把这个词放进去；
      // 从导入面板进来的是回调，把新名字填回那边的下拉。
      if (onCreated) onCreated(name);
      else if (assignWordId) setWordCategory(assignWordId, name);
      else renderWordsView();
      refreshImportCategorySelects();
      renderStudy();
      showToast(`已新建分类「${name}」`);
      return;
    }
    renderWordsView();
    refreshImportCategorySelects();
    renderStudy();
    showToast(result.changed ? `已改名为「${name}」` : "分类名没有变化");
  }

  // 删除是「把词放回未分类」，不是删词；顺手给一次撤销，免得点错就没回头路。
  function deleteCategory(name) {
    const target = cleanCategoryName(name);
    if (!target) return;
    const at = state.wordCategories.indexOf(target);
    const affected = state.words
      .filter((word) => cleanCategoryName(word.category) === target)
      .map((word) => word.id);
    removeCategory(target);
    renderWordsView();
    refreshImportCategorySelects();
    renderStudy();
    showToast(
      affected.length ? `已删除「${target}」，${affected.length} 个词回到未分类` : `已删除空分类「${target}」`,
      "撤销",
      () => {
        if (categoryExists(target)) return;
        state.wordCategories.splice(Math.min(Math.max(0, at), state.wordCategories.length), 0, target);
        saveWordCategories();
        for (const id of affected) {
          const word = getWordById(id);
          if (word) word.category = target;
        }
        if (affected.length) saveWords();
        renderWordsView();
        showToast(`已恢复「${target}」`);
      },
      9000
    );
  }


  // ── 导出卡组（T12）──────────────────────────────────────────────
  // Anki 和 Quizlet 都吃「一行一张卡、tab 分两列」的纯文本：两列正好是正面和背面。
  // Anki 那一路写成 HTML，导入时勾上「允许字段内 HTML」就能保住加粗、换行和来源小字；
  // Quizlet 只认纯文本，另走一套。不生成 .apkg：那要打包 SQLite，前端做不划算，
  // 而 Anki 的文本导入只多两步、误差为零。
  const DECK_MAX_NAME = 60;

  // 已移除的词不该被顺手塞进卡组；只有用户明确筛「已移除」时才导。
  // 从分组进来的那一路再和分组相交：点哪一组，就只导哪一组里当前筛出来的词。
  function deckBaseWords() {
    const base = visibleWords();
    if (!state.deckScope) return base;
    if (state.deckScopeType === "source") {
      return base.filter((word) => wordsSourceGroup(word).key === state.deckScope);
    }
    return base.filter((word) => wordCategoryLabel(word) === state.deckScope);
  }

  function deckScopeWords() {
    return deckBaseWords().filter((word) => word.status !== "deleted" || state.wordsStatus === "deleted");
  }

  function deckScopeLabel() {
    if (!state.deckScope) return "";
    if (state.deckScopeType === "source") return WORDS_GROUPS[state.deckScope]?.title || "";
    return state.deckScope;
  }

  function deckTitle(words) {
    // 只看重点时，牌组名先认「重点」——这批词的政治身份比它们来自哪篇文章更重要。
    if (state.wordsStarred) {
      return `遮词 · 重点${state.wordsTag ? ` · ${state.wordsTag}` : ""} ${new Date().toISOString().slice(0, 10)}`;
    }
    const scopes = new Set(words.map((word) => String(word.source || "").trim()));
    if (scopes.size === 1) {
      const only = [...scopes][0];
      if (only && only !== "未注明来源") return wordsSourceLabel(only);
    }
    if (state.wordsTag) return `遮词 · ${state.wordsTag}`;
    const scopeLabel = deckScopeLabel();
    if (scopeLabel) return `遮词 · ${scopeLabel}`;
    const label = WORDS_STATUS_LABELS[state.wordsStatus] || "";
    return `遮词 · ${label || "全部词汇"} ${new Date().toISOString().slice(0, 10)}`;
  }

  // 卡片里最值钱的是原句：词在句中标粗，背的时候有语境可挂。
  // context 和 example 常常是同一句，重复两遍只会把释义挤下去，所以只留一次。
  function deckHighlight(text, term) {
    const raw = String(text || "");
    const needle = String(term || "");
    const at = needle ? raw.toLowerCase().indexOf(needle.toLowerCase()) : -1;
    if (at < 0) return escapeHtml(raw);
    return `${escapeHtml(raw.slice(0, at))}<b>${escapeHtml(raw.slice(at, at + needle.length))}</b>${escapeHtml(raw.slice(at + needle.length))}`;
  }

  function deckExtraExample(word) {
    const context = String(word.context || "").trim();
    const example = String(word.example || "").trim();
    if (!example) return "";
    if (context && (context === example || context.includes(example) || example.includes(context))) return "";
    const zh = String(word.exampleZh || "").trim();
    return `${deckHighlight(example, word.term)}${zh ? `<br>${escapeHtml(zh)}` : ""}`;
  }

  function deckAnkiCard(word) {
    const front = [`<b>${escapeHtml(String(word.term || "").trim())}</b>`];
    const phonetic = String(word.phonetic || "").trim();
    if (phonetic) front.push(escapeHtml(phonetic));

    const back = [];
    const meaning = String(word.meaning || "").trim();
    back.push(meaning ? escapeHtml(meaning) : "（释义未填写）");
    const sentence = String(word.context || "").trim() || String(word.example || "").trim();
    if (sentence) back.push(`<br><br>${deckHighlight(sentence, word.term)}`);
    const extra = deckExtraExample(word);
    if (extra) back.push(`<br><br>${extra}`);
    const meta = [String(word.source || "").trim(), ...wordTags(word), wordCategoryLabel(word) === "未分类" ? "" : wordCategoryLabel(word)]
      .filter(Boolean);
    if (meta.length) back.push(`<br><br><span style="font-size:12px;color:#8a8071">${meta.map(escapeHtml).join(" · ")}</span>`);
    return [front.join("<br>"), back.join("")];
  }

  function deckPlainText(value) {
    return String(value || "")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function deckQuizletCard(word) {
    const parts = [];
    const meaning = String(word.meaning || "").trim();
    if (meaning) parts.push(meaning);
    const sentence = String(word.context || "").trim() || String(word.example || "").trim();
    if (sentence) parts.push(sentence);
    const zh = String(word.exampleZh || "").trim();
    if (zh) parts.push(zh);
    const definition = deckPlainText(parts.join("；")) || "（释义未填写）";
    return [String(word.term || "").replace(/\t/g, " ").trim(), definition];
  }

  // 字段里不许有 tab 和换行：一个换行就等于把一张卡劈成两行。
  function deckAnkiCell(html) {
    return String(html).replace(/\r?\n/g, "<br>").replace(/\t/g, " ");
  }

  function deckFileName(name) {
    const safe = String(name || "遮词卡组")
      .replace(/[\\/:*?"<>|\r\n\t]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, DECK_MAX_NAME) || "遮词卡组";
    return `${safe}.txt`;
  }

  function downloadText(filename, text, mime = "text/plain;charset=utf-8") {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  const DECK_STEPS = {
    anki: "Anki 里「文件 → 导入」选这个 .txt，字段分隔符选 Tab，勾上「允许字段内 HTML」，两列正好是正面和背面。",
    quizlet: "Quizlet 里「创建 → 导入」选这个 .txt，每行是「词 + Tab + 释义」，两列会自动对应。"
  };

  function renderDeckDialog(words = deckScopeWords()) {
    // 提示要和导出口径一致：只数这一范围内被排除的已移除词。
    const skipped = state.wordsStatus === "deleted"
      ? 0
      : deckBaseWords().filter((word) => word.status === "deleted").length;
    const group = state.deckScopeType === "source" ? WORDS_GROUPS[state.deckScope] : null;
    const category = state.deckScopeType === "category" ? state.deckScope : "";
    if (elements.deckLead) {
      const scopeName = group ? group.title : category;
      const starNote = state.wordsStarred ? "只看重点、" : "";
      elements.deckLead.textContent = scopeName
        ? `只导「${scopeName}」里${starNote}当前筛出的词：每行一张卡，两列分别是正面和背面。`
        : `按${starNote}当前筛选导出：每行一张卡，两列分别是正面和背面。`;
    }
    elements.deckCount.textContent = words.length.toLocaleString("zh-CN");
    elements.deckName.value = state.deckName;
    elements.deckHidden.hidden = skipped === 0;
    elements.deckHidden.textContent = `已移除的 ${skipped} 个词不会导出。`;
    elements.deckSteps.textContent = DECK_STEPS[state.deckFormat] || DECK_STEPS.anki;
    elements.deckFormatControl.querySelectorAll("button").forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.deckFormat === state.deckFormat);
    });

    const byScope = new Map();
    for (const word of words) {
      const label = wordsSourceLabel(word.source);
      byScope.set(label, (byScope.get(label) || 0) + 1);
    }
    const top = [...byScope.entries()].sort((left, right) => right[1] - left[1]).slice(0, 3);
    elements.deckScopes.innerHTML = top
      .map(([label, count]) => `<span title="${escapeHtml(label)}">${escapeHtml(label)}<strong>${count}</strong></span>`)
      .join("");
  }

  function openDeckDialog(scopeType = "", scopeKey = "") {
    // 空 scope = 沿用整个筛选；否则范围收到某一组（分类名或来源分组 key）。
    state.deckScopeType = scopeType === "source" ? "source" : "category";
    state.deckScope = scopeKey || "";
    const words = deckScopeWords();
    if (!words.length) {
      showToast(state.deckScope ? "这一组在当前筛选下没有可导出的词" : "当前筛选下没有可导出的词");
      state.deckScope = "";
      return;
    }
    state.deckName = deckTitle(words);
    renderDeckDialog(words);
    elements.deckDialog.showModal();
    elements.deckName.focus();
    elements.deckName.select();
  }

  function exportDeck() {
    const words = deckScopeWords();
    if (!words.length) {
      showToast("当前筛选下没有可导出的词");
      return;
    }
    const anki = state.deckFormat === "anki";
    const name = String(elements.deckName.value || "").trim() || deckTitle(words);
    const lines = words.map((word) => {
      const [front, back] = anki ? deckAnkiCard(word) : deckQuizletCard(word);
      return anki ? `${deckAnkiCell(front)}\t${deckAnkiCell(back)}` : `${front}\t${back}`;
    });
    downloadText(deckFileName(name), `${lines.join("\n")}\n`);
    elements.deckDialog.close();
    showToast(anki
      ? `已导出 ${words.length} 张卡，导入 Anki 时选 Tab 分隔`
      : `已导出 ${words.length} 张卡，导入 Quizlet 时选 Tab 分隔`);
  }

  function canAnimateView() {
    return typeof document.startViewTransition === "function"
      && document.readyState !== "loading"
      && state.settings.motion !== false
      && state.settings.pageTransition !== "none"
      && !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function setView(viewName, options) {
    // instant：不要过场动画，直接切。过场用 startViewTransition 实现，它的回调要等
    // 一次真实渲染才执行——标签页在后台（比如视频那边点「挑一下」把词送来时人还在
    // 另一个标签页）帧被挂起，回调就一直不跑，页面上看就是「点了没反应」。
    const instant = Boolean(options && options.instant);
    const apply = () => {
      state.currentView = viewName;
      // 离开生词卡就把倒数停掉：留到下次进来时由 renderStudy 重新开始。
      clearRevealTimer();
      elements.views.forEach((view) => {
        const active = view.dataset.view === viewName;
        view.hidden = !active;
        view.classList.toggle("is-active", active);
      });
      elements.viewButtons.forEach((button) => {
        button.classList.toggle("is-active", button.dataset.viewTarget === viewName);
      });

      if (viewName === "study") renderStudy();
      if (viewName === "archive") {
        renderArchive();
        renderAutoBackups().catch(() => {});
        renderWordStoreCard();
      }
      if (viewName === "words") renderWordsView();
      if (viewName === "books") {
        renderBookShelf();
        if (getActiveBook() && !elements.bookPanel.hidden) renderBookList();
      }
      window.scrollTo({ top: 0, behavior: "auto" });
    };

    if (viewName === state.currentView) {
      apply();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (instant || !canAnimateView() || state.viewTransitionBusy) {
      apply();
      return;
    }

    // 换页时让浏览器把新旧两种状态各自拍一张快照，再由 CSS 做上浮淡入。
    const root = document.documentElement;
    state.viewTransitionBusy = true;
    root.classList.add("is-view-switch");
    const transition = document.startViewTransition(apply);
    const cleanup = () => {
      state.viewTransitionBusy = false;
      root.classList.remove("is-view-switch");
    };
    transition.finished.then(cleanup, cleanup);
  }

  function markKnown(word) {
    word.status = "known";
    word.statusChangedAt = new Date().toISOString();
    saveWords();
    renderAll();
    showToast(`“${word.term}”已移入已掌握`, "撤销", () => {
      word.status = "active";
      word.statusChangedAt = new Date().toISOString();
      saveWords();
      renderAll();
    });
  }

  function removeWord(word) {
    word.status = "deleted";
    word.statusChangedAt = new Date().toISOString();
    saveWords();
    renderAll();
    showToast(`“${word.term}”已移除`, "撤销", () => {
      word.status = "active";
      word.statusChangedAt = new Date().toISOString();
      saveWords();
      renderAll();
    });
  }

  function restoreWord(word) {
    word.status = "active";
    if(word.review) word.review={...word.review,due:0};
    word.statusChangedAt = new Date().toISOString();
    saveWords();
    renderAll();
    showToast(`“${word.term}”已放回生词卡`);
  }

  function softDeleteArchiveWord(word) {
    word.status = "deleted";
    word.statusChangedAt = new Date().toISOString();
    saveWords();
    renderAll();
    showToast(`“${word.term}”已移到“已移除”`, "撤销", () => {
      word.status = "known";
      word.statusChangedAt = new Date().toISOString();
      saveWords();
      renderAll();
    });
  }

  function permanentlyDeleteWord(word) {
    if (!window.confirm(`彻底删除“${word.term}”？删除后仍可通过撤销找回。`)) return;
    const index = state.words.findIndex((item) => item.id === word.id);
    if (index < 0) return;
    const removed = state.words.splice(index, 1)[0];
    saveWords();
    renderAll();
    showToast(`“${word.term}”已彻底删除`, "撤销", () => {
      state.words.splice(Math.min(index, state.words.length), 0, removed);
      saveWords();
      renderAll();
    }, 6000);
  }

  // 0 = 关；1～60 秒之间的整数。写坏的存档（负数、"abc"）一律当 0。
  function clampRevealSeconds(value) {
    const seconds = Math.round(Number(value));
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    return Math.min(REVEAL_MAX_SECONDS, seconds);
  }

  function revealDelaySeconds() {
    return clampRevealSeconds(state.settings.revealDelay);
  }

  // 揭开之后停几秒才翻页；0 = 不自动翻。上限和揭开延时共用一份。
  function revealNextSeconds() {
    return clampRevealSeconds(state.settings.revealNextDelay);
  }

  function clearRevealTimer() {
    if (state.revealTimer) {
      window.clearTimeout(state.revealTimer);
      state.revealTimer = null;
    }
    if (state.revealTicker) {
      window.clearInterval(state.revealTicker);
      state.revealTicker = null;
    }
    if (state.revealNextTimer) {
      window.clearTimeout(state.revealNextTimer);
      state.revealNextTimer = null;
    }
    if (state.revealNextTicker) {
      window.clearInterval(state.revealNextTicker);
      state.revealNextTicker = null;
    }
    if (elements.revealNextHint) {
      elements.revealNextHint.classList.remove("is-on");
      // 只摘 class 不够：倒数文字会留在那，下次揭开前还能瞥见「1 秒后下一张」。
      elements.revealNextHint.textContent = "";
    }
    if (elements.studyPager) elements.studyPager.classList.remove("is-counting-next");
  }

  function currentStudyCard() {
    return elements.wordGrid.querySelector(".word-card");
  }

  function resetMaskHint(node) {
    const hint = node.querySelector("[data-mask-hint]");
    if (hint) hint.textContent = `点按显示${node.dataset.maskGroup === "en" ? "英文" : "中文"}`;
  }

  function dropCountingState(scope) {
    const root = scope || elements.wordGrid;
    root.querySelectorAll(".maskable.is-counting").forEach((node) => {
      node.classList.remove("is-counting");
      node.style.removeProperty("--reveal-duration");
      resetMaskHint(node);
    });
  }

  // 遮住的部分等 N 秒自己露出来。只在单张卡视图里跑：
  // 列表视图一次铺十几张，各自倒数只会让人眼花，那里不启动计时。
  function scheduleReveal(card) {
    clearRevealTimer();
    const seconds = revealDelaySeconds();
    if (!card || !seconds || !card.isConnected) return;

    const masked = Array.from(card.querySelectorAll("[data-mask-group].is-hidden"));
    if (!masked.length) return;

    masked.forEach((node) => {
      node.classList.add("is-counting");
      node.style.setProperty("--reveal-duration", `${seconds}s`);
      const hint = node.querySelector("[data-mask-hint]");
      if (hint) hint.textContent = `${seconds} 秒后显示`;
    });

    const startedAt = Date.now();
    state.revealTicker = window.setInterval(() => {
      const left = Math.ceil((seconds * 1000 - (Date.now() - startedAt)) / 1000);
      masked.forEach((node) => {
        const hint = node.querySelector("[data-mask-hint]");
        if (hint && node.isConnected) hint.textContent = left > 0 ? `${left} 秒后显示` : "正在显示…";
      });
    }, 400);

    state.revealTimer = window.setTimeout(() => {
      clearRevealTimer();
      if (!card.isConnected) return;
      dropCountingState(card);
      masked.forEach((node) => setMaskGroup(node.dataset.maskGroup, false, card));
      scheduleNextAdvance(card);
    }, seconds * 1000);
  }

  // 揭开后停 N 秒再翻下一张。倒数挂在翻页条右侧，手机上那段平时是藏起来的，样式里专门放行。
  function scheduleNextAdvance(card) {
    const seconds = revealNextSeconds();
    if (!seconds || !card || !card.isConnected) return;

    const hint = elements.revealNextHint;
    const startedAt = Date.now();
    const paint = () => {
      if (!hint || !card.isConnected) return;
      const left = Math.max(1, Math.ceil((seconds * 1000 - (Date.now() - startedAt)) / 1000));
      hint.textContent = `${left} 秒后下一张`;
      hint.classList.add("is-on");
      // 同一行放不下两段说明，倒数期间暂时让「左右方向键」那句让位。
      if (elements.studyPager) elements.studyPager.classList.add("is-counting-next");
    };

    paint();
    state.revealNextTicker = window.setInterval(paint, 300);
    state.revealNextTimer = window.setTimeout(() => {
      const stillHere = card.isConnected;
      // 先拆干净再翻，否则 moveStudy 后面的 renderStudy 会踩到旧计时器。
      clearRevealTimer();
      if (!stillHere || state.currentView !== "study") return;
      moveStudy(1);
    }, seconds * 1000);
  }

  // 换卡、换遮挡方式、退出背诵都要重来一次；没有单卡视图就只清不掉。
  function restartReveal() {
    clearRevealTimer();
    dropCountingState();
    if (state.currentView !== "study") return;
    if (!state.settings.autoNext && !revealDelaySeconds()) return;
    scheduleReveal(currentStudyCard());
  }

  function setMaskGroup(group, hidden, scope) {
    // scope 传单张卡片时只影响它自己；不传则作用于整个列表（切换遮挡方式用）
    const root = scope || elements.wordGrid;
    root
      .querySelectorAll(`[data-mask-group="${group}"], [data-mask-partner="${group}"]`)
      .forEach(node=>node.classList.toggle("is-hidden",hidden && !node.querySelector(".missing-meaning")));

    const cards = scope ? [scope] : Array.from(elements.wordGrid.querySelectorAll(".word-card"));
    // 遮英文时，把原句和例句里出现的这个词一起涂掉，避免直接看到答案
    if (group === "en") {
      cards.forEach((card) => {
        const block = card.querySelector('[data-mask-group="en"]');
        card.classList.toggle("is-en-hidden", Boolean(block?.classList.contains("is-hidden")));
      });
    }
    cards.forEach(refreshAccessibility);
  }

  function applyMaskMode(mode) {
    state.settings.maskMode = mode;
    saveSettings();
    applyMaskModeToButtons();
    setMaskGroup("en", mode === "hide-en" || mode === "hide-both");
    setMaskGroup("zh", mode === "hide-zh" || mode === "hide-both");
    restartReveal();
    updateRevealControls();
  }

  // 工具栏的小开关、设置里的分段和自定义框共用这一份值，改完统一刷一遍。
  function setRevealDelay(seconds) {
    const next = clampRevealSeconds(seconds);
    state.settings.revealDelay = next;
    saveSettings();
    renderStudy();
    updateRevealControls();
  }

  function toggleReveal() {
    // 打开时给个能想完一个词的默认档；关掉只动延时，保留「揭开后下一张」的偏好。
    setRevealDelay(revealDelaySeconds() ? 0 : 5);
    showToast(revealDelaySeconds()
      ? `遮住的部分会在 ${revealDelaySeconds()} 秒后自动显示`
      : "已关闭自动揭开，改为点按显示");
  }

  // 揭开后翻页的时间：0 = 停住等手动翻，其余是秒数。
  function setRevealNext(seconds) {
    const next = clampRevealSeconds(seconds);
    state.settings.revealNextDelay = next;
    // 只设了翻页、却没开自动揭开，那一步永远不会发生；顺手把揭开延时打开。
    if (next && !revealDelaySeconds()) state.settings.revealDelay = 5;
    saveSettings();
    renderStudy();
    updateRevealControls();
  }

  function updateRevealControls() {
    const seconds = revealDelaySeconds();
    const custom = seconds !== 0 && seconds !== 2 && seconds !== 5;

    if (elements.revealDelayControl) {
      elements.revealDelayControl.querySelectorAll("[data-reveal-delay]").forEach((button) => {
        const key = button.dataset.revealDelay;
        const on = key === "custom" ? custom : Number(key) === seconds;
        button.classList.toggle("is-selected", on);
        button.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    if (elements.revealCustomRow) elements.revealCustomRow.hidden = !custom;
    if (elements.revealCustomInput && custom) {
      elements.revealCustomInput.value = String(seconds);
    }

    const nextSeconds = revealNextSeconds();
    const nextCustom = nextSeconds !== 0 && nextSeconds !== 2 && nextSeconds !== 5;
    if (elements.revealNextControl) {
      elements.revealNextControl.querySelectorAll("[data-reveal-next]").forEach((button) => {
        const key = button.dataset.revealNext;
        const on = key === "custom" ? nextCustom : Number(key) === nextSeconds;
        button.classList.toggle("is-selected", on);
        button.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    if (elements.revealNextCustomRow) elements.revealNextCustomRow.hidden = !nextCustom;
    if (elements.revealNextInput && nextCustom) {
      elements.revealNextInput.value = String(nextSeconds);
    }

    if (elements.revealToggle) {
      const on = seconds > 0;
      elements.revealToggle.classList.toggle("is-on", on);
      elements.revealToggle.setAttribute("aria-checked", on ? "true" : "false");
      elements.revealToggle.title = on
        ? `已开启：遮住的部分 ${seconds} 秒后自动显示，点一下关掉`
        : "遮住的部分等几秒自己显示";
    }
    if (elements.revealLabel) {
      elements.revealLabel.textContent = seconds > 0 ? `自动揭开 · ${seconds} 秒` : "自动揭开";
    }
  }

  function syncAutoNextUi() {
    const on = Boolean(state.settings.autoNext);
    elements.autoNextToggle.classList.toggle("is-on", on);
    elements.autoNextToggle.setAttribute("aria-checked", on ? "true" : "false");
  }

  function toggleAutoNext() {
    state.settings.autoNext = !state.settings.autoNext;
    saveSettings();
    syncAutoNextUi();
    if (state.settings.autoNext) state.studyIndex = 0;
    renderAll();
    showToast(
      state.settings.autoNext
        ? "已开启「自动下一个」：一次只看一张卡，标记已会后自动换下一个"
        : "已关闭「自动下一个」，回到完整列表"
    );
  }

  function applyMaskModeToButtons() {
    [elements.maskModeControl, elements.settingsMaskControl].forEach((control) => {
      control.querySelectorAll("[data-mask-mode]").forEach((button) => {
        const active = button.dataset.maskMode === state.settings.maskMode;
        button.classList.toggle("is-selected", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
    });
    one("maskCaption").textContent=elements.maskModeControl.querySelector(".is-selected")?.textContent || "筛选";
  }

  function speak(text) {
    if (!("speechSynthesis" in window)) {
      showToast("当前浏览器不支持朗读");
      return;
    }
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = 0.88;
    speechSynthesis.speak(utterance);
  }

  function loadDemoWords() {
    const now = Date.now();
    const demo = DEMO_WORDS.map((word, index) => normalizeWord({
      ...word,
      id: makeId(),
      status: "active",
      createdAt: new Date(now - index * 60000).toISOString()
    }));
    const more=demo.filter(w=>!state.words.some(item=>lib.key(item)===lib.key(w)));
    if(!more.length){showToast("这组示例已在词库中。");return;}
    state.words.push(...more);
    saveWords();
    renderAll();
  }

  // ---------- 词书 ----------

  function normalizeBookTerm(value) {
    return String(value || "").trim().toLowerCase();
  }

  function libraryTermSet() {
    return new Set(state.words.map((word) => normalizeBookTerm(word.term)));
  }

  function getActiveBook() {
    return WORD_BOOKS.find((book) => book.id === state.books.activeId) || null;
  }

  function getBookRows(book) {
    return state.books.cache.get(book.id) || [];
  }

  function countBookWordsInLibrary(book) {
    return state.words.filter((word) => word.source === book.title).length;
  }

  function parseBookText(text) {
    const rows = [];
    for (const line of String(text || "").split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parts = trimmed.split("\t");
      const term = (parts[0] || "").trim();
      const meaning = (parts[1] || "").trim();
      const phonetic = (parts[2] || "").trim();
      if (!term) continue;
      rows.push({ term, key: normalizeBookTerm(term), meaning, phonetic });
    }
    return rows;
  }

  // ---------- 词书排序 ----------

  function parseFrequencyText(text) {
    const map = new Map();
    for (const line of String(text || "").split("\n")) {
      if (!line || line.startsWith("#")) continue;
      const [rawTerm, rawCount] = line.split("\t");
      const term = normalizeBookTerm(rawTerm);
      const count = Number(rawCount);
      if (!term || !Number.isFinite(count) || count <= 0) continue;
      map.set(term, count);
    }
    return map;
  }

  // 词频表只在真正选到「真题词频」时才拉，约 60KB；SW 会缓存，之后离线也能用。
  function ensureBookFrequency() {
    const status = state.books.freqStatus;
    if (status === "loading" || status === "ready") return;
    state.books.freqStatus = "loading";
    fetch(BOOK_FREQ_FILE)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
      })
      .then((text) => {
        const map = parseFrequencyText(text);
        if (!map.size) throw new Error("词频表为空");
        state.books.frequency = map;
        state.books.freqStatus = "ready";
      })
      .catch(() => {
        state.books.freqStatus = "error";
      })
      .then(() => {
        if (state.books.activeId) renderBookList();
      });
  }

  // 乱序要能跨「加载更多」保持同一套顺序，所以用种子 + 词条算稳定哈希，而不是每次随机。
  function hashTerm(value) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function sortBookRows(rows) {
    const mode = state.books.sort;
    if (mode === "freq") {
      const frequency = state.books.frequency;
      return rows.slice().sort((a, b) => {
        const diff = (frequency.get(b.key) || 0) - (frequency.get(a.key) || 0);
        return diff || a.key.localeCompare(b.key, "en");
      });
    }
    if (mode === "random") {
      const seed = state.books.seed;
      return rows.slice().sort((a, b) => {
        const diff = hashTerm(`${seed}|${a.key}`) - hashTerm(`${seed}|${b.key}`);
        return diff || a.key.localeCompare(b.key, "en");
      });
    }
    return rows.slice().sort((a, b) => a.key.localeCompare(b.key, "en"));
  }

  function syncBookSortButtons() {
    elements.bookSortControl.querySelectorAll("[data-book-sort]").forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.bookSort === state.books.sort);
    });
  }

  function updateBookSortNote(view) {
    const note = elements.bookSortNote;
    if (!view) {
      note.hidden = true;
      return;
    }
    let text = "";
    if (state.books.sort === "freq") {
      if (state.books.freqStatus === "loading") {
        text = "正在加载真题词频…";
      } else if (state.books.freqStatus === "error") {
        text = "词频表没能加载，暂时按字母顺序显示。";
      } else {
        const covered = view.rows.filter((row) => state.books.frequency.get(row.key) > 0).length;
        const percent = Math.round((covered / Math.max(view.rows.length, 1)) * 100);
        text = percent < 30
          ? `按约 200 套四六级 / 考研真题里的出现次数从多到少排序，本词书只有 ${percent}% 的词有记录，参考价值有限。`
          : `按约 200 套四六级 / 考研真题里的出现次数从多到少排序，本词书 ${percent}% 的词有记录。`;
      }
    } else if (state.books.sort === "random") {
      text = "随机排列，再点一次「乱序」重新洗。";
    }
    note.textContent = text;
    note.hidden = !text;
  }

  function setBookSort(mode) {
    if (!["alpha", "freq", "random"].includes(mode)) return;
    // 点「乱序」本身就换一批；点其他排序不改种子，切回来还是同一套顺序。
    if (mode === "random") state.books.seed = Math.floor(Math.random() * 1e9);
    state.books.sort = mode;
    localStorage.setItem(BOOK_SORT_KEY, mode);
    state.books.pageSize = BOOK_PAGE_SIZE;
    syncBookSortButtons();
    if (mode === "freq") ensureBookFrequency();
    renderBookList();
  }

  function renderBookShelf() {
    const total = WORD_BOOKS.reduce((sum, book) => sum + countBookWordsInLibrary(book), 0);
    elements.bookTotalCount.textContent = total;
    elements.booksHeading.hidden = Boolean(state.books.activeId);
    elements.bookShelf.hidden = Boolean(state.books.activeId);
    elements.bookShelf.innerHTML = WORD_BOOKS.map((book) => {
      const added = countBookWordsInLibrary(book);
      const percent = book.count ? Math.min(100, Math.round((added / book.count) * 1000) / 10) : 0;
      return `
        <article class="book-card" data-tone="${book.tone}">
          <div class="book-card-top">
            <span class="book-badge">${escapeHtml(book.badge)}</span>
            <span class="book-card-count">${book.count.toLocaleString("zh-CN")} 词</span>
          </div>
          <h2>${escapeHtml(book.title)}</h2>
          <p>${escapeHtml(book.desc)}</p>
          <div class="book-progress" aria-hidden="true"><span style="width:${percent}%"></span></div>
          <div class="book-card-foot">
            <span>${added ? `已加入 ${added} 词 · ${percent}%` : "还没有从这里加词"}</span>
            <button class="text-button" type="button" data-book-open="${book.id}">打开词书</button>
          </div>
        </article>
      `;
    }).join("");
  }

  async function openBook(bookId) {
    const book = WORD_BOOKS.find((item) => item.id === bookId);
    if (!book) return;
    state.books.activeId = book.id;
    state.books.query = "";
    state.books.filter = "all";
    state.books.pageSize = BOOK_PAGE_SIZE;
    state.books.selected.clear();
    state.books.errors.delete(book.id);
    elements.bookSearchInput.value = "";
    elements.bookPanelEyebrow.textContent = book.badge;
    elements.bookPanelTitle.textContent = book.title;
    elements.booksHeading.hidden = true;
    elements.bookShelf.hidden = true;
    elements.bookPanel.hidden = false;
    syncBookFilterButtons();
    syncBookSortButtons();
    if (state.books.sort === "freq") ensureBookFrequency();
    renderBookList();
    if (!state.books.cache.has(book.id) && !state.books.loadingIds.has(book.id)) {
      await loadBook(book);
    }
  }

  async function loadBook(book) {
    state.books.loadingIds.add(book.id);
    state.books.errors.delete(book.id);
    renderBookList();
    try {
      const response = await fetch(book.file);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const rows = parseBookText(await response.text());
      if (!rows.length) throw new Error("词书内容为空");
      state.books.cache.set(book.id, rows);
    } catch (error) {
      const raw = String(error?.message || "");
      state.books.errors.set(book.id, /failed to fetch|networkerror|load failed/i.test(raw)
        ? "网络连接失败"
        : raw || "未知错误");
    } finally {
      state.books.loadingIds.delete(book.id);
    }
    if (getActiveBook()?.id === book.id) renderBookList();
    renderBookShelf();
  }

  function closeBook() {
    state.books.activeId = "";
    state.books.errors.clear();
    state.books.selected.clear();
    state.books.query = "";
    elements.bookSearchInput.value = "";
    elements.bookPanel.hidden = true;
    elements.booksHeading.hidden = false;
    elements.bookShelf.hidden = false;
    renderBookShelf();
  }

  function computeBookView() {
    const book = getActiveBook();
    if (!book) return null;
    const rows = getBookRows(book);
    const library = libraryTermSet();
    const query = state.books.query.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      const added = library.has(row.key);
      if (state.books.filter === "new" && added) return false;
      if (state.books.filter === "added" && !added) return false;
      if (query && !`${row.term} ${row.meaning}`.toLowerCase().includes(query)) return false;
      return true;
    });
    const visible = sortBookRows(filtered).slice(0, state.books.pageSize);
    return { book, rows, library, filtered, visible };
  }

  function renderBookList() {
    const book = getActiveBook();
    if (!book) return;
    const view = computeBookView();
    const loading = state.books.loadingIds.has(book.id) && view.rows.length === 0;
    const error = state.books.errors.get(book.id) || "";
    const failed = Boolean(error);

    updateBookSortNote(view);
    elements.bookLoading.hidden = !loading;
    elements.bookError.hidden = !failed;
    if (failed) {
      elements.bookErrorText.textContent = `词书没能加载（${error}）。首次打开需要联网，加载成功后会缓存在本机，之后离线也能用。`;
    }

    if (loading || failed) {
      elements.bookWordList.innerHTML = "";
      elements.bookWordList.hidden = true;
      elements.bookListFoot.hidden = true;
      elements.bookAddButton.disabled = true;
      elements.bookSelectPageButton.disabled = true;
      elements.bookPanelSummary.textContent = failed ? "加载失败" : "正在加载…";
      return;
    }

    const addedInLibrary = view.rows.filter((row) => view.library.has(row.key)).length;
    elements.bookPanelSummary.textContent = `共 ${view.rows.length.toLocaleString("zh-CN")} 词 · 已在词库 ${addedInLibrary} 个`;

    elements.bookWordList.hidden = false;
    if (view.filtered.length) {
      elements.bookWordList.innerHTML = view.visible.map((row) => renderBookRow(row, view.library.has(row.key))).join("");
    } else {
      elements.bookWordList.innerHTML = `<p class="book-empty">${state.books.query ? "没有匹配的词，换个拼写试试。" : "这个筛选下暂时没有单词。"}</p>`;
    }

    const hasMore = view.filtered.length > view.visible.length;
    elements.bookListFoot.hidden = !view.filtered.length;
    elements.bookMoreButton.hidden = !hasMore;
    elements.bookListInfo.textContent = `显示 ${view.visible.length.toLocaleString("zh-CN")} / ${view.filtered.length.toLocaleString("zh-CN")} 词`;
    updateBookToolbar();
  }

  function renderBookRow(row, added) {
    const selected = state.books.selected.has(row.key);
    const freq = state.books.sort === "freq" ? state.books.frequency.get(row.key) || 0 : 0;
    return `
      <label class="book-word ${added ? "is-added" : ""} ${selected ? "is-selected" : ""}">
        <input type="checkbox" data-book-word="${escapeHtml(row.key)}" ${selected ? "checked" : ""} ${added ? "disabled" : ""} aria-label="${escapeHtml(row.term)}">
        <span class="book-word-main">
          <strong class="book-term">${escapeHtml(row.term)}</strong>
          <span class="book-meaning">${escapeHtml(row.meaning || "释义待补充")}</span>
        </span>
        ${freq ? `<span class="book-word-freq" title="在约 200 套真题语料中出现 ${freq} 次">${freq.toLocaleString("zh-CN")} 次</span>` : ""}
        ${added ? '<span class="book-word-state">已在词库</span>' : ""}
      </label>
    `;
  }

  function updateBookToolbar() {
    const view = computeBookView();
    if (!view) return;
    const selectable = view.visible.filter((row) => !view.library.has(row.key));
    const selectedCount = view.rows.filter((row) => state.books.selected.has(row.key) && !view.library.has(row.key)).length;
    const allSelected = selectable.length > 0 && selectable.every((row) => state.books.selected.has(row.key));

    elements.bookAddButton.disabled = selectedCount === 0;
    elements.bookAddButton.textContent=selectedCount>200?`先加 200 个 · 剩 ${selectedCount-200} 个`:selectedCount?`加入生词卡（${selectedCount}）`:"加入生词卡";
    elements.bookSelectPageButton.disabled = selectable.length === 0;
    elements.bookSelectPageButton.textContent = allSelected ? "取消本页" : "选中本页";
  }

  function syncBookFilterButtons() {
    elements.bookFilterControl.querySelectorAll("[data-book-filter]").forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.bookFilter === state.books.filter);
    });
  }

  function setBookFilter(filter) {
    if (!["all", "new", "added"].includes(filter)) return;
    state.books.filter = filter;
    state.books.pageSize = BOOK_PAGE_SIZE;
    syncBookFilterButtons();
    renderBookList();
  }

  function setBookQuery(value) {
    state.books.query = String(value || "");
    state.books.pageSize = BOOK_PAGE_SIZE;
    renderBookList();
  }

  function toggleBookPageSelection() {
    const view = computeBookView();
    if (!view) return;
    const selectable = view.visible.filter((row) => !view.library.has(row.key));
    if (!selectable.length) return;
    const allSelected = selectable.every((row) => state.books.selected.has(row.key));
    selectable.forEach((row) => {
      if (allSelected) state.books.selected.delete(row.key);
      else state.books.selected.add(row.key);
    });
    renderBookList();
  }

  async function addBookSelection() {
    const view = computeBookView();
    if (!view) return;
    const picked = view.rows.filter((row) => state.books.selected.has(row.key) && !view.library.has(row.key));
    if (!picked.length) {
      showToast("先勾选要加入的单词");
      return;
    }
    const limited = picked.slice(0, 200);
    const category = ensureCategory(elements.bookCategory?.value || "");
    const now = Date.now();
    const newWords = limited.map((row, index) => normalizeWord({
      id: makeId(),
      term: row.term,
      phonetic: row.phonetic || "",
      meaning: row.meaning,
      context: "",
      example: "",
      exampleZh: "",
      source: view.book.title,
      medical:view.book.id==="medical"?learn.medicalType(row):undefined,
      category,
      status: "active",
      createdAt: new Date(now + index).toISOString()
    }));

    state.words.push(...newWords);
    elements.bookAddButton.disabled=true;
    if(!await saveWords()) { renderBookList();return; }
    for(const row of limited) state.books.selected.delete(row.key);
    renderAll();
    renderBookList();
    const suffix=picked.length>limited.length?`，还选着 ${picked.length-limited.length} 个，可继续加入`:"";
    showToast(`已从${view.book.title}加入 ${newWords.length} 个单词${suffix}`, "去复习", () => setView("study"));
  }

  function setImportTab(tabName) {    document.querySelectorAll("[data-import-tab]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.importTab === tabName);
    });
    document.querySelectorAll("[data-import-panel]").forEach((panel) => {
      const active = panel.dataset.importPanel === tabName;
      panel.classList.toggle("is-active", active);
      panel.hidden = !active;
    });
  }

  function normalizeEnglishToken(raw) {
    return raw
      .replace(/[’']s$/i, "")
      .replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "")
      .trim();
  }

  // 一张词表页的页眉/页码长得有共性：字少（≤8 个词）、带页码数字，或者含 chapter / unit /
  // page 这类页眉词，或者整行大写（书页顶部的书名/章名）。
  function isChromeLine(line) {
    const text = String(line || "").trim();
    if (!text || text.length > 90) return false;
    const words = text.match(/[A-Za-z]+/g) || [];
    if (!words.length || words.length > 8) return false;
    const lower = words.map((word) => word.toLowerCase());
    const hasNumber = /\d/.test(text);
    const hasChromeWord = lower.some((word) => CHROME_LINE_WORDS.has(word));
    const mostlyCaps = words.filter((word) => word.length > 1 && word === word.toUpperCase()).length / words.length >= 0.6;
    return hasNumber || hasChromeWord || mostlyCaps;
  }

  // 只扫首两行与末两行；行数少于 6 的不碰——一张六词小卡片整张都会被判成页眉。
  function findChromeKeys(text) {
    const lines = String(text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines.length < 6) return new Set();
    const marked = new Set();
    const edges = [lines[0], lines[1], lines[lines.length - 2], lines[lines.length - 1]];
    for (const line of edges) {
      if (!line || !isChromeLine(line)) continue;
      (line.match(/[A-Za-z]+(?:[’'-][A-Za-z]+)*/g) || []).forEach((word) => {
        const key = normalizeEnglishToken(word).toLowerCase();
        if (key) marked.add(key);
      });
    }
    return marked;
  }

  function extractCandidates(text, source, options = {}) {
    state.videoSelection=null;
    const wordList = Boolean(options.wordList);
    const minLength = wordList ? 2 : 3;
    const limit = wordList ? 400 : 100;
    const tokenRegex = /[A-Za-z]+(?:[’'-][A-Za-z]+)*/g;
    // 去重只比「单词卡」（state.words），不跟词书比：词书里的词没进卡之前就该被提出来。
    const existing=new Map(state.words.map(w=>[w.term.toLowerCase(),w]));
    // 页眉/页码只在词表样文本上判断：散文的首末行就是正文，按「字少」当页眉会误伤。
    // 粘贴路径不传 wordList，这里用同一套判据补上（只影响勾选，不改候选集合）。
    const chromeKeys = (wordList || looksLikeWordList(text)) ? findChromeKeys(text) : new Set();
    const found = new Map();
    // 被跳过的词按「词」算，不按出现次数算：同一词在页面上出现三次，也只算一个已在卡里。
    const skippedKeys = new Set();
    // 被单词卡跳过的词原来只在 toast 里留个数字，用户看到「只识别出 6 个」会以为识别失败。
    // 这里存下来，候选区可以展开看是哪几个；上限 200 条足够说明问题。
    const skippedTerms = [];
    let match;

    while ((match = tokenRegex.exec(text)) !== null) {
      const original = normalizeEnglishToken(match[0]);
      const key = original.toLowerCase();
      if (original.length < minLength || !/[A-Za-z]/.test(original)) continue;
      // 词表本来就是一串单词，套散文的停用词表会把 use / one / may 这类真词剔掉。
      if (!wordList && STOP_WORDS.has(key)) continue;
      const old=existing.get(key);
      const quote=old && !wordList && old.status!=="deleted" ? getContextSentence(text,match.index,match[0].length):"";
      const attach=Boolean(quote && quote.length>original.length+3 && !learn.contexts(old).some(c=>c.text===quote));
      if(old && !attach){
        if (!skippedKeys.has(key)) {
          skippedKeys.add(key);
          if (skippedTerms.length < 200) skippedTerms.push(original);
        }
        continue;
      }

      if (found.has(key)) {
        found.get(key).count += 1;
        continue;
      }

      found.set(key, {
        key,
        term: original,
        count: 1,
        origin:attach?"已收过 · 加上这句":"",
        meaning: BUILT_IN_MEANINGS[key] || "",
        context: getContextSentence(text, match.index, match[0].length),
        example: "",
        exampleZh: "",
        // 页首/页尾那一行里出现的词默认不勾：用户要背的是词表，不是章名和页码。
        chrome: chromeKeys.has(key),
        selected: !chromeKeys.has(key) && !attach,
        existing: false
      });
    }

    const all = [...found.values()];
    // 判据误伤整页时（比如整页都是「大写短行 + 词」的清单）不要一口气划掉一半：
    // 占候选四成以上就全退回勾选，交给人工，宁可多点几下也不要把真词静默丢掉。
    if (all.length >= 6 && all.filter((item) => item.chrome).length > all.length * 0.4) {
      all.forEach((item) => {
        item.chrome = false;
        item.selected = true;
      });
    }
    const chromeCount = all.filter((item) => item.chrome).length;
    const candidates = all.slice(0, limit);
    // 识别统计要和候选一起交给界面：字数为 0 说明 OCR 本身没读出东西，
    // 跳过数很大说明是单词卡去重——两种情况用户都只看到「几个词」，需要能分辨。
    // identified 是去重后的总词数 = 新词 + 已在卡里的词，两个数字能对上。
    state.extractStats = {
      chars: text.replace(/\s+/g, "").length,
      identified: all.length + skippedKeys.size,
      found: all.length,
      skipped: skippedKeys.size,
      skippedTerms,
      chrome: chromeCount,
      overLimit: Math.max(0, all.length - limit)
    };
    state.skipOpen = false;
    if (!candidates.length) {
      const chars = state.extractStats.chars;
      const note = state.extractStats.identified
        ? `识别到 ${state.extractStats.identified} 个词，都已在单词卡里`
        : (chars ? `识别到 ${chars} 个字，没找到英文单词` : "没有可识别的文本");
      showToast(note, "", null, 6000);
      // 全是旧词时也把候选区打开：让「为什么是 0 个」有地方可看。
      state.candidates = [];
      renderCandidates();
      elements.candidateSection.hidden = false;
      return;
    }
    // 每次导入都说清楚「识别到几个、其中几个已在卡里」：不多的话原来根本不弹，
    // 用户就以为只认出了候选那几个。
    const bits = [`识别到 ${state.extractStats.identified} 个词`];
    if (skippedKeys.size) bits.push(`${skippedKeys.size} 个已在单词卡`);
    bits.push(`候选 ${candidates.length} 个`);
    if (all.length > limit) bits.push(`另有 ${all.length - limit} 个超出单次上限`);
    if (chromeCount) bits.push(`${chromeCount} 个页眉/页码已自动划掉`);
    showToast(bits.join("，"), "", null, 6000);

    state.candidates = candidates;
    state.candidateSource = source || "粘贴文本";
    state.review.issues = [];
    renderCandidates();
    translateCandidateMeanings(candidates);
    elements.candidateSection.hidden = false;
    updateProofreadBar("需要时可用已配置的 AI 校对所选内容。","","AI 校对");
    requestAnimationFrame(() => {
      elements.candidateSection.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function getContextSentence(text, matchIndex, matchLength) {
    const boundary = /[.!?。！？\n]/;
    let start = matchIndex;
    let end = matchIndex + matchLength;
    while (start > 0 && !boundary.test(text[start - 1])) start -= 1;
    while (end < text.length && !boundary.test(text[end])) end += 1;
    if (end < text.length) end += 1;
    return text.slice(start, end).replace(/\s+/g, " ").trim().slice(0, 240);
  }

  function renderCandidates() {
    elements.candidateList.innerHTML = state.candidates.map((candidate) => `
      <div class="candidate-row" data-candidate-key="${escapeHtml(candidate.key)}">
        <label class="candidate-check">
          <input type="checkbox" data-candidate-check ${candidate.selected ? "checked" : ""} aria-label="选择 ${escapeHtml(candidate.term)}">
        </label>
        <div class="candidate-main">
          <div class="candidate-word-line">
            <strong class="candidate-word">${escapeHtml(candidate.term)}</strong>
            <span class="candidate-tags">
              ${candidate.corrected ? `<span class="candidate-badge">已更正</span>` : ""}
              ${candidate.chrome ? `<span class="candidate-badge is-chrome">页眉/页码</span>` : ""}
              <span class="candidate-count">${candidate.count > 1 ? `出现 ${candidate.count} 次` : ""}</span>
              ${candidate.origin ? `<span class="candidate-origin">${escapeHtml(candidate.origin)}</span>` : ""}
            </span>
          </div>
          <p class="candidate-context">${highlightTerm(candidate.context, candidate.term)}</p>
          <input class="meaning-input" data-candidate-meaning value="${escapeHtml(candidate.meaning)}" placeholder="待补充中文释义" aria-label="${escapeHtml(candidate.term)} 的中文释义">
          ${candidate.example ? `
            <div class="candidate-example">
              <span>AI EXAMPLE</span>
              <p>${highlightTerm(candidate.example, candidate.term)}</p>
              ${candidate.exampleZh ? `<p class="candidate-example-zh">${escapeHtml(candidate.exampleZh)}</p>` : ""}
            </div>
          ` : ""}
        </div>
      </div>
    `).join("");
    updateCandidateSummary();
  }

  function updateCandidateSummary() {
    const selected = state.candidates.filter((candidate) => candidate.selected).length;
    const stats = state.extractStats;
    if (stats && stats.origin === "video") {
      // 视频来的这批不说「识别到」：字幕是现成的，说「收到」才准确。
      elements.candidateSummary.textContent = `从视频收到 ${stats.identified} 个词，已选 ${selected} 个`;
    } else if (!stats) {
      elements.candidateSummary.textContent = `发现 ${state.candidates.length} 个词，已选 ${selected} 个`;
    } else {
      // 这行常驻显示「识别到几个 / 其中几个已在单词卡」，不只出问题时才说：
      // 识别 6 个、83 个已在卡里，和识别 6 个、什么都没认出，是两件事。
      const parts = [`识别到 ${stats.identified} 个词`, `新词 ${state.candidates.length} 个`];
      if (stats.skipped) parts.push(`已在单词卡 ${stats.skipped} 个`);
      if (stats.chrome) parts.push(`页眉/页码 ${stats.chrome} 个未勾选`);
      if (stats.overLimit) parts.push(`超出上限 ${stats.overLimit} 个`);
      parts.push(`已选 ${selected} 个`);
      if (!state.candidates.length) parts.push(`原文 ${stats.chars} 个字`);
      const toggle = stats.skipped
        ? ` <button class="candidate-skip-toggle" type="button" data-skip-toggle>${state.skipOpen ? "收起" : "看看是哪些"}</button>`
        : "";
      elements.candidateSummary.innerHTML = `${escapeHtml(parts.join(" · "))}${toggle}`;
    }
    const canOpen = Boolean(stats && stats.skipped && stats.origin !== "video");
    if (elements.candidateSkip) {
      elements.candidateSkip.hidden = !(canOpen && state.skipOpen);
      elements.candidateSkip.innerHTML = canOpen && state.skipOpen
        ? `<p>这些词已经在你的单词卡里（含已移除的），所以没有重复列出来。只比单词卡，不跟词书比。想重新背，去词库把它们放回生词卡。</p>
           <div class="candidate-skip-terms">${(stats.skippedTerms || []).map((term) => `<span>${escapeHtml(term)}</span>`).join("")}</div>`
        : "";
    }
    elements.addCandidatesButton.disabled = selected === 0 || state.aiBusy;
    elements.generateCandidatesAIButton.disabled = selected === 0 || state.aiBusy;
    elements.toggleAllCandidatesButton.disabled = state.aiBusy;
    elements.toggleAllCandidatesButton.textContent = selected === state.candidates.length ? "全不选" : "全选";
    refreshFillMeaningsButton();
  }

  // 自动补释义的并发数与安全阀。上限跟单次导入上限（400 词）对齐：
  // 以前是写死 24，拍一张 88 词的表格只有 24 个填上，剩下 64 个要手打。
  const MEANING_FILL_LIMIT = 400;
  const MEANING_FILL_WORKERS = 3;
  // 一次自动补全最多跑 90 秒。400 个词各超时 8 秒要十几分钟，用户等不起也看不到进度；
  // 到点先停，剩下的按钮还在，再点一次就接着补。
  const MEANING_FILL_BUDGET = 90000;

  function setMeaningFillStatus(text) {
    if (elements.candidateAiStatus) elements.candidateAiStatus.textContent = text;
  }

  function refreshFillMeaningsButton() {
    const button = elements.fillMeaningsButton;
    if (!button) return;
    const left = state.candidates.filter((candidate) => !candidate.meaning).length;
    const running = Boolean(state.meaningFill);
    button.hidden = !running && left === 0;
    button.disabled = running || state.aiBusy;
    button.textContent = running
      ? `补全中 ${state.meaningFill.done}/${state.meaningFill.total}`
      : `补全释义${left ? `（${left}）` : ""}`;
  }

  async function translateCandidateMeanings(candidates) {
    if (state.meaningFill) return;
    const missing = candidates
      .filter((candidate) => !candidate.meaning)
      .slice(0, MEANING_FILL_LIMIT);
    if (!missing.length) {
      refreshFillMeaningsButton();
      return;
    }

    state.meaningFill = { done: 0, total: missing.length, limited: false, expired: false };
    refreshFillMeaningsButton();
    setMeaningFillStatus(`正在补全释义 0 / ${missing.length}…`);

    const startedAt = Date.now();
    let cursor = 0;
    const worker = async () => {
      while (cursor < missing.length && state.meaningFill && !state.meaningFill.limited) {
        if (Date.now() - startedAt > MEANING_FILL_BUDGET) {
          state.meaningFill.expired = true;
          break;
        }
        const candidate = missing[cursor++];
        const { text: meaning, limited } = await translateWord(candidate.term);
        if (!state.meaningFill) return;
        state.meaningFill.done += 1;
        if (limited) state.meaningFill.limited = true;
        if (meaning) {
          if (!candidate.meaning) candidate.meaning = meaning;
          const row = elements.candidateList.querySelector(`[data-candidate-key="${cssEscape(candidate.key)}"]`);
          const input = row?.querySelector("[data-candidate-meaning]");
          if (input && !input.value.trim()) input.value = meaning;
        }
        const { done, total } = state.meaningFill;
        if (limited) break;
        setMeaningFillStatus(`正在补全释义 ${done} / ${total}…`);
        refreshFillMeaningsButton();
      }
    };

    await Promise.all(Array.from({ length: Math.min(MEANING_FILL_WORKERS, missing.length) }, worker));

    const finished = state.meaningFill;
    state.meaningFill = null;
    refreshFillMeaningsButton();
    // 中途点了「加入词库」：接力棒交出去了（剩下的由 hydrateMissingMeanings 补），
    // 这里不再改状态文案，免得把「已补 0 个」写进用户眼前。
    if (!finished) return;

    const { done, limited, expired } = finished;

    const left = state.candidates.filter((candidate) => !candidate.meaning).length;
    if (limited && left) {
      // 免费翻译接口有额度上限（429），撞上了不装作全好——剩下的留着按钮给用户续补，
      // 或者他自己点「生成所选单词」走 AI，质量还更好。
      setMeaningFillStatus(`翻译接口被限流（已补 ${done} 个），还剩 ${left} 个没释义`);
    } else if (expired && left) {
      setMeaningFillStatus(`已补 ${done} 个，跑到 90 秒先停，还剩 ${left} 个可点「补全释义」继续`);
    } else if (left) {
      setMeaningFillStatus(onlineMeanings() ? `已补全 ${done} 个，还剩 ${left} 个，可重试或手填。` : `已查本机词表，${left} 个待补。可手填或允许联网后再点补全。`);
    } else {
      setMeaningFillStatus(`已自动补全 ${done} 个释义，逐条检查一下再入库。`);
    }
  }

  const REVIEW_MAX_ISSUES = 12;

  function cssEscape(value) {
    if (window.CSS?.escape) return CSS.escape(value);
    return String(value).replace(/["\\]/g, "\\$&");
  }

  function updateProofreadBar(message, tone = "", buttonLabel = "重新检查") {
    elements.proofreadBar.hidden = !message;
    if (!message) return;
    elements.proofreadStatus.textContent = message;
    elements.proofreadBar.classList.toggle("is-warning", tone === "warning");
    elements.proofreadBar.classList.toggle("is-busy", tone === "busy");
    elements.proofreadButton.textContent = buttonLabel;
    elements.proofreadButton.disabled = tone === "busy";
  }

  async function requestProofreadIssues(config, candidates) {
    const level = config.level || DETAIL_LEVELS.standard;
    const system = `你是英语词典校对员，正在处理从照片 OCR 或粘贴文本里提取出来的英文词条。
任务：找出确定是识别错误或拼写错误的词条，给出最可能的正确写法。

只返回你有把握的错误，正常单词一律不要返回。宁可漏报，也不要误报。

只返回合法 JSON，不要使用 Markdown 代码块，不要添加解释。格式必须是：
{"issues":[
  {
    "term":"识别出的原词，必须与输入完全一致",
    "suggestTerm":"更可能的正确拼写，没有把握就留空",
    "suggestMeaning":"修正后的完整中文释义，没有建议就留空",
    "reason":"不超过 20 个字的中文说明"
  }
]}

判断标准：
1. 形近字母替换、大小写混乱、连字断开、重复或漏掉字母才算识别错误，例如 rn→m、cl→d、1→l、0→o、vv→w、li→h。
2. 真实存在的单词（生僻词、专业术语、人名地名）不要改，即使你不熟悉。
3. 中文释义里的错别字可以修正（如「锻练」→「锻炼」），但不要改写释义内容。
4. 没有错误的词条不要出现在结果里。
5. 最多返回 ${REVIEW_MAX_ISSUES} 条，按可疑程度排序。
6. 本次细致度为「${level.label}」：${level.proofread}`;

    const user = JSON.stringify({
      words: candidates.map((candidate) => ({
        term: candidate.term,
        meaning: candidate.meaning || ""
      }))
    });

    const content = await requestChatCompletion({
      ...config,
      temperature: level.temperature
    }, [
      { role: "system", content: system },
      { role: "user", content: user }
    ], Math.max(700, Math.round(1200 * level.tokenScale)));
    const parsed = parseModelJson(content);
    return Array.isArray(parsed.issues) ? parsed.issues : [];
  }

  function collectReviewIssues(items, candidates) {
    const byKey = new Map(candidates.map((candidate) => [candidate.key, candidate]));
    const issues = [];
    const seen = new Set();

    for (const item of items) {
      const key = normalizeEnglishToken(String(item?.term || "").trim()).toLowerCase();
      const candidate = byKey.get(key);
      if (!candidate || seen.has(key)) continue;

      const suggestTerm = normalizeEnglishToken(String(item?.suggestTerm || "").trim());
      const suggestMeaning = String(item?.suggestMeaning || "").trim().slice(0, 160);
      const termChanged = Boolean(suggestTerm) && suggestTerm.toLowerCase() !== candidate.term.toLowerCase();
      const meaningChanged = Boolean(suggestMeaning) && suggestMeaning !== candidate.meaning;
      if (!termChanged && !meaningChanged) continue;

      seen.add(key);
      issues.push({
        key,
        term: candidate.term,
        meaning: candidate.meaning,
        suggestTerm: termChanged ? suggestTerm : "",
        suggestMeaning: meaningChanged ? suggestMeaning : "",
        kind: termChanged && meaningChanged ? "both" : termChanged ? "term" : "meaning",
        reason: String(item?.reason || "").trim().slice(0, 60),
        choice: "pending"
      });
    }

    return issues.slice(0, REVIEW_MAX_ISSUES);
  }

  async function proofreadCandidates({ auto = false } = {}) {
    if (!state.candidates.length) return;
    if (state.review.running) {
      // 上一次校对还没回来（比如刚导入完又换了一段），等它结束后补跑
      state.review.queued = true;
      return;
    }

    if (!isApiConfigured()) {
      updateProofreadBar("配置 AI 接口后，导入时会自动检查识别错的单词和释义。", "", "去配置");
      if (!auto) {
        openApiDialog();
        showToast("先配置 AI 接口，才能检查识别错误");
      }
      return;
    }

    state.review.running = true;
    updateProofreadBar("AI 正在校对识别结果，稍等一下…", "busy", "校对中");

    try {
      const snapshot = state.candidates;
      const items = await requestProofreadIssues(resolveTaskConfig("proofread"), snapshot.slice(0, 80));
      // 校对期间又导入了一次，这一批结果作废
      if (state.candidates !== snapshot) return;
      const issues = collectReviewIssues(items, snapshot);
      if (!issues.length) {
        updateProofreadBar("AI 校对完成，没有发现识别错误。", "", "重新检查");
        if (!auto) showToast("没有发现识别错误");
        return;
      }
      state.review.issues = issues;
      updateProofreadBar(`发现 ${issues.length} 处可疑写法，等你确认。`, "warning", `处理 ${issues.length} 处`);
      openReviewDialog();
    } catch (error) {
      updateProofreadBar(`校对失败：${formatApiError(error)}`, "warning", "重试");
      if (!auto) showToast(formatApiError(error));
    } finally {
      state.review.running = false;
      elements.proofreadButton.disabled = false;
      if (state.review.queued) {
        state.review.queued = false;
        proofreadCandidates({ auto: true });
      }
    }
  }

  function openReviewDialog() {
    if (!state.review.issues.length) return;
    renderReviewList();
    if (!elements.reviewDialog.open) elements.reviewDialog.showModal();
    requestAnimationFrame(syncReviewFade);
  }

  function syncReviewFade() {
    const list = elements.reviewList;
    const scrollable = list.scrollHeight - list.clientHeight > 2;
    const atBottom = list.scrollTop + list.clientHeight >= list.scrollHeight - 2;
    elements.reviewListFade.hidden = !scrollable || atBottom;
  }

  function closeReviewDialog() {
    if (elements.reviewDialog.open) elements.reviewDialog.close();
    if (!state.review.issues.length) return;
    const pending = state.review.issues.filter((issue) => issue.choice === "pending").length;
    if (pending) {
      updateProofreadBar(`还有 ${pending} 处可疑写法等你确认。`, "warning", `处理 ${pending} 处`);
    } else {
      updateProofreadBar("校对结果还没保存，可以继续确认。", "warning", "继续确认");
    }
  }

  function renderReviewList() {
    const issues = state.review.issues;
    const decided = issues.filter((issue) => issue.choice !== "pending").length;
    elements.reviewIntro.textContent =
      `AI 在识别结果里发现 ${issues.length} 处可能出错的地方。确认后会按你的选择更新词条，改过的词会重新生成释义。`;
    elements.reviewList.innerHTML = issues.map((issue, index) => reviewCardHtml(issue, index)).join("");
    elements.reviewProgress.textContent = decided === 0
      ? `已确认 0 / ${issues.length} 处 · 先选一个处理方式`
      : `已确认 ${decided} / ${issues.length} 处`;
    elements.reviewSaveButton.disabled = decided === 0;
    elements.reviewAcceptAllButton.disabled = issues.length === 0;
    requestAnimationFrame(syncReviewFade);
  }

  function reviewCardHtml(issue, index) {
    const kindLabel = issue.kind === "both" ? "英文 + 释义" : issue.kind === "meaning" ? "释义" : "英文";
    const nextTerm = issue.suggestTerm || issue.term;
    const nextMeaning = issue.suggestMeaning || issue.meaning;
    const acceptLabel = issue.kind === "term"
      ? `用「${nextTerm}」`
      : issue.kind === "meaning"
        ? "用建议释义"
        : "两项都用建议";
    const customOpen = issue.choice === "custom";
    const rows = [];

    if (issue.kind !== "meaning") {
      rows.push(`
        <div class="review-line">
          <span class="review-label">英文</span>
          <span class="review-old">${escapeHtml(issue.term)}</span>
          <span class="review-arrow" aria-hidden="true">→</span>
          <span class="review-new">${escapeHtml(issue.suggestTerm || issue.term)}</span>
        </div>
      `);
    }
    if (issue.kind !== "term") {
      rows.push(`
        <div class="review-line">
          <span class="review-label">释义</span>
          <span class="review-old">${escapeHtml(issue.meaning || "（空）")}</span>
          <span class="review-arrow" aria-hidden="true">→</span>
          <span class="review-new">${escapeHtml(issue.suggestMeaning || issue.meaning || "重新生成")}</span>
        </div>
      `);
    }

    return `
      <div class="review-card${issue.choice === "pending" ? "" : ` is-${issue.choice}`}" data-review-index="${index}">
        <div class="review-card-head">
          <span class="review-kind">${kindLabel}</span>
          <span class="review-reason">${escapeHtml(issue.reason || "疑似识别错误")}</span>
        </div>
        <div class="review-compare">${rows.join("")}</div>
        <div class="review-choices">
          <button type="button" class="review-chip" data-review-choice="accept" aria-pressed="${issue.choice === "accept"}">${escapeHtml(acceptLabel)}</button>
          <button type="button" class="review-chip" data-review-choice="keep" aria-pressed="${issue.choice === "keep"}">保留原样</button>
          <button type="button" class="review-chip" data-review-choice="custom" aria-pressed="${customOpen}">自己改</button>
        </div>
        <div class="review-custom"${customOpen ? "" : " hidden"}>
          <label>英文<input class="review-input" data-review-field="term" value="${escapeHtml(issue.customTerm ?? nextTerm)}" autocomplete="off" spellcheck="false"></label>
          <label>中文释义<input class="review-input" data-review-field="meaning" value="${escapeHtml(issue.customMeaning ?? nextMeaning)}" autocomplete="off"></label>
          <p class="review-custom-hint">留空表示不改这一项；保存后 AI 会按你填的英文重新给释义。</p>
        </div>
      </div>
    `;
  }

  function setReviewChoice(index, choice) {
    const issue = state.review.issues[index];
    if (!issue) return;
    issue.choice = choice;
    const scrollTop = elements.reviewList.scrollTop;
    renderReviewList();
    elements.reviewList.scrollTop = scrollTop;
    syncReviewFade();
    if (choice === "custom") {
      const card = elements.reviewList.querySelector(`[data-review-index="${index}"]`);
      card?.querySelector('[data-review-field="term"]')?.focus();
    }
  }

  function dedupeCandidates() {
    const existing = new Set(state.words.map((word) => word.term.toLowerCase()));
    const seen = new Set();
    for (const candidate of state.candidates) {
      if (!candidate.key) continue;
      if (existing.has(candidate.key)) {
        candidate.selected = false;
        candidate.existing = true;
        continue;
      }
      if (seen.has(candidate.key)) {
        candidate.selected = false;
        continue;
      }
      seen.add(candidate.key);
    }
  }

  async function applyReviewChoices() {
    const decided = state.review.issues.filter((issue) => issue.choice !== "pending");
    if (!decided.length) {
      closeReviewDialog();
      return;
    }

    const corrected = [];
    for (const issue of decided) {
      const candidate = state.candidates.find((item) => item.key === issue.key);
      if (!candidate) continue;

      let nextTerm = candidate.term;
      let nextMeaning = candidate.meaning;
      const customMeaning = String(issue.customMeaning || "").trim();

      if (issue.choice === "accept") {
        if (issue.suggestTerm) nextTerm = issue.suggestTerm;
        if (issue.suggestMeaning) nextMeaning = issue.suggestMeaning;
      } else if (issue.choice === "custom") {
        const customTerm = normalizeEnglishToken(String(issue.customTerm || "").trim());
        if (customTerm) nextTerm = customTerm;
        if (customMeaning) nextMeaning = customMeaning;
      }

      const termChanged = nextTerm.toLowerCase() !== candidate.term.toLowerCase();
      if (!termChanged && nextMeaning === candidate.meaning) continue;

      if (termChanged) {
        // 换了词，旧音标、旧原句和旧释义都可能对不上，留给 AI 重新生成
        candidate.phonetic = "";
        if (!customMeaning) nextMeaning = "";
        candidate.context = replaceTermInText(candidate.context, issue.term, nextTerm);
        candidate.term = nextTerm;
        candidate.key = nextTerm.toLowerCase();
      }

      candidate.meaning = nextMeaning;
      candidate.corrected = true;
      corrected.push(candidate);
    }

    if (!corrected.length) {
      state.review.issues = [];
      closeReviewDialog();
      updateProofreadBar("已按你的选择保留原样，没有修改词条。", "", "重新检查");
      showToast("没有需要修改的地方");
      return;
    }

    dedupeCandidates();
    state.review.issues = [];
    closeReviewDialog();
    renderCandidates();
    updateProofreadBar(`已更正 ${corrected.length} 处，正在补上释义…`, "busy", "处理中");
    await enrichCorrectedCandidates(corrected);
  }

  async function enrichCorrectedCandidates(list) {
    const targets = list.filter((candidate) => candidate.selected !== false);
    if (!targets.length) {
      updateProofreadBar(`已更正 ${list.length} 处，这些词已取消勾选。`, "", "重新检查");
      return;
    }

    const missing = targets.filter((candidate) => !candidate.meaning);
    if (missing.length && isApiConfigured()) {
      try {
        const batchSize = Math.min(8, Math.max(1, state.api.batchSize || 8));
        for (let index = 0; index < missing.length; index += batchSize) {
          const batch = missing.slice(index, index + batchSize);
          const items = await generateVocabularyDetails(resolveTaskConfig("meaning"), batch);
          const byKey = new Map(
            items.map((item) => [String(item.term || "").trim().toLowerCase(), item])
          );
          batch.forEach((candidate, offset) => {
            applyGeneratedDetails(candidate, byKey.get(candidate.key) || items[offset]);
          });
          renderCandidates();
        }
      } catch (error) {
        showToast(formatApiError(error));
      }
    }

    const stillMissing = targets.filter((candidate) => !candidate.meaning);
    if (stillMissing.length) {
      await translateCandidateMeanings(stillMissing);
      renderCandidates();
    }

    updateProofreadBar(`已更正 ${list.length} 处，释义已按新词更新。`, "", "重新检查");
    showToast(`已更正 ${list.length} 处识别错误`);
  }

  // 返回 { text, limited }：limited=true 表示免费翻译接口的额度用完了。
  // 两个调用点（候选补全、入库后补全）都要能区分「这个词查不到」和「接口不给你查了」——
  // 后者继续往下请求只是白等，还会把剩下的词全部判成「没查到」。
  const onlineMeanings=()=>localStorage.getItem("cizhe.consent.mymemory.v1")==="yes";
  const offlineMeaning=learn.dictionary;
  const meaningRequests=new Map();
  async function translateWord(term) {
    const key=String(term || "").trim().toLowerCase();
    const known=meaningRequests.get(key);
    if(known) return known;
    const promise=lookupMeaning(term);
    meaningRequests.set(key,promise);
    try{
      const result=await promise;
      if(!result?.text) meaningRequests.delete(key);
      else if(meaningRequests.size>1200) meaningRequests.delete(meaningRequests.keys().next().value);
      return result;
    }catch(error){meaningRequests.delete(key);throw error;}
  }
  // 返回的 source 只给划词浮层显示「这个词是哪查来的」用（内置 / 本机词表 / 联网），
  // 老调用方只读 text / limited，多一个字段不受影响。
  async function lookupMeaning(term) {
    const builtIn = BUILT_IN_MEANINGS[term.toLowerCase()];
    if (builtIn) return { text: builtIn, limited: false, source: "builtin" };
    const offline=await offlineMeaning(term);
    if(offline || !onlineMeanings() || !lib.active) return {text:offline,limited:false,source:offline?"local":""};

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(term)}&langpair=en%7Czh-CN`;
      const response=await fetch(url,{signal:controller.signal,referrerPolicy:"no-referrer",credentials:"omit"});
      if (response.status === 429) return { text: "", limited: true, source: "limited" };
      if (!response.ok) return { text: "", limited: false, source: "" };
      const data = await response.json();
      if (Number(data?.responseStatus) === 429) return { text: "", limited: true, source: "limited" };
      const translated = String(data?.responseData?.translatedText || "").trim();
      if (!translated || translated.toLowerCase() === term.toLowerCase()) {
        return { text: "", limited: false, source: "" };
      }
      return { text: decodeHtml(translated).slice(0, 120), limited: false, source: "online" };
    } catch {
      return { text: "", limited: false, source: "" };
    } finally {
      clearTimeout(timeout);
    }
  }

  function decodeHtml(value) {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = value;
    return textarea.value;
  }

  function getChatEndpoint(baseUrl) {
    const trimmed = String(baseUrl || "").trim().replace(/\/+$/, "");
    if (!trimmed) return "";
    return /\/chat\/completions$/i.test(trimmed)
      ? trimmed
      : `${trimmed}/chat/completions`;
  }

  // Claude 走原生 Messages 协议，路径是 /v1/messages。
  function getMessagesEndpoint(baseUrl) {
    const trimmed = String(baseUrl || "").trim().replace(/\/+$/, "");
    if (!trimmed) return "";
    if (/\/messages$/i.test(trimmed)) return trimmed;
    if (/\/v1$/i.test(trimmed)) return `${trimmed}/messages`;
    return `${trimmed}/v1/messages`;
  }

  function apiProtocol(config) {
    return providerInfo(config?.preset).protocol;
  }

  function providerLabel(preset) {
    return API_PROVIDER_LABELS[preset] || "自定义接口";
  }

  let lastSettingsTab = "display";

  function setSettingsTab(tabName) {
    lastSettingsTab = tabName;
    elements.settingsTabs.forEach((button) => {
      const active = button.dataset.settingsTab === tabName;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
      button.tabIndex = active ? 0 : -1;
    });
    elements.settingsPanes.forEach((pane) => {
      const active = pane.dataset.settingsPane === tabName;
      pane.hidden = !active;
      pane.classList.toggle("is-active", active);
    });
  }

  function fillRoleModelSelect(select, roleKey, presetName = state.api.preset, defaultModel = state.api.model) {
    const role = state.api.roles?.[roleKey] || { model: "", level: "standard" };
    const models = new Set();
    [defaultModel, ...(API_MODEL_OPTIONS[presetName] || []), role.model]
      .filter(Boolean)
      .forEach((model) => models.add(model));
    const followLabel = "跟随默认模型";
    select.innerHTML = `<option value="" title="${escapeHtml(state.api.model || "")}">${escapeHtml(followLabel)}</option>`
      + [...models].map((model) => `<option value="${escapeHtml(model)}">${escapeHtml(model)}</option>`).join("");
    select.value = models.has(role.model) ? role.model : "";
  }

  function syncApiFormFromState() {
    const api = state.api;
    const provider = providerInfo(api.preset);
    elements.apiPreset.value = API_PROVIDERS[api.preset] ? api.preset : "deepseek";
    elements.apiBaseUrl.value = api.baseUrl || provider.baseUrl;
    elements.apiModel.value = api.model || "";
    elements.apiKey.value = api.apiKey || "";
    elements.apiSaveKey.checked = api.saveKey !== false;
    elements.apiTimeout.value = api.timeoutSec || 120;
    elements.apiBatchSize.value = api.batchSize || 8;
    fillRoleModelSelect(elements.meaningModelSelect, "meaning");
    fillRoleModelSelect(elements.proofreadModelSelect, "proofread");
    elements.meaningLevelSelect.value = api.roles.meaning.level;
    elements.proofreadLevelSelect.value = api.roles.proofread.level;
    syncApiPresetFields();
    setApiTestStatus("");
    renderConnectionCard();
  }

  function openSettingsDialog(tabName = "ai") {
    syncApiFormFromState();
    syncDisplayControls();
    // 没配过的时候直接把「连接与密钥」展开，否则第一次进来会看不到密钥输入框。
    elements.apiAdvanced.open = !isApiConfigured();
    setSettingsTab(tabName);
    if (!elements.settingsDialog.open) elements.settingsDialog.showModal();
    if (tabName === "ai") refreshConnection({ silent: true });
  }

  function openApiDialog() {
    openSettingsDialog("ai");
  }

  function readStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      // 隐私模式下写不进去也没关系，本次会话里按钮上的红点先按已读处理
    }
  }

  function todayStamp() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  function formatReleaseDate(iso) {
    const date = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(date.getTime())) return "";
    return `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
  }

  // 按 new → improve → fix 固定顺序分组；首访弹窗不列修复，全部折进一行。
  function releaseGroups(entry, { includeFixes = true } = {}) {
    return RELEASE_KINDS
      .filter((kind) => includeFixes || kind.key !== "fix")
      .map((kind) => ({ ...kind, items: entry.items.filter((item) => item.kind === kind.key) }))
      .filter((group) => group.items.length);
  }

  function releaseGroupHtml(group) {
    return `
      <section class="release-group" data-kind="${group.key}">
        <h3 class="release-group-head">${group.label}<span>${group.items.length}</span></h3>
        <ul class="release-list">
          ${group.items.map((item) => `
            <li class="release-item">
              <span class="release-module">${escapeHtml(item.module)}</span>
              <span class="release-text">${escapeHtml(item.text)}</span>
            </li>`).join("")}
        </ul>
      </section>`;
  }

  function updateChangelogDot() {
    const seen = readStorage(RELEASE_SEEN_KEY);
    const unseen = Boolean(seen) && seen !== APP_VERSION;
    elements.changelogDot.hidden = !unseen;
    elements.changelogButton.classList.toggle("has-unread", unseen);
  }

  function markReleaseSeen() {
    writeStorage(RELEASE_SEEN_KEY, APP_VERSION);
    writeStorage(RELEASE_POP_KEY, todayStamp());
    updateChangelogDot();
  }

  function openReleaseDialog() {
    const entry = CHANGELOG[0];
    if (!entry) return;
    const fixCount = entry.items.filter((item) => item.kind === "fix").length;
    elements.releaseTitle.textContent = entry.title;
    elements.releaseMeta.textContent = `v${entry.v} · ${formatReleaseDate(entry.date)}`;
    elements.releaseBody.innerHTML = releaseGroups(entry, { includeFixes: false })
      .map(releaseGroupHtml)
      .join("") + (fixCount ? `<p class="release-fold">另有 ${fixCount} 项修复，在完整日志里。</p>` : "");
    if (!elements.releaseDialog.open) elements.releaseDialog.showModal();
  }

  function openChangelogDialog() {
    if (elements.releaseDialog.open) elements.releaseDialog.close();
    elements.changelogVersion.textContent = `v${APP_VERSION}`;
    elements.changelogList.innerHTML = CHANGELOG.map((entry) => `
      <article class="changelog-entry">
        <header class="changelog-head">
          <h3>${escapeHtml(entry.title)}</h3>
          <p>v${entry.v} · ${formatReleaseDate(entry.date)}</p>
        </header>
        ${releaseGroups(entry).map(releaseGroupHtml).join("")}
      </article>
    `).join("") + `<p class="changelog-note">12 月之前的版本没有逐条记录。</p>`;
    if (!elements.changelogDialog.open) elements.changelogDialog.showModal();
    markReleaseSeen();
  }

  function maybeShowRelease() {
    const seen = readStorage(RELEASE_SEEN_KEY);
    // 第一次来的人没有「上次看到哪版」可对照，不弹也不亮红点，只把当前版本记成基线。
    if (!seen) {
      writeStorage(RELEASE_SEEN_KEY, APP_VERSION);
      updateChangelogDot();
      return;
    }
    updateChangelogDot();
    // 更新记录保留在更多菜单，打开网页时不打断当前任务。
  }

  function applyApiPreset(presetName) {
    const provider = providerInfo(presetName);
    elements.apiBaseUrl.value = provider.baseUrl;
    // 自定义接口保留用户已经填过的模型名，其余预设直接换成该平台的默认模型。
    elements.apiModel.value = presetName === "custom" ? "" : provider.model;
    syncApiPresetFields();
    fillRoleModelSelect(elements.meaningModelSelect, "meaning", presetName, elements.apiModel.value.trim());
    fillRoleModelSelect(elements.proofreadModelSelect, "proofread", presetName, elements.apiModel.value.trim());
    setApiTestStatus(`已切到 ${provider.label}，点「保存设置」后生效。`);
  }

  function syncApiPresetFields() {
    const presetName = elements.apiPreset.value;
    const provider = providerInfo(presetName);

    elements.apiBaseUrlGroup.hidden = false;
    elements.apiBaseUrl.placeholder = provider.baseUrl || "https://your-proxy.example.com/v1";
    elements.apiBaseUrlHint.innerHTML = provider.endpointHint;
    elements.apiKey.placeholder = provider.keyPlaceholder;

    // 模型输入框的下拉候选跟着平台走，换平台后旧平台的模型不会残留。
    elements.apiModelOptions.innerHTML = provider.models
      .map((model) => `<option value="${escapeHtml(model)}"></option>`)
      .join("");
    elements.apiModel.placeholder = provider.model || "模型名称";

    const link = elements.apiPlatformLink;
    if (provider.keyUrl) {
      link.hidden = false;
      link.href = provider.keyUrl;
      elements.apiPlatformTitle.textContent = provider.keyUrlTitle;
      elements.apiPlatformHint.textContent = provider.keyUrlHint;
    } else {
      link.hidden = true;
      link.removeAttribute("href");
    }

    const protocolText = provider.protocol === "anthropic" ? "Claude 原生" : "OpenAI 兼容";
    elements.apiProviderNote.innerHTML = `<span class="api-protocol-tag">${escapeHtml(protocolText)}</span><span class="api-provider-copy">${escapeHtml(provider.note)}</span>`;
    elements.apiAdvancedSummaryMeta.textContent = provider.keyUrl
      ? `${provider.label} · 密钥、地址、模型`
      : "自定义接口 · 地址、密钥、模型";
    updateKeyPrefixHint();
  }

  // 换预设时密钥框里的旧内容会留着，填错平台的密钥只会得到 401，所以先提醒一句。
  function updateKeyPrefixHint() {
    const provider = providerInfo(elements.apiPreset.value);
    const expected = API_KEY_PREFIXES[elements.apiPreset.value] || "";
    const value = elements.apiKey.value.trim();
    const mismatch = Boolean(value && expected && !value.startsWith(expected));
    elements.apiKeyHint.hidden = !mismatch;
    elements.apiKeyHint.textContent = mismatch
      ? `这串密钥不像 ${provider.label} 的：${provider.label} 的密钥以 ${expected} 开头，填错平台会直接报鉴权失败。`
      : "";
  }

  function readApiForm() {
    const preset = elements.apiPreset.value;
    const provider = providerInfo(preset);
    return {
      preset,
      baseUrl: elements.apiBaseUrl.value.trim() || provider.baseUrl,
      model: elements.apiModel.value.trim(),
      apiKey: elements.apiKey.value.trim(),
      saveKey: elements.apiSaveKey.checked,
      timeoutSec: Math.min(300, Math.max(15, Number(elements.apiTimeout.value) || 120)),
      batchSize: Math.min(20, Math.max(1, Number(elements.apiBatchSize.value) || 8)),
      roles: {
        meaning: {
          model: elements.meaningModelSelect.value.trim(),
          level: DETAIL_LEVELS[elements.meaningLevelSelect.value] ? elements.meaningLevelSelect.value : "standard"
        },
        proofread: {
          model: elements.proofreadModelSelect.value.trim(),
          level: DETAIL_LEVELS[elements.proofreadLevelSelect.value] ? elements.proofreadLevelSelect.value : "brief"
        }
      }
    };
  }

  function validateApiConfig(config) {
    if (!config.baseUrl) throw new Error("请填写 API 地址");
    if (!config.model) throw new Error("请填写模型名称");
    try {
      const url = new URL(config.baseUrl);
      if (!["https:", "http:"].includes(url.protocol)) throw new Error();
    } catch {
      throw new Error("API 地址格式不正确");
    }
  }

  function setApiTestStatus(message, type = "") {
    elements.apiTestStatus.textContent = message;
    elements.apiTestStatus.classList.toggle("is-success", type === "success");
    elements.apiTestStatus.classList.toggle("is-error", type === "error");
  }

  function formatMoney(currency, amount) {
    const value = Number(amount);
    if (!Number.isFinite(value)) return "—";
    const symbol = currency === "USD" ? "$" : "¥";
    return `${symbol}${value.toFixed(2)}`;
  }

  function renderConnectionCard() {
    const configured = isApiConfigured();
    const balance = state.apiBalance;
    const provider = providerLabel(state.api.preset);
    const info = providerInfo(state.api.preset);
    elements.connectionMark.textContent = info.mark || provider.slice(0, 1).toUpperCase();
    elements.connectionName.textContent = provider;
    elements.connectionMeta.textContent = configured
      ? `${state.api.model || "未命名模型"} · ${info.protocol === "anthropic" ? "Messages 协议" : "OpenAI 兼容"}`
      : "尚未配置接口，生成释义和校对都需要它";

    elements.connectionBalance.textContent = balance.status === "ok"
      ? formatMoney(balance.currency, balance.amount)
      : "—";

    let stateName = "ready";
    let stateText = "已配置";
    if (!configured) {
      stateName = "idle";
      stateText = "未连接";
    } else if (balance.status === "busy") {
      stateName = "busy";
      stateText = "查询中";
    } else if (balance.status === "error") {
      stateName = "error";
      stateText = "连接失败";
    } else if (balance.status === "unknown") {
      stateName = "ready";
      stateText = "已配置";
    } else if (balance.status === "ok") {
      stateName = "ok";
      stateText = "已连接";
    }
    elements.connectionState.dataset.state = stateName;
    elements.connectionStateText.textContent = stateText;

    if (!configured) {
      elements.connectionNote.textContent = "填入并保存 API 密钥后，这里会显示连接状态；DeepSeek 还会显示账户余额。";
    } else if (!info.balance) {
      elements.connectionNote.textContent = `${provider} 不提供余额查询，用量到 ${info.consoleName || "开发者后台"} 查看；点右上角刷新或「测试连接」可以确认密钥是否可用。`;
    } else if (balance.status === "busy") {
      elements.connectionNote.textContent = "正在向 DeepSeek 查询账户余额…";
    } else if (balance.status === "error" || balance.status === "unknown") {
      elements.connectionNote.textContent = balance.message;
    } else if (balance.status === "ok") {
      const parts = [];
      if (balance.granted) parts.push(`赠送额度 ${formatMoney(balance.currency, balance.granted)}`);
      if (balance.toppedUp) parts.push(`充值余额 ${formatMoney(balance.currency, balance.toppedUp)}`);
      elements.connectionNote.textContent = parts.length
        ? `${parts.join(" · ")}。余额在打开设置时刷新。`
        : "余额查询成功。余额在打开设置时刷新。";
    } else {
      elements.connectionNote.textContent = "点右上角的刷新按钮可以查询余额；余额不会自动轮询。";
    }
  }

  async function refreshConnection({ silent = false } = {}) {
    if (!isApiConfigured()) {
      state.apiBalance = { ...state.apiBalance, status: "idle", message: "" };
      renderConnectionCard();
      if (!silent) showToast("先填写并保存接口配置");
      return;
    }
    if (!providerInfo(state.api.preset).balance) {
      state.apiBalance = { ...state.apiBalance, status: "ready", message: "" };
      renderConnectionCard();
      if (!silent) {
        setApiTestStatus(`${providerLabel(state.api.preset)} 不提供余额查询，可以用「测试连接」确认密钥可用。`);
      }
      return;
    }

    state.apiBalance = { ...state.apiBalance, status: "busy", message: "" };
    renderConnectionCard();
    elements.refreshApiButton.classList.add("is-spinning");
    try {
      const response = await fetch("https://api.deepseek.com/user/balance", {
        headers: { Authorization: `Bearer ${state.api.apiKey}` }
      });
      if (!response.ok) {
        throw new Error(response.status === 401
          ? "密钥无效或已过期，请重新复制 API Key。"
          : `余额查询失败（HTTP ${response.status}）`);
      }
      const data = await response.json();
      const info = Array.isArray(data?.balance_infos) ? data.balance_infos[0] : null;
      if (!info) throw new Error("接口没有返回余额信息");
      state.apiBalance = {
        status: "ok",
        amount: info.total_balance,
        currency: info.currency || "CNY",
        granted: info.granted_balance,
        toppedUp: info.topped_up_balance,
        message: "",
        testedAt: Date.now()
      };
    } catch (error) {
      const raw = String(error?.message || "");
      const crossOrigin = error?.name === "TypeError" || /failed to fetch|networkerror|load failed/i.test(raw);
      state.apiBalance = {
        ...state.apiBalance,
        status: crossOrigin ? "unknown" : "error",
        amount: "",
        message: crossOrigin
          ? "浏览器无法直接查询余额（接口可能未开放跨域）。生成和校对不受影响，可以点「测试连接」确认密钥是否可用。"
          : formatApiError(error),
        testedAt: Date.now()
      };
      if (!silent) setApiTestStatus(state.apiBalance.message, "error");
    } finally {
      elements.refreshApiButton.classList.remove("is-spinning");
      renderConnectionCard();
    }
  }

  function saveApiSettings() {
    const config = readApiForm();
    try {
      validateApiConfig(config);
    } catch (error) {
      setApiTestStatus(error.message, "error");
      return;
    }

    state.api = config;
    saveApiConfig();
    updateApiUi();
    renderConnectionCard();
    setApiTestStatus(`${providerLabel(config.preset)} 设置已保存。`, "success");
    showToast(`${providerLabel(config.preset)} 设置已保存`);
    if (providerInfo(config.preset).balance) refreshConnection({ silent: true });
  }

  async function testApiConnection() {
    const config = readApiForm();
    try {
      validateApiConfig(config);
    } catch (error) {
      setApiTestStatus(error.message, "error");
      return;
    }
    if (config.preset !== "custom" && !config.apiKey) {
      setApiTestStatus(`${providerLabel(config.preset)} 需要填写 API 密钥。`, "error");
      return;
    }

    elements.testApiButton.disabled = true;
    elements.testApiButton.textContent = "测试中…";
    setApiTestStatus(`正在用 ${config.model} 连接…`);
    const started = performance.now();
    try {
      const reply = await requestChatCompletion({ ...config, timeoutSec: Math.min(30, config.timeoutSec) }, [
        { role: "system", content: "You are a connection test. Reply with only: OK" },
        { role: "user", content: "ping" }
      ], 12);
      if (!reply) throw new Error("接口返回了空内容");
      const seconds = (performance.now() - started) / 1000;
      setApiTestStatus(`连接成功 · ${config.model} · ${seconds < 1 ? Math.round(seconds * 1000) + "ms" : seconds.toFixed(1) + "s"}`, "success");
      if (config.apiKey === state.api.apiKey && config.preset === state.api.preset) {
        refreshConnection({ silent: true });
      }
    } catch (error) {
      setApiTestStatus(formatApiError(error), "error");
    } finally {
      elements.testApiButton.disabled = false;
      elements.testApiButton.textContent = "测试连接";
    }
  }

  function formatApiError(error) {
    const message = String(error?.message || "未知错误");
    if (error?.name === "AbortError") {
      return "请求超时。可以在设置里把「请求超时」调大，或减少每批单词数。";
    }
    if (/failed to fetch|networkerror|load failed/i.test(message)) {
      return "无法连接接口。请检查网络、API 地址，以及接口是否允许浏览器跨域调用。";
    }
    return message;
  }

  // 把统一格式的 messages 组装成该平台真正接受的请求。
  // OpenAI 兼容：system 留在 messages 里，用 Bearer 鉴权，max_tokens + temperature。
  // Claude：system 提到顶层，x-api-key + anthropic-version，且必须带 max_tokens；
  //         新版 Claude 的 thinking 与 temperature 会打架，所以干脆不带 temperature。
  function buildApiRequest(config, messages, maxTokens, stream = false) {
    const provider = providerInfo(config.preset);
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
        messages: turns.length ? turns : [{ role: "user", content: "ping" }],
        stream
      };
      if (systemText) body.system = systemText;
      return {
        endpoint: getMessagesEndpoint(config.baseUrl),
        headers: {
          "Content-Type": "application/json",
          "x-api-key": config.apiKey,
          "anthropic-version": "2023-06-01",
          // Claude 默认拒绝浏览器直连，必须显式声明才放行跨域请求。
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
        temperature: typeof config.temperature === "number" ? config.temperature : 0.2,
        max_tokens: maxTokens,
        stream
      }
    };
  }

  // GPT-5 之后的部分模型只认 max_completion_tokens，也不接受自定义 temperature。
  // 这里只在报错明确指向这两个参数时改请求体重试一次，不提前猜模型能力。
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
      if (data?.stop_reason === "refusal") throw new Error("模型拒绝了这次请求，请换个说法或换模型");
      const parts = Array.isArray(data?.content) ? data.content : [];
      const text = parts
        .filter((part) => part?.type === "text" && typeof part.text === "string")
        .map((part) => part.text)
        .join("")
        .trim();
      if (text) return text;
      if (data?.stop_reason === "max_tokens") {
        throw new Error("模型输出被 max_tokens 截断，试着把细致度调低或换更便宜的模型");
      }
      throw new Error("接口响应中没有找到模型输出");
    }
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === "string" && content.trim()) return content.trim();
    if (Array.isArray(content)) {
      const joined = content.map((part) => part?.text || "").join("").trim();
      if (joined) return joined;
    }
    const finish = data?.choices?.[0]?.finish_reason;
    if (finish === "length") throw new Error("模型输出被 max_tokens 截断，试着把细致度调低或换更便宜的模型");
    throw new Error("接口响应中没有找到模型输出");
  }

  async function requestChatCompletion(config, messages, maxTokens = 2000) {
    const protocol = apiProtocol(config);
    const controller = new AbortController();
    const timeoutMs = Math.min(300, Math.max(15, Number(config.timeoutSec) || 120)) * 1000;
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      let request = buildApiRequest(config, messages, maxTokens, false);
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

      // 429 和 5xx 是常态，不是配置错误：退避重试三次再报错。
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
    }
  }

  function parseModelJson(content) {
    const cleaned = String(content || "")
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const candidates = [cleaned];
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      candidates.push(cleaned.slice(firstBrace, lastBrace + 1));
    }
    for (const candidate of candidates) {
      try {
        return JSON.parse(candidate);
      } catch {
        // Try the next possible JSON fragment.
      }
    }
    throw new Error("模型没有返回有效 JSON，请重试或更换模型");
  }

  async function generateVocabularyDetails(config, words) {
    const level = config.level || DETAIL_LEVELS.standard;
    const system = `你是一名面向中文母语英语学习者的专业词典编辑。
请根据单词以及提供的阅读语境，判断最合适的词义，并生成学习卡片内容。

只返回合法 JSON，不要使用 Markdown 代码块，不要添加解释。格式必须是：
{"items":[
  {
    "term":"原单词",
    "phonetic":"IPA 音标，只写音标本身，不要斜杠或方括号",
    "meaning":"简洁中文释义，含词性",
    "example":"自然、实用的英文例句，必须包含该词或其正确词形",
    "exampleZh":"英文例句的准确自然中文翻译"
  }
]}

要求：
1. 每个输入单词都必须返回，term 与输入保持相同。
2. 优先结合 context 判断词义，不要凭空添加与语境冲突的含义。
3. 释义面向中文学习者，简洁明确，不要写成长篇词典。
4. 例句难度适中，不要重复 context 原句。
5. phonetic 用通用 IPA，重音符号写在重读音节前，例如 rɪˈzɪliənt。
6. 本次细致度为「${level.label}」：${level.meaning}`;

    const user = JSON.stringify({
      words: words.map((word) => ({
        term: word.term,
        context: word.context || ""
      }))
    });
    const content = await requestChatCompletion({
      ...config,
      temperature: level.temperature
    }, [
      { role: "system", content: system },
      { role: "user", content: user }
    ], Math.max(900, Math.round(words.length * 300 * level.tokenScale)));
    const parsed = parseModelJson(content);
    if (!Array.isArray(parsed.items)) throw new Error("模型返回的数据缺少 items 数组");
    return parsed.items;
  }

  function applyGeneratedDetails(target, details) {
    if (!details || typeof details !== "object") return false;
    const meaning = String(details.meaning || "").trim();
    const phonetic = normalizePhonetic(details.phonetic);
    const example = String(details.example || "").trim();
    const exampleZh = String(details.exampleZh || "").trim();
    if (!meaning && !example && !exampleZh && !phonetic) return false;
    if (phonetic && !target.phonetic) target.phonetic = phonetic;
    if (meaning) target.meaning = meaning;
    if (example) target.example = example;
    if (exampleZh) target.exampleZh = exampleZh;
    return true;
  }

  async function aiEnrichSelectedCandidates() {
    if (state.aiBusy) return;
    const selected = state.candidates.filter((candidate) => candidate.selected);
    if (!selected.length) return;
    if (!isApiConfigured()) {
      openApiDialog();
      showToast("先配置 AI 接口，再生成释义和例句");
      return;
    }

    state.aiBusy = true;
    updateCandidateSummary();
    elements.generateCandidatesAIButton.textContent = "生成中…";
    elements.candidateAiStatus.textContent = `正在生成 ${selected.length} 个单词…`;
    let completed = 0;

    try {
      const batchSize = Math.min(20, Math.max(1, state.api.batchSize || 8));
      for (let index = 0; index < selected.length; index += batchSize) {
        const batch = selected.slice(index, index + batchSize);
        elements.candidateAiStatus.textContent = `正在生成 ${Math.min(index + batch.length, selected.length)} / ${selected.length}…`;
        const items = await generateVocabularyDetails(resolveTaskConfig("meaning"), batch);
        const byTerm = new Map(
          items.map((item) => [String(item.term || "").trim().toLowerCase(), item])
        );
        for (const candidate of batch) {
          if (applyGeneratedDetails(candidate, byTerm.get(candidate.key))) completed += 1;
        }
        renderCandidates();
      }
      elements.candidateAiStatus.textContent = `已生成 ${completed} 个单词，请检查后加入词库。`;
      showToast("AI 释义和例句已生成");
    } catch (error) {
      elements.candidateAiStatus.textContent = "生成失败，可以重试或手动填写。";
      showToast(formatApiError(error));
    } finally {
      state.aiBusy = false;
      elements.generateCandidatesAIButton.disabled = false;
      elements.generateCandidatesAIButton.textContent = "生成所选单词";
      updateCandidateSummary();
    }
  }

  async function aiEnrichWord(word) {
    if (!isApiConfigured()) {
      openApiDialog();
      showToast("先配置 AI 接口，再生成释义和例句");
      return;
    }
    if (state.generatingWordIds.has(word.id)) return;

    state.generatingWordIds.add(word.id);
    renderStudy();
    showToast(`正在为“${word.term}”生成释义和例句`);
    try {
      const items = await generateVocabularyDetails(resolveTaskConfig("meaning"), [word]);
      const details = items.find(
        (item) => String(item.term || "").trim().toLowerCase() === word.term.toLowerCase()
      ) || items[0];
      const target = getWordById(word.id);
      if (!target || !applyGeneratedDetails(target, details)) {
        throw new Error("模型没有返回可用的单词内容");
      }
      saveWords();
      showToast(`“${word.term}”已生成释义和例句`);
    } catch (error) {
      showToast(formatApiError(error));
    } finally {
      state.generatingWordIds.delete(word.id);
      if (state.currentView === "study") renderStudy();
    }
  }

  async function addSelectedCandidates() {
    const selected = state.candidates.filter((candidate) => candidate.selected);
    if (!selected.length) return;

    // 候选区还在自动补释义时入库：先松手，别再往已经看不见的列表上写。
    // 入库后缺的那部分由 hydrateMissingMeanings 接手补，不会漏。
    state.meaningFill = null;

    // 「这批词归到哪个分类」在挑词的标题栏上选一次，整批一起入库。
    const category = ensureCategory(state.candidateCategory);
    const now = Date.now();
    const newWords = selected.map((candidate, index) => normalizeWord({
      id: makeId(),
      term: candidate.term,
      phonetic: candidate.phonetic || "",
      meaning: candidate.meaning || BUILT_IN_MEANINGS[candidate.key] || "",
      context: candidate.context,
      contexts:candidate.contexts,
      example: candidate.example || "",
      exampleZh: candidate.exampleZh || "",
      // 视频来的候选各自带来源（哪一集、第几分钟），粘贴文本那批共用一个。
      source: candidate.source || state.candidateSource,
      category,
      status: "active",
      createdAt: new Date(now + index).toISOString()
    }));

    const results=newWords.map(w=>learn.store(state.words,w));
    elements.addCandidatesButton.disabled=true;
    if(!await saveWords()) {updateCandidateSummary();return;}
    if(state.videoSelection){
      const accepted=new Set(selected.map(c=>c.key));
      const resolved=state.videoSelection.filter(item=>accepted.has(normalizeBookTerm(item.term)));
      await changePending(resolved).catch(()=>showToast("词卡已保存，待选区未清除，可重新核对。"));
      state.videoSelection=null;
    }
    state.candidates = [];
    state.review.issues = [];
    state.extractStats = null;
    elements.candidateSection.hidden = true;
    updateProofreadBar("");
    elements.importText.value = "";
    renderAll();
    setView("study");
    const added=results.filter(x=>x.kind==="new").length;
    const attached=results.filter(x=>x.kind==="attached" || x.kind==="updated").length;
    showToast(`新增 ${added} 个词${attached?" · 更新 "+attached+" 个旧词":""}${category?" · "+category:""}`);
    hydrateMissingMeanings(results.map(x=>x.word).filter(w=>w.status!=="deleted"));
  }

  /* ---------------- 视频取词：扩展把词递过来 ---------------- */

  function loadVideoPending() {
    try {
      const parsed = JSON.parse(localStorage.getItem(VIDEO_CAPTURE_KEY) || "[]");
      return Array.isArray(parsed)
        ? parsed.filter((item) => item && typeof item.term === "string" && item.term.trim())
        : [];
    } catch (error) {
      return [];
    }
  }


  function loadVideoSeen() {
    try {
      const parsed = JSON.parse(localStorage.getItem(VIDEO_SEEN_KEY) || "[]");
      return Array.isArray(parsed) ? parsed.filter((key) => typeof key === "string") : [];
    } catch (error) {
      return [];
    }
  }


  function videoItemKey(item) {
    if (item.kind === "selection") {
      return `sel|${normalizeBookTerm(item.term)}|${item.pageUrl || item.source}|${normalizeBookTerm(item.sentence).slice(0, 80)}`;
    }
    return `${normalizeBookTerm(item.term)}|${item.videoId || ""}|${Math.round(Number(item.at) || 0)}`;
  }

  function videoClock(seconds) {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const rest = total % 60;
    const pad = (value) => String(value).padStart(2, "0");
    return hours ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${pad(minutes)}:${pad(rest)}`;
  }

  // 来源写成「字幕 · YouTube/视频ID · 03:12」：视频和秒数都在里面，
  // 想回跳时拼回 watch?v=…&t=181 就够，不用给词对象加新字段。
  function videoSourceLabel(item) {
    const where = [item.site, item.videoId].filter(Boolean).join("/") || "视频";
    return item.at ? `字幕 · ${where} · ${videoClock(item.at)}` : `字幕 · ${where}`;
  }

  function sanitizeVideoItem(raw) {
    if (!raw || typeof raw !== "object") return null;
    // 划词（扩展在普通网页上选的词）走同一条投递通道，但字段和来源都不一样
    if (raw.kind === "selection") return sanitizeSelectionItem(raw);
    const term = String(raw.term || "").trim().replace(/\s+/g, " ");
    if (!VIDEO_TERM_RE.test(term)) return null;
    const at = Number(raw.at);
    return {
      id: String(raw.id || makeId()).slice(0, 64),
      term,
      sentence: String(raw.sentence || "").replace(/\s+/g, " ").trim().slice(0, 240),
      site: String(raw.site || "").trim().slice(0, 40),
      videoId: String(raw.videoId || "").trim().slice(0, 48),
      at: Number.isFinite(at) && at > 0 ? Math.round(at) : 0,
      mode: raw.mode === "scan" ? "scan" : "click",
      // 整集扫词时同一个词可能出现很多次，次数是「值不值得收」最有用的信号。
      count: Number.isFinite(raw.count) && raw.count > 1 ? Math.min(Math.round(raw.count), 999) : 1
    };
  }

  // 划词条目：{ kind:"selection", term, sentence, meaning, source:"划词 · 站点名", pageUrl }
  // 来源必须带「划词 · 」前缀（没有就补上），生词卡按来源分组时才能和视频、词书分开。
  function sanitizeSelectionItem(raw) {
    const term = String(raw.term || "").trim().replace(/\s+/g, " ");
    if (!SELECTION_TERM_RE.test(term)) return null;
    const site = String(raw.site || "").trim().slice(0, 60);
    let source = String(raw.source || "").trim().slice(0, 80);
    if (!source) source = site ? `划词 · ${site}` : "划词 · 网页";
    if (!/^划词/.test(source)) source = `划词 · ${source.replace(/^·\s*/, "")}`;
    return {
      id: String(raw.id || makeId()).slice(0, 64),
      kind: "selection",
      term,
      sentence: String(raw.sentence || "").replace(/\s+/g, " ").trim().slice(0, 240),
      meaning: String(raw.meaning || "").replace(/\s+/g, " ").trim().slice(0, 120),
      source,
      pageUrl: String(raw.pageUrl || "").trim().slice(0, 500)
    };
  }

  // 词形还原：只用来判断「是不是同一个词」，规则比扩展那份更保守——
  // 宁可漏判（多收一个），也不能把两个不同的词并成一个。
  // 返回候选原形：used → ["us", "use"]，由调用方看哪个真的在库里。
  function videoLemmaCandidates(term) {
    let w = normalizeBookTerm(term).replace(/'s$/, "");
    if (!w) return [];
    const IRREGULAR = {
      am: "be", is: "be", are: "be", was: "be", were: "be", been: "be", being: "be",
      has: "have", had: "have", having: "have", does: "do", did: "do", done: "do",
      goes: "go", went: "go", gone: "go", says: "say", said: "say",
      makes: "make", made: "make", takes: "take", took: "take", taken: "take",
      children: "child", men: "man", women: "woman", people: "person",
      feet: "foot", teeth: "tooth", mice: "mouse", data: "datum"
    };
    if (IRREGULAR[w]) return [IRREGULAR[w]];
    if (w.length <= 3) return [w];
    if (/ing$/.test(w) && w.length > 4) {
      const base = w.slice(0, -3);
      if (/([b-df-hj-np-tv-z])\1$/.test(base) && base.length > 3) return [base.slice(0, -1)];
      return [base, base + "e"];
    }
    if (/ied$/.test(w)) return [w.slice(0, -3) + "y"];
    if (/ed$/.test(w) && w.length > 3 && !/eed$/.test(w)) {
      const base = w.slice(0, -2);
      if (/([b-df-hj-np-tv-z])\1$/.test(base) && base.length > 3) return [base.slice(0, -1)];
      return [base, base + "e"];
    }
    if (/ies$/.test(w) && w.length > 4) return [w.slice(0, -3) + "y"];
    if (/(ss|us|is)$/.test(w)) return [w];
    if (/(ches|shes|sses|xes|zes)$/.test(w)) return [w.slice(0, -2)];
    // 医学词里大量希腊式复数：diagnoses / analyses / prognoses / crises，
    // 单数不是简单去掉 s，而是 es → is。这条只加候选，命中还得库里真有。
    if (/[^aeiou]es$/.test(w) && w.length > 5) {
      const stem = w.slice(0, -2);
      return [w.slice(0, -1), stem, stem + "is"];
    }
    if (/s$/.test(w) && w.length > 4) return [w.slice(0, -1)];
    return [w];
  }

  // 词库原形索引：studies 也要能命中 study。词库一变就作废重算。
  // 两趟走：先铺精确词（study 命中 study），再补原形（studies 也能命中 study），
  // 这样「库里既有 study 又有 studies」时，精确的那个不会被原形抢走。
  function libraryLemmaIndex() {
    if (lemmaIndexCache) return lemmaIndexCache;
    const index = new Map();
    const exact = [];
    state.words.forEach((word) => {
      const key = normalizeBookTerm(word.term);
      if (!key) return;
      if (index.has(key)) return;
      index.set(key, word);
      exact.push(key);
    });
    exact.forEach((key) => {
      videoLemmaCandidates(key).forEach((lemma) => {
        if (lemma && !index.has(lemma)) index.set(lemma, index.get(key));
      });
    });
    lemmaIndexCache = index;
    return index;
  }

  // 双向匹配：词库侧展开成原形（库里是 studies、来的是 study 也能命中），
  // 来的词也展开成原形（库里是 study、来的是 studies 也能命中）。
  function findVideoDuplicate(term) {
    const index = libraryLemmaIndex();
    const key = normalizeBookTerm(term);
    if (!key) return null;
    const direct = index.get(key);
    if (direct) return direct;
    const candidates = videoLemmaCandidates(term);
    for (let i = 0; i < candidates.length; i += 1) {
      const hit = index.get(candidates[i]);
      if (hit) return hit;
    }
    return null;
  }

  // 先在事务中记下已收的词或候选，再向扩展确认相应 ID。写失败时扩展仍保留原任务。
  async function ingestVideoItems(rawItems,options={}) {
    const list=Array.isArray(rawItems) ? rawItems.slice(0,VIDEO_MAX_ITEMS) : [];
    const empty={added:[],queued:[],skipped:[]};
    if(!list.length || !lib.active) return empty;
    await refreshWords();
    const {ack,inserted,selectionAdded=0}=await lib.change((words,tx,record)=>{
      const ack={added:[],queued:[],skipped:[]},inserted=[];
      const seen=new Set(record.seen || loadVideoSeen()),pending=[...(record.pending || loadVideoPending())];
      const exact=new Map(words.map(w=>[normalizeBookTerm(w.term),w]));
      const lemmas=new Map(exact);
      for (const [key,word] of exact) for(const lemma of videoLemmaCandidates(key)) if(!lemmas.has(lemma)) lemmas.set(lemma,word);
      let changed=false, selectionAdded=0;
      for (const raw of list) {
        const item=sanitizeVideoItem(raw);
        if(!item){ack.skipped.push({id:String(raw?.id || ""),reason:"invalid"});continue;}
        const token=videoItemKey(item), key=normalizeBookTerm(item.term),reply={id:item.id,term:item.term};
        const duplicate=lemmas.get(key) || videoLemmaCandidates(key).map(x=>lemmas.get(x)).find(Boolean);
        if(item.kind==="selection") {
          // 扩展里点的是「添加到生词卡」：直接入库，不进视频那种待选区，也不记 seen
          // （用户删掉这个词之后，在同一句里再划一次还能收回来）。
          if(duplicate?.status==="deleted") {ack.skipped.push({...reply,reason:"removed"});continue;}
          const ctx=learn.clip({text:item.sentence,meaning:item.meaning,source:item.source,surface:item.term,createdAt:new Date().toISOString()});
          if(duplicate) {
            if(ctx && learn.append(duplicate,ctx)!=="same"){
              duplicate.updatedAt=lib.dateAfter(duplicate);changed=true;ack.added.push(reply);selectionAdded+=1;
            } else ack.skipped.push({...reply,reason:"known"});
          } else {
            const word=normalizeWord({id:makeId(),term:item.term,meaning:item.meaning,context:item.sentence,contexts:ctx?[ctx]:[],source:item.source,
              category:SELECTION_CATEGORY,status:"active",createdAt:new Date().toISOString()});
            words.push(word);lemmas.set(key,word);inserted.push(word.id);changed=true;
            ack.added.push(reply);selectionAdded+=1;
          }
          continue;
        }
        if(seen.has(token)) {ack.skipped.push({...reply,reason:"dup"});continue;}
        if(duplicate?.status==="deleted") {ack.skipped.push({...reply,reason:"removed"});continue;}
        if(item.mode==="click" || options.auto===true) {
          const source=videoSourceLabel(item);
          const ctx=learn.clip({...item,text:item.sentence,surface:item.term,source,createdAt:new Date().toISOString()});
          if(duplicate) {
            if(ctx && learn.append(duplicate,ctx)!=="same"){
              duplicate.updatedAt=lib.dateAfter(duplicate);changed=true;ack.added.push(reply);
            } else ack.skipped.push({...reply,reason:"known"});
          } else {
            const word=normalizeWord({id:makeId(),term:item.term,context:item.sentence,contexts:ctx?[ctx]:[],source,
              category:VIDEO_CATEGORY,status:"active",createdAt:new Date().toISOString()});
            words.push(word);lemmas.set(key,word);inserted.push(word.id);changed=true;
            ack.added.push(reply);
          }
        } else {
          const same=pending.find(old=>videoItemKey(old)===token);
          if(same) ack.skipped.push({...reply,reason:"dup"});
          else {pending.push(item);ack.queued.push(reply);}
        }
        seen.add(token);
      }
      return {words,pending,seen:[...seen].slice(-VIDEO_SEEN_LIMIT),queueOnly:!changed,ack,inserted,selectionAdded};
    },{origin:"video"});
    if(ack.added.length) {
      const selectionCount=Math.min(selectionAdded,ack.added.length), videoCount=ack.added.length-selectionCount;
      if(videoCount) ensureCategory(VIDEO_CATEGORY);
      if(selectionCount) ensureCategory(SELECTION_CATEGORY);
      const fresh=inserted.map(getWordById).filter(Boolean);
      hydrateMissingMeanings(fresh);
      if(videoCount && selectionCount) showToast(`已收 ${videoCount} 条视频原句 · ${selectionCount} 条划词`);
      else if(selectionCount) showToast(`已收 ${selectionCount} 条划词`);
      else showToast(`已收 ${videoCount} 条视频原句`);
    }
    return ack;
  }
  async function changePending(items,undo=false) {
    const keys=new Set(items.map(videoItemKey));
    return lib.change((words,tx,record)=>{
      const list=record.pending || loadVideoPending();
      const rest=list.filter(item=>!keys.has(videoItemKey(item)));
      return {words,pending:undo?[...items,...rest]:rest,queueOnly:true};
    },{origin:"video"});
  }

  function renderVideoCaptureBar() {
    if (!elements.videoCaptureBar) return;
    const count = state.videoPending.length;
    elements.videoCaptureBar.hidden = count === 0;
    if (!count) return;
    elements.videoCaptureText.textContent = `从视频收到 ${count} 个词，还没入库`;
  }

  // 引导条的判据只看两件事：关没关过、库里有没有「看视频」的词。
  // 已经攒着待处理的词时也让开——那说明扩展装好了，再劝一遍很傻。
  function videoGuideWanted() {
    try {
      if (localStorage.getItem(VIDEO_GUIDE_KEY) === "dismissed") return false;
    } catch {
      return false;
    }
    if (state.videoPending.length) return false;
    return !state.words.some((word) => word.category === VIDEO_CATEGORY);
  }

  function renderVideoGuideBar() {
    if (!elements.videoGuideBar) return;
    elements.videoGuideBar.hidden = !videoGuideWanted();
  }

  function dismissVideoGuide() {
    try { localStorage.setItem(VIDEO_GUIDE_KEY, "dismissed"); } catch { /* 忽略 */ }
    if (elements.videoGuideBar) elements.videoGuideBar.hidden = true;
  }

  function openVideoGuideDialog() {
    if (!elements.videoGuideDialog) return;
    if (typeof elements.videoGuideDialog.showModal === "function") elements.videoGuideDialog.showModal();
    else elements.videoGuideDialog.setAttribute("open", "");
  }

  function closeVideoGuideDialog() {
    if (elements.videoGuideDialog && elements.videoGuideDialog.open) elements.videoGuideDialog.close();
  }

  // zip 大小写在这里而不是写死：包一换就跟着变，省得文案和文件对不上。
  function reportVideoGuideSize(size) {
    if (!elements.videoGuideSize) return;
    const kb = Math.round(Number(size) / 1024);
    elements.videoGuideSize.textContent = kb > 0 ? `压缩包 .zip · 约 ${kb} KB` : "压缩包 .zip";
  }

  function openVideoPending() {
    const items = state.videoPending.slice();
    if (!items.length) return;
    state.videoSelection=items;
    showVideoCandidates(items);
  }

  async function discardVideoPending(){
    const items=state.videoPending.slice();
    if(!items.length) return;
    try {
      await changePending(items);
      showToast(`已丢弃 ${items.length} 个词`,"撤销",()=>changePending(items,true).catch(()=>showToast("未能恢复，请重试")),8000);
    } catch {showToast("没有丢弃，请重试。");}
  }

  function showVideoCandidates(items) {
    // 同一个词在不同时间点出现多次，进候选区只留一条，次数记在 count 上。
    const merged = new Map();
    items.forEach((item) => {
      const key = normalizeBookTerm(item.term);
      const c=learn.clip({...item,text:item.sentence,surface:item.term,source:videoSourceLabel(item),createdAt:new Date().toISOString()});
      const existing = merged.get(key);
      if (existing) {
        if(c) existing.contexts.push(c);
        existing.count += item.count || 1;
        return;
      }
      merged.set(key, {
        key,
        term: item.term,
        meaning: "",
        phonetic: "",
        contexts:c?[c]:[],
        context: item.sentence,
        example: "",
        exampleZh: "",
        selected: true,
        count: item.count || 1,
        source: videoSourceLabel(item),
        origin: [item.site || "视频", item.at ? videoClock(item.at) : ""].filter(Boolean).join(" · ")
      });
    });

    const category = ensureCategory(VIDEO_CATEGORY);
    state.meaningFill = null;
    state.review.issues = [];
    state.skipOpen = false;
    state.candidates = [...merged.values()];
    state.candidateSource = `字幕 · ${items[0]?.site || "视频"}`;
    state.candidateCategory = category;
    state.extractStats = {
      origin: "video",
      identified: items.length,
      chars: 0,
      skipped: 0,
      skippedTerms: [],
      overLimit: 0
    };
    refreshCategorySelect(elements.candidateCategory, state.candidateCategory);
    renderCandidates();
    elements.candidateSection.hidden = false;
    // 直接切，不走过渡：这个面板可能是在后台标签页里被点开的（视频那边送来一批词），
    // 过场动画在后台会被挂起，页面上就成了「点了没反应」。
    setView("import", { instant: true });
    requestAnimationFrame(() => {
      elements.candidateSection.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  // 扩展拿这个查「哪些词已经在卡里」，用来把字幕里已收的词标灰。
  // 走的是和入库同一套词形匹配：字幕里的 running 也能认出卡里的 run。
  function lookupVideoTerms(data) {
    const terms = Array.isArray(data.terms) ? data.terms.slice(0, 800) : [];
    const known = {};
    terms.forEach((raw) => {
      const term = String(raw || "").trim();
      if (!term || known[term]) return;
      const word = findVideoDuplicate(term);
      if (word) known[term] = word.status;
    });
    return known;
  }

  function replyToVideoBridge(event, payload) {
    try {
      (event.source || window).postMessage({ channel: "cizhe", v: 1, ...payload }, "*");
    } catch (error) {
      // 扩展那一侧已经走掉（关标签页）就没人接，静默。
    }
  }

  // ---------- 划词翻译（主站 v64）：选中英文词/短语 → 就地弹译文 → 一键进生词卡 ----------
  // 触发与浮层在 vendor/selection-translate.js（阅读器和扩展用同一套思路）；
  // 这里只回答三件事：怎么查（translateWord：内置释义 → 本机词表 → 用户开过才查 MyMemory）、
  // 库里有没有（和视频取词共用 findVideoDuplicate，词形还原一致）、怎么存（saveWords 这一条写库路）。
  const SELECTION_SOURCE = "划词 · 网页";

  function selectionHost() {
    return {
      root: document.body,
      source: SELECTION_SOURCE,
      sourceLabels: { builtin: "内置释义", local: "本机词表", online: "联网 · MyMemory" },
      ignore(node) {
        // 输入框、弹窗、引导层、提示条里划词不弹：那里本来就有自己的按钮和选区用途
        return Boolean(node.closest && node.closest(
          "input, textarea, select, [contenteditable='true'], dialog, [role='dialog'], .edit-dialog,"
          + " .cz-tour-card, .cz-tour-blocker, #videoCaptureBar, #videoGuideBar, .toast"
        ));
      },
      missNote() {
        return onlineMeanings()
          ? "本机词表没收录，联网也没查到"
          : "本机词表没收录 · 可先收下，稍后在生词卡里补释义";
      },
      lookup: (term) => translateWord(term),
      exists(term) {
        const word = findVideoDuplicate(term);
        if (!word) return null;
        return { status: word.status === "deleted" ? "deleted" : word.status === "known" ? "known" : "active" };
      },
      add: addSelectionWord,
      onOpen() { setView("study"); }
    };
  }

  function installSelectionTranslate() {
    if (!window.CizheSelection) return;
    window.CizheSelection.mount(selectionHost());
  }

  // 把划词收到的词写进词库。返回 { added, merged?, restored?, reason? } 给浮层改按钮文案。
  async function addSelectionWord({ term, meaning, context, source }) {
    await refreshWords();
    const now = new Date().toISOString();
    const existing = findVideoDuplicate(term);
    if (existing) {
      if (existing.status === "deleted" || existing.status === "known") {
        existing.status = "active";
        existing.statusChangedAt = existing.updatedAt = lib.dateAfter(existing);
        if (!existing.meaning && meaning) existing.meaning = meaning;
        if (!await saveWords()) return { added: false, reason: "error" };
        return { added: true, restored: true, word: existing };
      }
      const ctx = learn.clip({ text: context, meaning, source, surface: term, createdAt: now });
      const action = ctx ? learn.append(existing, ctx) : "same";
      if (action === "same") return { added: false, reason: "known", word: existing };
      existing.updatedAt = lib.dateAfter(existing);
      if (!existing.meaning && meaning) existing.meaning = meaning;
      if (!await saveWords()) return { added: false, reason: "error" };
      return { added: true, merged: true, word: existing };
    }
    const ctx = learn.clip({ text: context, meaning, source, surface: term, createdAt: now });
    const word = normalizeWord({
      id: makeId(),
      term,
      meaning: meaning || "",
      context: context || "",
      contexts: ctx ? [ctx] : [],
      source,
      category: ensureCategory("划词"),
      status: "active",
      createdAt: now
    });
    state.words.push(word);
    if (!await saveWords()) return { added: false, reason: "error" };
    return { added: true, word };
  }

  // 扩展与站点之间只走 window.postMessage：不需要后端，也不跨域。
  // 只认本窗口，别的站点嵌进来的 iframe 摸不到这条通道。
  function installVideoBridge() {
    window.addEventListener("message",async event=>{
      if (event.source !== window) return;
      const data = event.data;
      if (!data || data.channel !== "cizhe" || data.v !== 1) return;
      if (data.type === "ping") {
        // requestId 必须原样回：扩展靠它配对，漏了就只能等到超时。
        replyToVideoBridge(event, {
          type: "pong",
          requestId: String(data.requestId || ""),
          ready: true,
          pending: state.videoPending.length
        });
        return;
      }
      if (data.type === "ingest") {
        let result;
        try {result=await ingestVideoItems(data.items,{auto:data.auto===true});}
        catch {result={added:[],queued:[],skipped:[]};showToast("视频词没有保存，请保留扩展中的待办并重试。");}
        replyToVideoBridge(event, {
          type: "ingest-ack",
          requestId: String(data.requestId || ""),
          added: result.added,
          queued: result.queued,
          skipped: result.skipped
        });
        return;
      }
      if (data.type === "lookup") {
        replyToVideoBridge(event, {
          type: "lookup-result",
          requestId: String(data.requestId || ""),
          known: lookupVideoTerms(data)
        });
      }
    });
  }

  async function hydrateMissingMeanings(words) {
    const missing = words.filter((word) => !word.meaning);
    if (!missing.length) return;

    // 入库后这批词还要补释义。串行地一个个等（原来就是）88 个词要一两分钟，
    // 而且中途切页会一直挂着；这里和候选补全用同一套：3 并发、撞限流就停。
    let cursor = 0;
    let filled = 0;
    let limited = false;
    const worker = async () => {
      while (cursor < missing.length && !limited) {
        const word = missing[cursor++];
        const { text: meaning, limited: throttled } = await translateWord(word.term);
        if (throttled) {
          limited = true;
          break;
        }
        if (!meaning) continue;
        const target = getWordById(word.id);
        if (!target || target.meaning) continue;
        target.meaning = meaning;
        filled += 1;
      }
    };
    await Promise.all(Array.from({ length: Math.min(MEANING_FILL_WORKERS, missing.length) }, worker));

    if (filled) {
      if(!await saveWords()) return;
      if(state.currentView==="study") renderStudy();
      updateCounts();
      showToast(
        limited
          ? `已自动补充 ${filled} 个中文释义，翻译接口被限流，剩下的可稍后再试`
          : `已自动补充 ${filled} 个中文释义，可点卡片右上角修改`
      );
    }
  }

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractLoadPromise) return tesseractLoadPromise;

    tesseractLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = OCR_SCRIPT_URL;
      script.async = true;
      script.onload = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error("OCR 引擎加载失败"));
      script.onerror=()=>{script.remove();reject(new Error("无法下载 OCR 引擎，请检查网络"));};
      document.head.appendChild(script);
    }).catch(error=>{tesseractLoadPromise=null;throw error;});
    return tesseractLoadPromise;
  }

  function clampNumber(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function syncOcrLang() {
    const langKey = OCR_LANGS[state.settings.ocrLang] ? state.settings.ocrLang : "eng";
    state.settings.ocrLang = langKey;
    elements.ocrLangControl.querySelectorAll("[data-ocr-lang]").forEach((button) => {
      const active = button.dataset.ocrLang === langKey;
      button.classList.toggle("is-selected", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    elements.ocrLangNote.textContent = OCR_LANGS[langKey].note;
    elements.cropConfirmButton.textContent = langKey === "eng" ? "识别这块区域" : `识别这块区域（${OCR_LANGS[langKey].label}）`;
  }

  function applyOcrLang(lang) {
    if (!OCR_LANGS[lang]) return;
    state.settings.ocrLang = lang;
    saveSettings();
    syncOcrLang();
  }

  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("这张图片打不开，换一张试试"));
      };
      image.src = url;
    });
  }

  // 分栏识别要按像素位置切图，所以先把照片铺成 canvas；太大就压到 OCR 能接受的尺寸。
  async function buildOcrCanvas(file) {
    try {
      const image = await loadImageFile(file);
      const srcW = image.naturalWidth || image.width;
      const srcH = image.naturalHeight || image.height;
      if (!srcW || !srcH) return null;
      const scale = Math.min(1, CROP_MAX_SIDE / Math.max(srcW, srcH));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(srcW * scale));
      canvas.height = Math.max(1, Math.round(srcH * scale));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas;
    } catch (error) {
      return null;
    }
  }

  async function openCropEditor(file) {
    if (!file) return;
    if (!file.type || !file.type.startsWith("image/")) {
      showToast("请选择一张图片");
      return;
    }
    if (state.ocrRunning) return;

    let image;
    try {
      image = await loadImageFile(file);
    } catch (error) {
      showToast(error.message || "这张图片打不开");
      return;
    }

    state.crop = {
      file,
      image,
      rotation: 0,
      mode: "rect",
      quad: null,
      rect: { x: 0, y: 0, w: 1, h: 1 },
      work: null
    };
    buildCropWorkCanvas();
    syncCropMode();
    layoutCropBox();
    if (!elements.cropDialog.open) elements.cropDialog.showModal();
    requestAnimationFrame(() => {
      fitCropCanvas();
      layoutCropBox();
    });
  }

  function buildCropWorkCanvas() {
    const crop = state.crop;
    if (!crop) return;
    const { image, rotation } = crop;
    const srcW = image.naturalWidth || image.width;
    const srcH = image.naturalHeight || image.height;
    if (!srcW || !srcH) return;

    const swap = rotation % 180 !== 0;
    const outW = swap ? srcH : srcW;
    const outH = swap ? srcW : srcH;
    const scale = Math.min(1, CROP_MAX_SIDE / Math.max(outW, outH));

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(outW * scale));
    canvas.height = Math.max(1, Math.round(outH * scale));

    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(image, (-srcW * scale) / 2, (-srcH * scale) / 2, srcW * scale, srcH * scale);
    crop.work = canvas;
  }

  function fitCropCanvas() {
    const crop = state.crop;
    if (!crop || !crop.work) return;
    const canvas = elements.cropCanvas;
    const host = elements.cropStage.parentElement;
    const hostStyle = window.getComputedStyle(host);
    const hostPadding = parseFloat(hostStyle.paddingLeft || "0") + parseFloat(hostStyle.paddingRight || "0");
    const maxWidth = Math.max(160, host.clientWidth - hostPadding - 26);

    const paint = (budget) => {
      const scale = Math.min(maxWidth / crop.work.width, budget / crop.work.height);
      const width = Math.max(1, Math.round(crop.work.width * scale));
      const height = Math.max(1, Math.round(crop.work.height * scale));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(crop.work, 0, 0, canvas.width, canvas.height);
    };

    paint(Math.max(200, Math.min(window.innerHeight - 300, 560)));

    const dialog = elements.cropDialog;
    if (!dialog.open) return;
    const stageHeight = elements.cropStage.getBoundingClientRect().height;
    if (stageHeight > 0) {
      const chrome = dialog.scrollHeight - stageHeight;
      paint(Math.max(150, dialog.clientHeight - chrome - 24));
    }
  }

  // 四角模式的数据就是四个归一化点，顺序固定为 左上 / 右上 / 右下 / 左下。
  // 打字顺序固定住，后面旋转、求单应矩阵、判凸都不用再猜顺序。
  const QUAD_FULL = Object.freeze([
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 }
  ]);

  const CROP_HINTS = {
    rect: "拖动四角调整范围，按住框内可以整体移动。只识别框内的文字；不框选就是整张识别。",
    quad: "把四个圆点拖到页面的四个角，斜着拍、带透视的页面会被拉正。只识别四个点围出的部分。"
  };

  function quadFromRect(rect) {
    return [
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.w, y: rect.y },
      { x: rect.x + rect.w, y: rect.y + rect.h },
      { x: rect.x, y: rect.y + rect.h }
    ].map((point) => ({ x: clampNumber(point.x, 0, 1), y: clampNumber(point.y, 0, 1) }));
  }

  function rectFromQuad(quad) {
    const xs = quad.map((point) => point.x);
    const ys = quad.map((point) => point.y);
    const left = clampNumber(Math.min(...xs), 0, 1);
    const right = clampNumber(Math.max(...xs), left + CROP_MIN_SIZE, 1);
    const top = clampNumber(Math.min(...ys), 0, 1);
    const bottom = clampNumber(Math.max(...ys), top + CROP_MIN_SIZE, 1);
    return { x: left, y: top, w: right - left, h: bottom - top };
  }

  function syncCropMode() {
    const mode = state.crop && state.crop.mode === "quad" ? "quad" : "rect";
    elements.cropModeControl.querySelectorAll("[data-crop-mode]").forEach((button) => {
      const active = button.dataset.cropMode === mode;
      button.classList.toggle("is-selected", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    elements.cropQuad.classList.toggle("is-on", mode === "quad");
    elements.cropFindEdgeButton.hidden = mode !== "quad";
    elements.cropBox.classList.toggle("is-off", mode === "quad");
    elements.cropHint.textContent = CROP_HINTS[mode];
  }

  function setCropMode(mode) {
    const crop = state.crop;
    if (!crop || (mode !== "rect" && mode !== "quad") || crop.mode === mode) return;
    if (mode === "quad") {
      crop.quad = quadFromRect(crop.rect);
    } else {
      crop.rect = rectFromQuad(crop.quad || QUAD_FULL);
      crop.quad = null;
    }
    crop.mode = mode;
    syncCropMode();
    layoutCropBox();
  }

  function layoutCropQuad() {
    const crop = state.crop;
    if (!crop || crop.mode !== "quad" || !crop.quad) return;
    const frameRect = elements.cropFrame.getBoundingClientRect();
    const width = Math.round(frameRect.width);
    const height = Math.round(frameRect.height);
    if (!width || !height) return;

    const svg = elements.cropQuad;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const points = crop.quad.map((point) => ({ x: point.x * width, y: point.y * height }));
    const line = (point) => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
    elements.cropQuadEdge.setAttribute("points", points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" "));
    elements.cropQuadShade.setAttribute(
      "d",
      `M0 0 H${width} V${height} H0 Z M${line(points[0])} L${line(points[1])} L${line(points[2])} L${line(points[3])} Z`
    );
    svg.querySelectorAll("[data-qhandle]").forEach((node) => {
      const point = points[Number(node.dataset.qhandle)];
      node.setAttribute("cx", point.x.toFixed(1));
      node.setAttribute("cy", point.y.toFixed(1));
    });
    updateCropSize();
  }

  function updateCropSize() {
    const crop = state.crop;
    if (!crop || !crop.work) return;
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    let width;
    let height;
    if (crop.mode === "quad" && crop.quad) {
      const points = crop.quad.map((point) => ({ x: point.x * crop.work.width, y: point.y * crop.work.height }));
      width = Math.round((distance(points[0], points[1]) + distance(points[3], points[2])) / 2);
      height = Math.round((distance(points[0], points[3]) + distance(points[1], points[2])) / 2);
    } else {
      width = Math.round(crop.rect.w * crop.work.width);
      height = Math.round(crop.rect.h * crop.work.height);
    }
    elements.cropSizeLabel.textContent = `${Math.max(1, width)} × ${Math.max(1, height)}`;
  }

  function layoutCropBox() {
    const crop = state.crop;
    if (!crop) return;
    if (crop.mode === "quad") {
      // 四角模式下矩形框整块让位，只留 SVG 覆盖层
      layoutCropQuad();
      return;
    }
    const { rect } = crop;
    const box = elements.cropBox;
    box.style.left = `${rect.x * 100}%`;
    box.style.top = `${rect.y * 100}%`;
    box.style.width = `${rect.w * 100}%`;
    box.style.height = `${rect.h * 100}%`;
    updateCropSize();
  }

  function rotateCrop(step) {
    const crop = state.crop;
    if (!crop) return;
    const rect = crop.rect;
    if (step === 90) {
      crop.rect = { x: 1 - rect.y - rect.h, y: rect.x, w: rect.h, h: rect.w };
    } else {
      crop.rect = { x: rect.y, y: 1 - rect.x - rect.w, w: rect.h, h: rect.w };
    }
    if (crop.quad) {
      // 画布跟着转，四个点也得转；顺序还要整体挪一位，否则「左上」会跑到别的角上。
      const turn = step === 90
        ? (point) => ({ x: 1 - point.y, y: point.x })
        : (point) => ({ x: point.y, y: 1 - point.x });
      const turned = crop.quad.map(turn);
      crop.quad = step === 90
        ? [turned[3], turned[0], turned[1], turned[2]]
        : [turned[1], turned[2], turned[3], turned[0]];
    }
    crop.rotation = (((crop.rotation + step) % 360) + 360) % 360;
    buildCropWorkCanvas();
    fitCropCanvas();
    layoutCropBox();
  }

  function resetCropBox() {
    const crop = state.crop;
    if (!crop) return;
    if (crop.mode === "quad") {
      crop.quad = QUAD_FULL.map((point) => ({ ...point }));
    } else {
      crop.rect = { x: 0, y: 0, w: 1, h: 1 };
    }
    layoutCropBox();
  }

  // 自动找页边失败时不动四角：宁可让用户手拖，也不把框挪到一个猜出来的位置
  function findCropEdge() {
    const crop = state.crop;
    if (!crop || !crop.work || crop.mode !== "quad") return;
    const quad = detectPageQuad(crop.work);
    if (!quad) {
      showToast("没找到页面边界，手动拖一下四个点");
      return;
    }
    crop.quad = quad;
    layoutCropBox();
    showToast("已贴到页边，可以再拖动四个点微调");
  }

  const cropDrag = { mode: "", rect: null, quad: null, x: 0, y: 0 };

  function startCropDrag(event) {
    if (!state.crop || event.button > 0) return;
    const handle = event.target.closest("[data-handle]");
    const quadHandle = event.target.closest("[data-qhandle]");
    const inBox = event.target.closest("#cropBox");
    const frameRect = elements.cropFrame.getBoundingClientRect();
    if (!frameRect.width || !frameRect.height) return;

    if (state.crop.mode === "quad") {
      // 四角模式只有圆点能拖，拖到别处不响应，免得整个框被误移走
      if (!quadHandle) return;
      cropDrag.mode = `q${quadHandle.dataset.qhandle}`;
      cropDrag.quad = state.crop.quad.map((point) => ({ ...point }));
      cropDrag.x = (event.clientX - frameRect.left) / frameRect.width;
      cropDrag.y = (event.clientY - frameRect.top) / frameRect.height;
      elements.cropFrame.classList.add("is-dragging");
    } else {
      if (!handle && !inBox) return;
      cropDrag.mode = handle ? handle.dataset.handle : "move";
      cropDrag.rect = { ...state.crop.rect };
      cropDrag.x = (event.clientX - frameRect.left) / frameRect.width;
      cropDrag.y = (event.clientY - frameRect.top) / frameRect.height;
    }
    try {
      elements.cropFrame.setPointerCapture(event.pointerId);
    } catch {}
    event.preventDefault();
  }

  function moveCropDrag(event) {
    if (!cropDrag.mode || !state.crop) return;
    const frameRect = elements.cropFrame.getBoundingClientRect();
    if (!frameRect.width || !frameRect.height) return;
    const dx = (event.clientX - frameRect.left) / frameRect.width - cropDrag.x;
    const dy = (event.clientY - frameRect.top) / frameRect.height - cropDrag.y;

    if (cropDrag.mode.startsWith("q")) {
      const index = Number(cropDrag.mode.slice(1));
      const start = cropDrag.quad[index];
      state.crop.quad[index] = {
        x: clampNumber(start.x + dx, 0, 1),
        y: clampNumber(start.y + dy, 0, 1)
      };
      layoutCropQuad();
      event.preventDefault();
      return;
    }

    const start = cropDrag.rect;
    let rect;

    if (cropDrag.mode === "move") {
      rect = {
        x: clampNumber(start.x + dx, 0, Math.max(0, 1 - start.w)),
        y: clampNumber(start.y + dy, 0, Math.max(0, 1 - start.h)),
        w: start.w,
        h: start.h
      };
    } else {
      let left = start.x;
      let top = start.y;
      let right = start.x + start.w;
      let bottom = start.y + start.h;
      if (cropDrag.mode.includes("w")) left = clampNumber(start.x + dx, 0, right - CROP_MIN_SIZE);
      if (cropDrag.mode.includes("e")) right = clampNumber(right + dx, left + CROP_MIN_SIZE, 1);
      if (cropDrag.mode.includes("n")) top = clampNumber(start.y + dy, 0, bottom - CROP_MIN_SIZE);
      if (cropDrag.mode.includes("s")) bottom = clampNumber(bottom + dy, top + CROP_MIN_SIZE, 1);
      rect = { x: left, y: top, w: right - left, h: bottom - top };
    }

    state.crop.rect = rect;
    layoutCropBox();
    event.preventDefault();
  }

  function endCropDrag(event) {
    if (!cropDrag.mode) return;
    cropDrag.mode = "";
    cropDrag.rect = null;
    cropDrag.quad = null;
    elements.cropFrame.classList.remove("is-dragging");
    try {
      elements.cropFrame.releasePointerCapture(event.pointerId);
    } catch {}
  }

  function closeCropDialog() {
    state.crop = null;
    cropDrag.mode = "";
    cropDrag.rect = null;
    cropDrag.quad = null;
    elements.cropFrame.classList.remove("is-dragging");
    elements.cropQuad.classList.remove("is-on");
    elements.cropBox.classList.remove("is-off");
    if (elements.cropDialog.open) elements.cropDialog.close();
  }

  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl).split(",");
    const mime = (parts[0].match(/:(.*?);/) || [])[1] || "image/jpeg";
    const binary = atob(parts[1] || "");
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new Blob([bytes], { type: mime });
  }

  function canvasToJpegBlob(canvas, quality = 0.94) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (blob) => {
        if (settled) return;
        settled = true;
        resolve(blob);
      };
      const fallback = () => {
        try {
          finish(dataUrlToBlob(canvas.toDataURL("image/jpeg", quality)));
        } catch {
          finish(null);
        }
      };
      if (typeof canvas.toBlob !== "function") {
        fallback();
        return;
      }
      const timer = window.setTimeout(fallback, 2500);
      try {
        canvas.toBlob((blob) => {
          window.clearTimeout(timer);
          if (blob) finish(blob);
          else fallback();
        }, "image/jpeg", quality);
      } catch {
        window.clearTimeout(timer);
        fallback();
      }
    });
  }

  // 四个点 → 单位正方形的单应矩阵（Heckbert 的老解法）。
  // 矩阵直接把输出归一化坐标 (u,v) 映到源图像素，采样时用正映射就够，不必再求逆。
  function quadHomography(quad, width, height) {
    const [p0, p1, p2, p3] = quad.map((point) => ({ x: point.x * width, y: point.y * height }));
    const dx1 = p1.x - p2.x;
    const dx2 = p3.x - p2.x;
    const dx3 = p0.x - p1.x + p2.x - p3.x;
    const dy1 = p1.y - p2.y;
    const dy2 = p3.y - p2.y;
    const dy3 = p0.y - p1.y + p2.y - p3.y;
    let g = 0;
    let h = 0;
    if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
      const den = dx1 * dy2 - dx2 * dy1;
      if (Math.abs(den) < 1e-9) return null;
      g = (dx3 * dy2 - dx2 * dy3) / den;
      h = (dx1 * dy3 - dx3 * dy1) / den;
    }
    return {
      a: p1.x - p0.x + g * p1.x,
      b: p3.x - p0.x + h * p3.x,
      c: p0.x,
      d: p1.y - p0.y + g * p1.y,
      e: p3.y - p0.y + h * p3.y,
      f: p0.y,
      g,
      h
    };
  }

  // 凹进去或自交的四边形换算出来会把文字撕成两半，确认前先拦一下。
  function quadIsUsable(quad) {
    let sign = 0;
    let area = 0;
    for (let index = 0; index < 4; index += 1) {
      const p0 = quad[index];
      const p1 = quad[(index + 1) % 4];
      const p2 = quad[(index + 2) % 4];
      const cross = (p1.x - p0.x) * (p2.y - p1.y) - (p1.y - p0.y) * (p2.x - p1.x);
      if (Math.abs(cross) < 1e-8) return false;
      const dir = cross > 0 ? 1 : -1;
      if (sign && dir !== sign) return false;
      sign = dir;
      area += p0.x * p1.y - p1.x * p0.y;
    }
    return Math.abs(area) / 2 > 0.02;
  }

  // 找页边：缩到 420px 量级，先把光照拉平（同 flattenOcrImage 的除法思路），Otsu 分出「纸」，
  // 再用行/列投影分别拟合四条边、两两求交得到四角。
  // 找不到可信四边形就返回 null —— 宁可让用户手拖，也不硬套一个歪框。
  function otsuThreshold(gray) {
    const hist = new Uint32Array(256);
    for (let index = 0; index < gray.length; index += 1) hist[gray[index]] += 1;
    const total = gray.length;
    let sum = 0;
    for (let value = 0; value < 256; value += 1) sum += value * hist[value];
    let sumBack = 0;
    let countBack = 0;
    let best = 0;
    let bestVariance = 0;
    for (let value = 0; value < 256; value += 1) {
      countBack += hist[value];
      if (!countBack) continue;
      const countFore = total - countBack;
      if (!countFore) break;
      sumBack += value * hist[value];
      const meanBack = sumBack / countBack;
      const meanFore = (sum - sumBack) / countFore;
      const variance = countBack * countFore * (meanBack - meanFore) * (meanBack - meanFore);
      if (variance > bestVariance) {
        bestVariance = variance;
        best = value;
      }
    }
    return best;
  }

  // 最小二乘拟合点集，按残差剔一次离群点再拟合。
  // alongY=true 表示拟 x = k*y + b（左右边），false 表示 y = k*x + b（上下边）。
  function fitBoundaryLine(points, alongY) {
    if (points.length < 8) return null;
    const fit = (list) => {
      let n = 0;
      let sumA = 0;
      let sumB = 0;
      let sumAA = 0;
      let sumAB = 0;
      for (const point of list) {
        const a = alongY ? point.y : point.x;
        const b = alongY ? point.x : point.y;
        n += 1;
        sumA += a;
        sumB += b;
        sumAA += a * a;
        sumAB += a * b;
      }
      const den = n * sumAA - sumA * sumA;
      if (Math.abs(den) < 1e-6) return null;
      const k = (n * sumAB - sumA * sumB) / den;
      return { k, b: (sumB - k * sumA) / n };
    };
    let line = fit(points);
    if (!line) return null;
    const scored = points.map((point) => {
      const a = alongY ? point.y : point.x;
      const b = alongY ? point.x : point.y;
      return { point, residual: Math.abs(b - (line.k * a + line.b)) };
    });
    const meanResidual = scored.reduce((sum, item) => sum + item.residual, 0) / scored.length;
    const kept = scored.filter((item) => item.residual <= meanResidual * 2.2 + 0.8).map((item) => item.point);
    if (kept.length < 8) return null;
    line = fit(kept);
    return line;
  }

  function detectPageQuad(work) {
    const srcW = work.width;
    const srcH = work.height;
    if (!srcW || !srcH) return null;

    const scale = Math.min(1, 420 / Math.max(srcW, srcH));
    const width = Math.max(32, Math.round(srcW * scale));
    const height = Math.max(32, Math.round(srcH * scale));

    const small = document.createElement("canvas");
    small.width = width;
    small.height = height;
    const sctx = small.getContext("2d", { willReadFrequently: true });
    sctx.imageSmoothingQuality = "high";
    sctx.drawImage(work, 0, 0, width, height);

    // 背景估计：再缩 8 倍再放大回来，用除法抹掉阴影和亮斑
    const tiny = document.createElement("canvas");
    tiny.width = Math.max(4, Math.round(width / 8));
    tiny.height = Math.max(4, Math.round(height / 8));
    const tctx = tiny.getContext("2d", { willReadFrequently: true });
    tctx.imageSmoothingQuality = "high";
    tctx.drawImage(small, 0, 0, tiny.width, tiny.height);

    const bgCanvas = document.createElement("canvas");
    bgCanvas.width = width;
    bgCanvas.height = height;
    const bgCtx = bgCanvas.getContext("2d", { willReadFrequently: true });
    bgCtx.imageSmoothingQuality = "high";
    bgCtx.drawImage(tiny, 0, 0, width, height);

    let pixels;
    let background;
    try {
      pixels = sctx.getImageData(0, 0, width, height).data;
      background = bgCtx.getImageData(0, 0, width, height).data;
    } catch (error) {
      return null;
    }

    // 这里不能用背景除法：除法是相对归一化，暗桌面会被一起拉到 235，桌子跟纸一样亮，边界就没了。
    // 找边界要的是绝对亮度（纸一定比桌面亮），阴影再重也还是亮过桌面。
    const gray = new Uint8ClampedArray(width * height);
    for (let index = 0, pixel = 0; index < pixels.length; index += 4, pixel += 1) {
      gray[pixel] = pixels[index] * 0.299 + pixels[index + 1] * 0.587 + pixels[index + 2] * 0.114;
    }

    // 亮度阈值不能只靠 Otsu：纸上落着很重的阴影时（右侧压到 100 上下），
    // Otsu 会卡在 116 把暗半边判成桌面，右边界一路上缩。
    // 拍照场景有个硬前提——四个角落几乎总是桌面，纸不会同时顶满四个角，
    // 于是从四角估桌面亮度，阈值取它的一点五倍，阴影再重也还是亮过桌面。
    const patchW = Math.max(4, Math.round(width * 0.12));
    const patchH = Math.max(4, Math.round(height * 0.12));
    const cornerLevels = [
      [0, 0],
      [width - patchW, 0],
      [0, height - patchH],
      [width - patchW, height - patchH]
    ].map(([originX, originY]) => {
      let sum = 0;
      let count = 0;
      for (let y = originY; y < originY + patchH; y += 1) {
        for (let x = originX; x < originX + patchW; x += 1) {
          sum += gray[y * width + x];
          count += 1;
        }
      }
      return count ? sum / count : 0;
    });
    const deskLevel = Math.min(...cornerLevels);
    // 四个角本身就是纸级亮度：说明这张照片里没有暗桌面可对照（整页扫描、或者在浅色桌上拍），
    // 这时候按「纸比桌面亮」推出来的阈值没有意义，直接放弃，交给人拖。
    if (deskLevel > 165) return null;

    const otsu = otsuThreshold(gray);
    const threshold = clampNumber(Math.max(deskLevel * 1.55 + 12, otsu * 0.62), 32, 236);

    let bright = 0;
    for (let index = 0; index < gray.length; index += 1) if (gray[index] > threshold) bright += 1;
    const ratio = bright / gray.length;
    // 亮区几乎铺满（分不出边界）或几乎全暗，都不值得套框
    if (ratio > 0.85 || ratio < 0.06) return null;

    const isPaper = (x, y) => gray[y * width + x] > threshold;
    const minRowRun = width * 0.12;
    const minColRun = height * 0.12;

    const leftPoints = [];
    const rightPoints = [];
    for (let y = 0; y < height; y += 1) {
      let first = -1;
      let last = -1;
      let count = 0;
      for (let x = 0; x < width; x += 1) {
        if (!isPaper(x, y)) continue;
        if (first < 0) first = x;
        last = x;
        count += 1;
      }
      if (count < minRowRun || first < 0) continue;
      leftPoints.push({ x: first, y });
      rightPoints.push({ x: last, y });
    }

    const topPoints = [];
    const bottomPoints = [];
    for (let x = 0; x < width; x += 1) {
      let first = -1;
      let last = -1;
      let count = 0;
      for (let y = 0; y < height; y += 1) {
        if (!isPaper(x, y)) continue;
        if (first < 0) first = y;
        last = y;
        count += 1;
      }
      if (count < minColRun || first < 0) continue;
      topPoints.push({ x, y: first });
      bottomPoints.push({ x, y: last });
    }

    const left = fitBoundaryLine(leftPoints, true);
    const right = fitBoundaryLine(rightPoints, true);
    const top = fitBoundaryLine(topPoints, false);
    const bottom = fitBoundaryLine(bottomPoints, false);
    if (!left || !right || !top || !bottom) return null;

    // 左右是 x = k*y + b，上下是 y = k*q + b，两两求交
    const intersect = (vertical, horizontal) => {
      const den = 1 - horizontal.k * vertical.k;
      if (Math.abs(den) < 1e-4) return null;
      const y = (horizontal.k * vertical.b + horizontal.b) / den;
      return { x: vertical.k * y + vertical.b, y };
    };
    const corners = [
      intersect(left, top),
      intersect(right, top),
      intersect(right, bottom),
      intersect(left, bottom)
    ];
    if (corners.some((corner) => !corner || !Number.isFinite(corner.x) || !Number.isFinite(corner.y))) return null;

    // 交点跑到画面外超过 4%，或者四条边长短相差到 3 倍以上，都是拟合被阴影/插图带歪的信号，
    // 这种框再「凸」也不能用 —— 宁可让人拖，也不能把半页纸裁掉。
    const drift = 0.04;
    if (
      corners.some(
        (corner) =>
          corner.x < -drift * width ||
          corner.x > (1 + drift) * width ||
          corner.y < -drift * height ||
          corner.y > (1 + drift) * height
      )
    ) {
      return null;
    }
    const sides = corners.map((corner, index) => {
      const next = corners[(index + 1) % 4];
      return Math.hypot(next.x - corner.x, next.y - corner.y);
    });
    const shortest = Math.min(...sides);
    const longest = Math.max(...sides);
    if (shortest < longest * 0.35) return null;

    const quad = corners.map((corner) => ({
      x: clampNumber(corner.x / width, 0, 1),
      y: clampNumber(corner.y / height, 0, 1)
    }));
    if (!quadIsUsable(quad)) return null;

    // 面积占画面太小（框到的可能是反光斑）或几乎占满（没分出边界）都不算数
    let area = 0;
    for (let index = 0; index < 4; index += 1) {
      const p0 = quad[index];
      const p1 = quad[(index + 1) % 4];
      area += p0.x * p1.y - p1.x * p0.y;
    }
    const cover = Math.abs(area) / 2;
    if (cover < 0.18 || cover > 0.97) return null;
    return quad;
  }

  // 四角拉正。用单应变换逐像素反算 + 双线性采样：
  // 把四边形切成两个三角形做仿射会快一些，但接缝正好压到文字行时会掉字，对 OCR 不划算，
  // 所以宁可慢一点。2400 边长的图实测在几百毫秒量级。
  function warpQuadToCanvas(work, quad) {
    const srcW = work.width;
    const srcH = work.height;
    const matrix = quadHomography(quad, srcW, srcH);
    if (!matrix) return null;

    const points = quad.map((point) => ({ x: point.x * srcW, y: point.y * srcH }));
    const span = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    let outW = Math.round((span(points[0], points[1]) + span(points[3], points[2])) / 2);
    let outH = Math.round((span(points[0], points[3]) + span(points[1], points[2])) / 2);
    const shrink = Math.min(1, CROP_MAX_SIDE / Math.max(outW, outH, 1));
    outW = Math.max(8, Math.round(outW * shrink));
    outH = Math.max(8, Math.round(outH * shrink));

    let src;
    try {
      src = work.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, srcW, srcH).data;
    } catch (error) {
      return null;
    }

    const out = document.createElement("canvas");
    out.width = outW;
    out.height = outH;
    const ctx = out.getContext("2d");
    const image = ctx.createImageData(outW, outH);
    const data = image.data;
    const { a, b, c, d, e, f, g, h } = matrix;
    const maxX = srcW - 1;
    const maxY = srcH - 1;

    for (let y = 0; y < outH; y += 1) {
      const v = (y + 0.5) / outH;
      const shiftX = b * v + c;
      const shiftY = e * v + f;
      const weightBase = h * v + 1;
      const rowBase = y * outW * 4;
      for (let x = 0; x < outW; x += 1) {
        const u = (x + 0.5) / outW;
        const weight = g * u + weightBase;
        let sx = (a * u + shiftX) / weight;
        let sy = (d * u + shiftY) / weight;
        sx = sx < 0 ? 0 : sx > maxX ? maxX : sx;
        sy = sy < 0 ? 0 : sy > maxY ? maxY : sy;

        const ix = sx | 0;
        const iy = sy | 0;
        const tx = sx - ix;
        const ty = sy - iy;
        const ix1 = ix < maxX ? ix + 1 : ix;
        const iy1 = iy < maxY ? iy + 1 : iy;
        const i00 = (iy * srcW + ix) * 4;
        const i10 = (iy * srcW + ix1) * 4;
        const i01 = (iy1 * srcW + ix) * 4;
        const i11 = (iy1 * srcW + ix1) * 4;
        const w00 = (1 - tx) * (1 - ty);
        const w10 = tx * (1 - ty);
        const w01 = (1 - tx) * ty;
        const w11 = tx * ty;
        const target = rowBase + x * 4;
        data[target] = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
        data[target + 1] = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
        data[target + 2] = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
        data[target + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    return out;
  }

  async function confirmCrop() {
    const crop = state.crop;
    if (!crop || !crop.work) return;
    let out = null;
    let cropped = false;

    if (crop.mode === "quad" && crop.quad) {
      if (!quadIsUsable(crop.quad)) {
        showToast("四个点要围成一个不交叉的四边形，再拖一下");
        return;
      }
      cropped = crop.quad.some((point, index) => {
        const full = QUAD_FULL[index];
        return Math.abs(point.x - full.x) > 0.004 || Math.abs(point.y - full.y) > 0.004;
      });
      const label = elements.cropConfirmButton.textContent;
      elements.cropConfirmButton.disabled = true;
      elements.cropConfirmButton.textContent = "正在拉正…";
      await new Promise((resolve) => window.setTimeout(resolve, 30));
      try {
        out = warpQuadToCanvas(crop.work, crop.quad);
      } finally {
        elements.cropConfirmButton.disabled = false;
        elements.cropConfirmButton.textContent = label;
      }
      if (!out) {
        showToast("图片处理失败，请换一张图片");
        return;
      }
    } else {
      const { work, rect } = crop;
      cropped = rect.x > 0.002 || rect.y > 0.002 || rect.w < 0.995 || rect.h < 0.995;

      const sx = clampNumber(Math.round(rect.x * work.width), 0, work.width - 1);
      const sy = clampNumber(Math.round(rect.y * work.height), 0, work.height - 1);
      const sw = clampNumber(Math.round(rect.w * work.width), 1, work.width - sx);
      const sh = clampNumber(Math.round(rect.h * work.height), 1, work.height - sy);

      out = document.createElement("canvas");
      out.width = sw;
      out.height = sh;
      const ctx = out.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, sw, sh);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(work, sx, sy, sw, sh, 0, 0, sw, sh);
    }

    const blob = await canvasToJpegBlob(out);
    if (!blob) {
      showToast("图片处理失败，请换一张图片");
      return;
    }

    const rawName = String(crop.file.name || "photo");
    const baseName = rawName.replace(/\.[^.]+$/, "") || "photo";
    const file = new File([blob], `${baseName}-crop.jpg`, { type: "image/jpeg" });
    closeCropDialog();
    await runPhotoOcr(file, cropped);
  }

  // 照片常见半边落在阴影里：Tesseract 内部那套全局二值化，会把暗的这半边整片丢掉
  // （实测一张 4 栏 88 词的样张只认出 42 个，右两栏全变成 ele / vali / oatl 这类碎渣；
  //  而把右半单独裁出来、放大、增强对比都没用——问题不是分辨率，是光照）。
  // 先把光照拉平再识别：缩到 1/16 当背景估计，放大回来逐像素想除，阴影和亮斑一起抹平。
  async function flattenOcrImage(file) {
    let canvas;
    try {
      canvas = await buildOcrCanvas(file);
    } catch (error) {
      return null;
    }
    if (!canvas || !canvas.width || !canvas.height) return null;

    const { width, height } = canvas;
    const small = document.createElement("canvas");
    small.width = Math.max(8, Math.round(width / 16));
    small.height = Math.max(8, Math.round(height / 16));
    const smallCtx = small.getContext("2d", { willReadFrequently: true });
    smallCtx.imageSmoothingQuality = "high";
    smallCtx.drawImage(canvas, 0, 0, small.width, small.height);

    const background = document.createElement("canvas");
    background.width = width;
    background.height = height;
    const bgCtx = background.getContext("2d", { willReadFrequently: true });
    bgCtx.imageSmoothingQuality = "high";
    bgCtx.drawImage(small, 0, 0, width, height);

    const mainCtx = canvas.getContext("2d", { willReadFrequently: true });
    let src;
    let bg;
    try {
      src = mainCtx.getImageData(0, 0, width, height);
      bg = bgCtx.getImageData(0, 0, width, height);
    } catch (error) {
      return canvas;
    }

    const s = src.data;
    const b = bg.data;
    for (let i = 0; i < s.length; i += 4) {
      const level = b[i] * 0.299 + b[i + 1] * 0.587 + b[i + 2] * 0.114;
      if (level < 24) continue; // 背景估不出来（整块死黑），原样留着
      const gain = 235 / level;
      s[i] = Math.min(255, s[i] * gain);
      s[i + 1] = Math.min(255, s[i + 1] * gain);
      s[i + 2] = Math.min(255, s[i + 2] * gain);
    }
    mainCtx.putImageData(src, 0, 0);
    return canvas;
  }

  // 没有句末标点、或一行平均不到 3 个词，都按词表处理：放短词、不过停用词表、上限放宽。
  function looksLikeWordList(text) {
    const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    if (lines.length < 4) return false;
    if (!/[.!?。！？]/.test(text)) return true;
    const tokens = lines.reduce((sum, line) => sum + line.split(/\s+/).filter(Boolean).length, 0);
    return tokens / lines.length <= 2.5;
  }

  async function runPhotoOcr(file, cropped) {
    if (state.ocrRunning) return;
    if (state.ocrWorker) {
      await state.ocrWorker.terminate().catch(() => {});
      state.ocrWorker = null;
    }

    const langKey = OCR_LANGS[state.settings.ocrLang] ? state.settings.ocrLang : "eng";
    const lang = OCR_LANGS[langKey];

    if (state.photoUrl) URL.revokeObjectURL(state.photoUrl);
    state.photoUrl = URL.createObjectURL(file);
    elements.photoPreviewImage.src = state.photoUrl;
    elements.photoDrop.hidden = true;
    elements.photoPreview.hidden = false;
    setOcrProgress(0, "正在加载识别引擎", `识别语言：${lang.label}。整个过程在本机浏览器完成，图片不会上传。`);
    state.ocrRunning = true;

    try {
      const Tesseract = await loadTesseract();
      state.ocrWorker = await Tesseract.createWorker(lang.workers, 1, {
        logger: (message) => {
          const status = String(message.status || "");
          if (status === "recognizing text") {
            setOcrProgress(
              message.progress || 0,
              "正在读取图片",
              "识别在本机浏览器中完成，图片不会上传到本站服务器。"
            );
          } else if (status.includes("language") || status.includes("traineddata")) {
            setOcrProgress(
              message.progress || 0.02,
              `正在下载${lang.label}模型`,
              "第一次用这个语言需要下载模型，之后再识别会快很多。"
            );
          } else if (status) {
            setOcrProgress(message.progress || 0, "正在准备识别", "请保持当前页面开启。");
          }
        }
      });

      setOcrProgress(0.08, "正在把光照拉平", "先抹掉阴影和亮斑，再识别，暗的那半边才不会整片认不出来。");

      const flattened = await flattenOcrImage(file);
      setOcrProgress(0.16, "正在识别文字", "完成后会自动进入选词步骤。");
      const result = await state.ocrWorker.recognize(flattened || file);
      let text = String(result?.data?.text || "");

      text = text.replace(/\n{3,}/g, "\n\n").trim();
      if (!text) throw new Error("没有识别到文字，请尝试更清晰、更平整的照片");

      const wordList = looksLikeWordList(text);
      const charCount = text.replace(/\s+/g, "").length;
      const scope = cropped ? "框选区域" : "整张图片";
      const name = String(file.name || "");
      elements.importText.value = text;
      elements.sourceInput.value = `照片识别 · ${name && name !== "image.jpg" ? name : formatDate(new Date().toISOString())}`;
      setImportTab("text");

      if (langKey === "chi_sim") {
        setOcrProgress(1, "识别完成", "已提取中文文本，在上面的文本框里，可以直接复制使用。");
        showToast(`已从${scope}识别 ${charCount} 个中文字符。这一页只提取英文生词，中文文本请直接复制。`, "", null, 5600);
        return;
      }

      setOcrProgress(1, "识别完成", "已经提取出文字，正在整理生词。");
      extractCandidates(text, elements.sourceInput.value, { wordList });
    } catch (error) {
      setOcrProgress(0, "识别失败", error.message || "请换一张图片，或改用粘贴文本。");
      showToast(error.message || "照片识别失败");
    } finally {
      state.ocrRunning = false;
      if (state.ocrWorker) {
        await state.ocrWorker.terminate().catch(() => {});
        state.ocrWorker = null;
      }
    }
  }

  function setOcrProgress(progress, status, detail) {
    const percent = Math.max(0, Math.min(100, Math.round(progress * 100)));
    elements.ocrStatus.textContent = status;
    elements.ocrPercent.textContent = `${percent}%`;
    elements.ocrProgressBar.style.width = `${percent}%`;
    elements.ocrDetail.textContent = detail;
  }

  let editList=[],editIndex=0,editVersion=0;
  function stageEditor(){
    const text=elements.editContext.value.trim(),meaning=elements.editMeaning.value.trim(),source=elements.editSource.value.trim() || "未注明来源";
    const old=editList[editIndex] || {};
    const row={...old,text,source,meaning};
    if(text!==old.text){delete row.start;delete row.end;delete row.surface;delete row.quoteAt;}
    if(source!==old.source){for(const k of ["videoId","at","site","docId","title","blockId","section","page"]) delete row[k];}
    editList[editIndex]=row;
  }
  function chooseEditor(index) {
    editIndex=index;
    const current=editList[editIndex] || {};
    elements.editContext.value=current.text || "";
    elements.editMeaning.value=current.meaning || "";
    elements.editSource.value=current.source || "手动添加";
    const picker=one("contextChoice");
    picker.replaceChildren(...editList.map((c,i)=>new Option((i+1)+" · "+(c.text || c.source || "未填写").slice(0,42),String(i))),new Option("＋ 添加另一句","add"));
    picker.value=String(index);
    one("dropContext").hidden=editList.length<2;
  }
  function bindContextEditor(){
    one("contextChoice").addEventListener("change",e=>{
      const choice=e.target.value;
      stageEditor();
      if(choice==="add") {
        editList.push({text:"",source:"手动添加",meaning:"",createdAt:new Date().toISOString()});
        chooseEditor(editList.length-1);elements.editContext.focus();
      } else chooseEditor(Number(choice));
    });
    one("dropContext").addEventListener("click",()=>{
      if(editList.length<2 || !window.confirm("删除当前语境？保存修改后生效，其他原句保留。")) return;
      editList.splice(editIndex,1);chooseEditor(Math.min(editIndex,editList.length-1));
    });
  }
  function openEditDialog(word){
    editVersion=lib.stamp(word);one("editorNotice").hidden=true;
    elements.editWordId.value=word.id;
    elements.editTerm.value=word.term;
    elements.editPhonetic.value=word.phonetic || "";
    elements.editExample.value=word.example || "";
    elements.editExampleZh.value=word.exampleZh || "";
    editList=learn.contexts(word);
    if(!editList.length) editList=[{text:word.context,source:word.source,meaning:word.meaning}];
    else if(!editList[0].meaning)editList[0].meaning=word.meaning;
    chooseEditor(0);
    elements.editDialog.showModal();
  }
  async function saveEditedWord(){
    const word=getWordById(elements.editWordId.value),term=elements.editTerm.value.trim();
    const warn=message=>{one("editorNotice").textContent=message;one("editorNotice").hidden=false;return false;};
    if(!word || lib.stamp(word)!==editVersion) return warn("这张卡在其他页面更新过，请复制未保存的内容，重新打开再编辑。");
    if(!term) return warn("英文不能为空。");
    if(state.words.some(w=>w.id!==word.id && lib.key(w)===term.toLowerCase())) return warn("已有这个词，请在对应词卡的“切换语境”中加上这句。");
    stageEditor();
    const rows=editList.map(raw=>learn.clip(raw)).filter(Boolean);
    if(new Set(rows.map(learn.signature)).size!==rows.length) return warn("有重复的原句和来源，请核对后再保存。");
    const first=rows[0] || editList[0];
    if(!editList[editIndex].text && editIndex>0 && !editList[editIndex].videoId) return warn("请填写新原句，或删除这条空白的语境。");
    learn.recordEdits(word,rows);
    word.term=term;
    word.phonetic=normalizePhonetic(elements.editPhonetic.value);
    word.meaning=first.meaning || "";
    word.context=first.text || "";
    word.source=first.source || "未注明来源";
    word.contexts=rows;
    word.example=elements.editExample.value.trim();
    word.exampleZh=elements.editExampleZh.value.trim();
    if(!await saveWords()) return warn("未能保存，请检查存储空间后重试。");
    renderAll();showToast("单词卡已更新");return true;
  }

  // iOS Safari 会清掉「七天没再访问」的站点存储，词库、译文和批注会一起消失。
  // 申请持久化能让浏览器尽量保留；被拒绝也不影响使用，只是没这层保险。
  async function ensurePersistentStorage() {
    try {
      if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
      if (navigator.storage?.persist) return await navigator.storage.persist();
    } catch {
      return false;
    }
    return false;
  }

  async function reportStorageUsage() {
    try {
      if (!navigator.storage?.estimate) return;
      const { usage = 0, quota = 0 } = await navigator.storage.estimate();
      if (quota > 0 && usage / quota > 0.85) {
        showToast("本机存储快满了，建议现在导出一份备份", "导出备份", exportBackup, 9000);
      }
    } catch {
      /* 拿不到用量就算了 */
    }
  }

  // ---- 自动备份 -------------------------------------------------------------
  // 词库放在 localStorage 里，一次误清理就全没了。这里每周在本机留一份快照，
  // 存在 IndexedDB 而不是 localStorage，避免备份本身把剩下的空间吃掉。
  const BACKUP_DB_NAME = lib.personal("cizhe.backups");
  const BACKUP_STORE = "snapshots";
  const BACKUP_INTERVAL = 7 * 24 * 60 * 60 * 1000;
  const BACKUP_KEEP = 3;
  let backupDbPromise = null;
  let autoBackupTimer = 0;
  let pendingBackup = null;

  function openBackupDb() {
    if (backupDbPromise) return backupDbPromise;
    backupDbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("当前浏览器不支持本机备份"));
        return;
      }
      const request = indexedDB.open(BACKUP_DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(BACKUP_STORE)) {
          db.createObjectStore(BACKUP_STORE, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        backupDbPromise = null;
        reject(request.error);
      };
    });
    return backupDbPromise;
  }

  async function readAutoBackups() {
    const db = await openBackupDb();
    return new Promise((resolve) => {
      const tx = db.transaction(BACKUP_STORE, "readonly");
      const request = tx.objectStore(BACKUP_STORE).getAll();
      request.onsuccess = () => {
        const list = Array.isArray(request.result) ? request.result : [];
        resolve(list.sort((a, b) => Number(b.createdAt) - Number(a.createdAt)));
      };
      request.onerror = () => resolve([]);
    });
  }

  async function writeAutoBackup() {
    if (!state.words.length) return null;
    const db = await openBackupDb();
    const payload = {
      app: "遮词",
      version: 1,
      exportedAt: new Date().toISOString(),
      words: state.words,
      categories: state.wordCategories
    };
    const serialized = JSON.stringify(payload.words);
    const signature = `${state.words.length}:${serialized.length}:${smallHash(serialized)}`;
    const previous = (await readAutoBackups())[0];
    if (previous && previous.signature === signature) return { ...previous, skipped: true };
    const record = {
      id: `auto-${Date.now()}`,
      createdAt: Date.now(),
      count: state.words.length,
      signature,
      payload
    };
    await new Promise((resolve, reject) => {
      const tx = db.transaction(BACKUP_STORE, "readwrite");
      tx.objectStore(BACKUP_STORE).put(record);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    const extra = (await readAutoBackups()).slice(BACKUP_KEEP);
    if (extra.length) {
      await new Promise((resolve) => {
        const tx = db.transaction(BACKUP_STORE, "readwrite");
        const store = tx.objectStore(BACKUP_STORE);
        extra.forEach((item) => store.delete(item.id));
        tx.oncomplete = resolve;
        tx.onerror = resolve;
      });
    }
    renderAutoBackups();
    return record;
  }

  // 存一次词库就排一次队，但真正落盘是防抖之后：连续编辑不会写出一堆相同快照。
  function scheduleAutoBackup() {
    window.clearTimeout(autoBackupTimer);
    autoBackupTimer = window.setTimeout(() => {
      runAutoBackupIfDue().catch(() => {});
    }, 4000);
  }

  async function runAutoBackupIfDue() {
    if (!state.words.length) return;
    try {
      const list = await readAutoBackups();
      const last = Number(list[0]?.createdAt) || 0;
      if (Date.now() - last < BACKUP_INTERVAL) return;
      await writeAutoBackup();
    } catch {
      // 备份失败不该影响正常使用
    }
  }

  // 只用来判断「词库有没有变」的轻量哈希，不参与任何数据校验。
  function smallHash(text) {
    let hash = 5381;
    for (let index = 0; index < text.length; index += 1) {
      hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0;
    }
    return (hash >>> 0).toString(36);
  }

  function formatBackupTime(stamp) {
    const time = Number(stamp) || 0;
    if (!time) return "未知时间";
    const diff = Date.now() - time;
    if (diff >= 0 && diff < 60 * 1000) return "刚刚";
    if (diff >= 0 && diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分钟前`;
    if (diff >= 0 && diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小时前`;
    const date = new Date(time);
    if (!Number.isFinite(date.getTime())) return "未知时间";
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  async function renderAutoBackups() {
    if (!elements.autoBackupList) return;
    let list = [];
    try {
      list = await readAutoBackups();
    } catch {
      list = [];
    }
    if (!list.length) {
      elements.autoBackupList.innerHTML = '<p class="auto-backup-empty">还没有自动备份。词库有改动时，每 7 天会在这台设备上留一份。</p>';
      return;
    }
    elements.autoBackupList.innerHTML = list
      .map((item) => `
        <div class="auto-backup-row">
          <div>
            <strong>${formatBackupTime(item.createdAt)}</strong>
            <span>${Number(item.count) || 0} 个词</span>
          </div>
          <button class="small-text-button" type="button" data-backup-restore="${escapeHtml(item.id)}">恢复</button>
        </div>
      `)
      .join("");
  }

  function renderWordStoreCard() {
    if (!elements.wordStoreNote) return;
    elements.wordStoreBadge.textContent = lib.account ? "账号空间" : "本机访客";
    elements.wordStoreBadge.classList.add("is-idb");
    elements.wordStoreNote.textContent = `共 ${state.words.length.toLocaleString("zh-CN")} 个词。阅读器和生词卡共用本机数据库。完整备份还包括文档、批注与阅读进度。`;
    elements.wordStoreSwitch.textContent="完整备份";
  }

  // 导入与恢复都先问一句「合并还是替换」，不再一言不合覆盖整个词库。
  function openBackupDialog(words, meta = {}) {
    pendingBackup = { words:lib.merge([],words).map(normalizeWord), meta,revision:lib.snapshot.revision };
    words=pendingBackup.words;
    const existing = new Map(
      state.words.map((word) => [String(word.term || "").trim().toLowerCase(), word])
    );
    let added = 0;
    let updated = 0;
    words.forEach((word) => {
      const key = String(word.term || "").trim().toLowerCase();
      const current = existing.get(key);
      if (!current) {
        added += 1;
        return;
      }
      const combined=lib.merge([current],[word])[0];
      if(wordStamp(word)>wordStamp(current) ||
         JSON.stringify(learn.contexts(combined))!==JSON.stringify(learn.contexts(current)) ||
         JSON.stringify(combined.review)!==JSON.stringify(current.review) ||
         JSON.stringify(combined.removedClips)!==JSON.stringify(current.removedClips)) updated++;

      existing.delete(key);
    });
    elements.backupAddCount.textContent = String(added);
    elements.backupUpdateCount.textContent = String(updated);
    elements.backupStayCount.textContent = String(Math.max(0,state.words.length-updated));
    elements.backupLead.textContent = meta.from === "auto"
      ? `这份自动备份来自 ${formatBackupTime(meta.createdAt)}，共 ${words.length} 个词。`
      : `这份备份共 ${words.length} 个词，当前词库有 ${state.words.length} 个。`;
    if (!elements.backupDialog.open) elements.backupDialog.showModal();
  }

  function closeBackupDialog() {
    pendingBackup = null;
    elements.backupDialog.close();
  }

  async function applyBackup(mode) {
    if (!pendingBackup) return;
    const incoming = pendingBackup.words;
    const before = state.words.length;
    state.words = mode === "replace"
      ? incoming
      : mergeWordLists(state.words, incoming);
    if(!await saveWords({replace:true,expected:pendingBackup.revision})) {
      closeBackupDialog();
      showToast("词库未改动，请检查存储空间或重新选择备份。");return;
    }
    // 分类跟着备份走：替换时以备份里的为准，合并时两边并集。
    // 旧备份里没有 categories 字段的，不动本机分类，只按词上的分类补齐。
    const hasCategories = Array.isArray(pendingBackup.meta?.categories);
    const incomingCategories = hasCategories
      ? pendingBackup.meta.categories.map(cleanCategoryName).filter(Boolean)
      : [];
    if (mode === "replace" && hasCategories) {
      state.wordCategories = [...new Set(incomingCategories)];
    } else if (hasCategories) {
      for (const name of incomingCategories) {
        if (!categoryExists(name)) state.wordCategories.push(name);
      }
    }
    reconcileWordCategories();
    saveWordCategories();
    renderAll();
    renderAutoBackups();
    const after = state.words.length;
    const label = mode === "replace"
      ? `已替换为 ${after} 个单词`
      : `已合并：${before} → ${after} 个单词`;
    closeBackupDialog();
    showToast(label, "", null, 5000);
  }

  async function exportBackup() {
    await refreshWords();
    const payload = {
      app: "遮词",
      version: 1,
      exportedAt: new Date().toISOString(),
      words: state.words,
      categories: state.wordCategories
    };
    const date = new Date().toISOString().slice(0, 10);
    downloadText(`遮词备份-${date}.json`, JSON.stringify(payload, null, 2), "application/json");
    showToast("备份文件已导出");
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const incoming = Array.isArray(parsed) ? parsed : parsed.words;
      if (!Array.isArray(incoming)) throw new Error("备份文件格式不正确");
      const words = incoming.filter(isValidWord).map(normalizeWord);
      if (!words.length) throw new Error("这份备份里没有可导入的单词");
      const categories = Array.isArray(parsed.categories) ? parsed.categories : null;
      openBackupDialog(words, { from: "file", exportedAt: parsed.exportedAt, categories });
    } catch (error) {
      showToast(error.message || "无法读取备份文件");
    } finally {
      elements.backupInput.value = "";
    }
  }

  function showToast(message, actionLabel = "", callback = null, duration = 3800) {
    clearTimeout(toastTimer);
    toastCallback = callback;
    elements.toastMessage.textContent = message;
    elements.toastAction.hidden = !actionLabel;
    elements.toastAction.textContent = actionLabel || "撤销";
    elements.toast.classList.add("is-visible");
    toastTimer = window.setTimeout(() => {
      elements.toast.classList.remove("is-visible");
      toastCallback = null;
    }, duration);
  }

  let readerPrefetched = false;

  // 鼠标移上去、手指按下之前，先把阅读器那一页连同它的脚本和样式拉进缓存。
  // 真正跳转时不用等网络，过场才不会被一张静止的画面卡住。
  function prefetchReader() {
    if (readerPrefetched) return;
    readerPrefetched = true;
    fetch("./reader/", { credentials: "same-origin" })
      .then((response) => (response.ok ? response.text() : ""))
      .then((html) => {
        if (!html) return;
        const parsed = new DOMParser().parseFromString(html, "text/html");
        const base = new URL("./reader/", location.href);
        parsed.querySelectorAll("script[src], link[rel='stylesheet'][href]").forEach((node) => {
          const raw = node.getAttribute("src") || node.getAttribute("href");
          if (!raw) return;
          const link = document.createElement("link");
          link.rel = "prefetch";
          link.as = node.tagName === "SCRIPT" ? "script" : "style";
          link.href = new URL(raw, base).href;
          document.head.appendChild(link);
        });
      })
      .catch(() => {});
  }

  function bindEvents() {
    bindStudyUi();bindContextEditor();
    // 视频扩展的通道和取词入口：先装上，之后由扩展发消息推动。
    installVideoBridge();
    // 划词翻译：选中英文词/短语就地弹译文，可一键进生词卡（首页自己的文字也能划）。
    installSelectionTranslate();
    elements.videoCaptureOpen?.addEventListener("click", openVideoPending);
    elements.videoCaptureDismiss?.addEventListener("click", discardVideoPending);

    elements.videoGuideOpen?.addEventListener("click", openVideoGuideDialog);
    elements.videoGuideClose?.addEventListener("click", dismissVideoGuide);
    elements.closeVideoGuideDialog?.addEventListener("click", closeVideoGuideDialog);
    elements.videoGuideDialog?.addEventListener("click", (event) => {
      // 点遮罩关掉：dialog 自身收到 click 就等于点在背景上。
      if (event.target === elements.videoGuideDialog) closeVideoGuideDialog();
    });
    if (elements.videoGuideDownload) {
      fetch(elements.videoGuideDownload.getAttribute("href"), { method: "HEAD" })
        .then((response) => {
          const size = response.headers.get("content-length");
          if (size) reportVideoGuideSize(size);
        })
        .catch(() => { /* 拿不到大小就不显示，不影响下载 */ });
    }

    elements.viewButtons.forEach((button) => {
      button.addEventListener("click", () => setView(button.dataset.viewTarget));
    });

    const readerLinks = document.querySelectorAll('.reader-nav-link, .mobile-nav a[href="./reader/"]');
    readerLinks.forEach((link) => {
      ["pointerenter", "focus", "touchstart"].forEach((type) => {
        link.addEventListener(type, prefetchReader, { passive: true });
      });
    });

    elements.maskModeControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-mask-mode]");
      if (button) applyMaskMode(button.dataset.maskMode);
    });

    elements.searchInput.addEventListener("input", (event) => {
      state.search = event.target.value;
      resetStudyPaging();
      renderStudy();
    });

    elements.clearSearchButton.addEventListener("click", () => {
      state.search = "";
      state.studyTag = "";
      state.studyStarred = false;
      state.studyCategory = "all";
      state.studyStatus = "active";
      resetStudyPaging();
      elements.searchInput.value = "";
      renderStudy();
    });

    elements.studyTagFilter?.addEventListener("change", () => {
      state.studyTag = elements.studyTagFilter.value;
      resetStudyPaging();
      renderStudy();
    });

    elements.studyCategoryFilter?.addEventListener("change", () => {
      state.studyCategory = elements.studyCategoryFilter.value || "all";
      resetStudyPaging();
      renderStudy();
    });

    // 未掌握 / 已掌握：在同一个分类里换着看。
    elements.studyStatusControl?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-study-status]");
      if (!button) return;
      const next = button.dataset.studyStatus === "known" ? "known" : "active";
      if (next === state.studyStatus) return;
      state.studyStatus = next;
      resetStudyPaging();
      renderStudy();
    });

    // 导入时的分类下拉：选「新建分类」就开对话框，建完把新名字填回来。
    function bindImportCategorySelect(select, fallback = "") {
      if (!select) return;
      select.addEventListener("change", () => {
        if (select.value !== "__new__") return;
        select.value = fallback;
        openCategoryDialog("create", "", "", (name) => {
          refreshCategorySelect(select, name, true);
        });
      });
    }

    bindImportCategorySelect(elements.manualCategory);
    bindImportCategorySelect(elements.bookCategory);

    elements.candidateCategory?.addEventListener("change", () => {
      if (elements.candidateCategory.value === "__new__") {
        elements.candidateCategory.value = state.candidateCategory;
        openCategoryDialog("create", "", "", (name) => {
          state.candidateCategory = name;
          refreshCategorySelect(elements.candidateCategory, name, true);
        });
        return;
      }
      state.candidateCategory = elements.candidateCategory.value;
    });

    elements.studyStarredFilter?.addEventListener("click", () => {
      state.studyStarred = !state.studyStarred;
      resetStudyPaging();
      renderStudy();
    });

    elements.loadDemoButton.addEventListener("click", loadDemoWords);

    elements.studyMore?.addEventListener("click", () => {
      state.studyLimit = (Number(state.studyLimit) || STUDY_CARD_PAGE) + STUDY_CARD_PAGE;
      renderStudy();
    });

    elements.bookShelf.addEventListener("click", (event) => {
      const button = event.target.closest("[data-book-open]");
      if (button) openBook(button.dataset.bookOpen);
    });
    elements.bookBackButton.addEventListener("click", closeBook);
    elements.bookSearchInput.addEventListener("input", (event) => setBookQuery(event.target.value));
    elements.bookFilterControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-book-filter]");
      if (button) setBookFilter(button.dataset.bookFilter);
    });
    elements.bookSortControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-book-sort]");
      if (button) setBookSort(button.dataset.bookSort);
    });
    elements.bookSelectPageButton.addEventListener("click", toggleBookPageSelection);
    elements.bookAddButton.addEventListener("click", addBookSelection);
    elements.bookMoreButton.addEventListener("click", () => {
      state.books.pageSize += BOOK_PAGE_SIZE;
      renderBookList();
    });
    elements.bookRetryButton.addEventListener("click", () => {
      const book = getActiveBook();
      if (book) loadBook(book);
    });
    elements.bookWordList.addEventListener("change", (event) => {
      const input = event.target.closest("[data-book-word]");
      if (!input) return;
      if (input.checked) state.books.selected.add(input.dataset.bookWord);
      else state.books.selected.delete(input.dataset.bookWord);
      input.closest(".book-word")?.classList.toggle("is-selected", input.checked);
      updateBookToolbar();
    });

    elements.wordGrid.addEventListener("click", (event) => {
      const speakTarget = event.target.closest("[data-speak]");
      if (speakTarget) {
        event.preventDefault();
        event.stopPropagation();
        speak(speakTarget.dataset.speak);
        return;
      }

      const maskBlock = event.target.closest("[data-mask-group]");
      if (maskBlock) {
        // 手动点开了就别再倒数，免得几秒后又自动「揭开」一次看着像抽风。
        clearRevealTimer();
        if(maskBlock.querySelector(".missing-meaning")){
          const word=getWordById(maskBlock.closest("[data-word-id]")?.dataset.wordId);
          if(word) openEditDialog(word);
          return;
        }
        dropCountingState(maskBlock.closest(".word-card"));
        setMaskGroup(
          maskBlock.dataset.maskGroup,
          !maskBlock.classList.contains("is-hidden"),
          maskBlock.closest(".word-card")
        );
        return;
      }

      const actionButton = event.target.closest("[data-action]");
      if (!actionButton) return;
      const card = actionButton.closest("[data-word-id]");
      const word = getWordById(card?.dataset.wordId);
      if (!word) return;
      const action=actionButton.dataset.action;
      if(action==="practice" || action==="compare" || action==="research") startRound({word,pair:action==="compare",medical:action==="research"});
      if(action==="source"){
        const c=learn.contexts(word)[0];
        if(c?.docId) {
          const url=new URL("./reader/",location.href);
          url.search=new URLSearchParams({doc:c.docId,at:c.blockId || "",card:word.id,clip:"0"});
          window.open(url.href,"_blank","noopener,noreferrer");
        }
      }
      if(action==="known") {
        const pos=Array.from(elements.wordGrid.children).indexOf(card);
        markKnown(word);
        focusAfterCard(pos);
      }
      if (actionButton.dataset.action === "restore") restoreWord(word);
      if (actionButton.dataset.action === "star") setWordStar(word.id);
      if (actionButton.dataset.action === "delete") removeWord(word);
      if (actionButton.dataset.action === "edit") openEditDialog(word);
      if (actionButton.dataset.action === "ai-enrich") aiEnrichWord(word);
    });

    elements.wordGrid.addEventListener("keydown", (event) => {
      const speakTarget = event.target.closest("[data-speak]");
      if (speakTarget && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        speak(speakTarget.dataset.speak);
        return;
      }
      const maskBlock = event.target.closest("[data-mask-group]");
      if (maskBlock && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        clearRevealTimer();
        if(maskBlock.querySelector(".missing-meaning")){
          const word=getWordById(maskBlock.closest("[data-word-id]")?.dataset.wordId);
          if(word) openEditDialog(word);
          return;
        }
        dropCountingState(maskBlock.closest(".word-card"));
        setMaskGroup(
          maskBlock.dataset.maskGroup,
          !maskBlock.classList.contains("is-hidden"),
          maskBlock.closest(".word-card")
        );
      }
    });

    elements.autoNextToggle.addEventListener("click", toggleAutoNext);
    elements.revealToggle.addEventListener("click", toggleReveal);
    elements.revealDelayControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-reveal-delay]");
      if (!button) return;
      const key = button.dataset.revealDelay;
      if (key !== "custom") {
        setRevealDelay(Number(key));
        return;
      }
      // 从预设切到自定义：先给个能改的数，再把人引到输入框。
      const current = revealDelaySeconds();
      setRevealDelay(current && current !== 2 && current !== 5 ? current : 8);
      elements.revealCustomInput.focus();
      elements.revealCustomInput.select();
    });
    elements.revealCustomInput.addEventListener("change", () => {
      const value = clampRevealSeconds(elements.revealCustomInput.value);
      setRevealDelay(value || 5);
      elements.revealCustomInput.value = String(revealDelaySeconds());
    });
    elements.revealNextControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-reveal-next]");
      if (!button) return;
      const key = button.dataset.revealNext;
      if (key !== "custom") {
        setRevealNext(Number(key));
        if (!Number(key)) showToast("揭开后停在当前这张，由你自己翻");
        return;
      }
      // 切到自定义：先给个能直接改的数，再把焦点送进输入框。
      const current = revealNextSeconds();
      setRevealNext(current && current !== 2 && current !== 5 ? current : 3);
      elements.revealNextInput.focus();
      elements.revealNextInput.select();
    });
    elements.revealNextInput.addEventListener("change", () => {
      const value = clampRevealSeconds(elements.revealNextInput.value);
      setRevealNext(value || 3);
      elements.revealNextInput.value = String(revealNextSeconds());
    });
    elements.pagerPrev.addEventListener("click", () => moveStudy(-1));
    elements.pagerNext.addEventListener("click", () => moveStudy(1));

    document.addEventListener("keydown", (event) => {
      if(elements.studyPager.hidden || state.currentView!=="study" || roundActive || document.querySelector("dialog[open]")) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target.closest("input, textarea, select, [contenteditable='true']")) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      moveStudy(event.key === "ArrowRight" ? 1 : -1);
    });

    document.querySelectorAll("[data-import-tab]").forEach((button) => {
      button.addEventListener("click", () => setImportTab(button.dataset.importTab));
    });

    elements.loadSampleTextButton.addEventListener("click", () => {
      elements.importText.value = SAMPLE_TEXT;
      elements.sourceInput.value = "示例文章";
      elements.importText.focus();
    });

    elements.extractTextButton.addEventListener("click", () => {
      const text = elements.importText.value.trim();
      if (!text) {
        showToast("先粘贴一段英文文本");
        elements.importText.focus();
        return;
      }
      extractCandidates(text, elements.sourceInput.value.trim() || "粘贴文本");
    });

    elements.candidateSummary.addEventListener("click", (event) => {
      if (!event.target.closest("[data-skip-toggle]")) return;
      state.skipOpen = !state.skipOpen;
      updateCandidateSummary();
    });

    elements.candidateList.addEventListener("change", (event) => {
      const row = event.target.closest("[data-candidate-key]");
      if (!row) return;
      const candidate = state.candidates.find((item) => item.key === row.dataset.candidateKey);
      if (!candidate) return;
      if (event.target.matches("[data-candidate-check]")) {
        candidate.selected = event.target.checked;
      }
      if (event.target.matches("[data-candidate-meaning]")) {
        candidate.meaning = event.target.value.trim();
      }
      updateCandidateSummary();
    });

    elements.candidateList.addEventListener("input", (event) => {
      if (!event.target.matches("[data-candidate-meaning]")) return;
      const row = event.target.closest("[data-candidate-key]");
      const candidate = state.candidates.find((item) => item.key === row?.dataset.candidateKey);
      if (candidate) candidate.meaning = event.target.value.trim();
      refreshFillMeaningsButton();
    });

    elements.toggleAllCandidatesButton.addEventListener("click", () => {
      const shouldSelect = state.candidates.some((candidate) => !candidate.selected);
      state.candidates.forEach((candidate) => {
        candidate.selected = shouldSelect;
      });
      renderCandidates();
    });

    const consent=document.getElementById("externalMeanings");
    consent.checked=onlineMeanings();
    consent.addEventListener("change",()=>{
      if(!writeLocal("cizhe.consent.mymemory.v1",consent.checked?"yes":"no","联网选项")) consent.checked=onlineMeanings();
      meaningRequests.clear();
      showToast(consent.checked?"本机查不到时可向 MyMemory 查询词条。点补全释义开始查询。":"仅使用本机词表。");
    });
    elements.addCandidatesButton.addEventListener("click", addSelectedCandidates);
    elements.generateCandidatesAIButton.addEventListener("click", aiEnrichSelectedCandidates);
    // 自动补全撞上翻译接口限流、或者单词本身查不到时，用户不用重新导入，点这个续补。
    elements.fillMeaningsButton.addEventListener("click", () => {
      if (state.meaningFill) return;
      translateCandidateMeanings(state.candidates);
    });

    elements.proofreadButton.addEventListener("click", () => {
      if (state.review.issues.length) {
        openReviewDialog();
        return;
      }
      proofreadCandidates({ auto: false });
    });
    document.querySelector("#reviewCloseButton").addEventListener("click", closeReviewDialog);
    document.querySelector("#reviewLaterButton").addEventListener("click", closeReviewDialog);
    elements.reviewSaveButton.addEventListener("click", applyReviewChoices);
    elements.reviewAcceptAllButton.addEventListener("click", () => {
      state.review.issues.forEach((issue) => {
        issue.choice = "accept";
      });
      renderReviewList();
    });
    elements.reviewList.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-review-choice]");
      if (!chip) return;
      const card = chip.closest("[data-review-index]");
      setReviewChoice(Number(card?.dataset.reviewIndex), chip.dataset.reviewChoice);
    });
    elements.reviewList.addEventListener("input", (event) => {
      const field = event.target.closest("[data-review-field]");
      if (!field) return;
      const card = field.closest("[data-review-index]");
      const issue = state.review.issues[Number(card?.dataset.reviewIndex)];
      if (!issue) return;
      if (field.dataset.reviewField === "term") issue.customTerm = field.value;
      else issue.customMeaning = field.value;
    });
    elements.reviewList.addEventListener("scroll", syncReviewFade, { passive: true });
    elements.reviewDialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      closeReviewDialog();
    });
    elements.reviewDialog.addEventListener("click", (event) => {
      if (event.target === elements.reviewDialog) closeReviewDialog();
    });

    elements.apiSettingsButton.addEventListener("click", () => openSettingsDialog("ai"));
    elements.settingsButton.addEventListener("click", () => openSettingsDialog(lastSettingsTab));
    elements.closeSettingsButton.addEventListener("click", () => elements.settingsDialog.close());
    elements.settingsDialog.addEventListener("click", (event) => {
      if (event.target === elements.settingsDialog) elements.settingsDialog.close();
    });
    elements.changelogButton.addEventListener("click", openChangelogDialog);
    elements.changelogClose.addEventListener("click", () => elements.changelogDialog.close());
    elements.changelogDialog.addEventListener("click", (event) => {
      if (event.target === elements.changelogDialog) elements.changelogDialog.close();
    });
    elements.releaseConfirm.addEventListener("click", () => elements.releaseDialog.close());
    elements.releaseClose.addEventListener("click", () => elements.releaseDialog.close());
    elements.releaseLogButton.addEventListener("click", openChangelogDialog);
    // 关掉弹窗（点 ×、按 Esc、点遮罩）都算看过了，别再重复弹。
    elements.releaseDialog.addEventListener("close", markReleaseSeen);
    elements.settingsTabs.forEach((button, index) => {
      button.addEventListener("click", () => setSettingsTab(button.dataset.settingsTab));
      button.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const step = event.key === "ArrowRight" ? 1 : -1;
        const next = elements.settingsTabs[(index + step + elements.settingsTabs.length) % elements.settingsTabs.length];
        setSettingsTab(next.dataset.settingsTab);
        next.focus();
      });
    });
    elements.apiPreset.addEventListener("change", () => applyApiPreset(elements.apiPreset.value));
    elements.apiKey.addEventListener("input", updateKeyPrefixHint);
    elements.testApiButton.addEventListener("click", testApiConnection);
    elements.saveApiButton.addEventListener("click", saveApiSettings);
    elements.refreshApiButton.addEventListener("click", () => refreshConnection());
    elements.meaningLevelSelect.addEventListener("change", () => {
      state.api.roles.meaning.level = elements.meaningLevelSelect.value;
      saveApiConfig();
    });
    elements.proofreadLevelSelect.addEventListener("change", () => {
      state.api.roles.proofread.level = elements.proofreadLevelSelect.value;
      saveApiConfig();
    });
    elements.meaningModelSelect.addEventListener("change", () => {
      state.api.roles.meaning.model = elements.meaningModelSelect.value;
      saveApiConfig();
    });
    elements.proofreadModelSelect.addEventListener("change", () => {
      state.api.roles.proofread.model = elements.proofreadModelSelect.value;
      saveApiConfig();
    });

    elements.themeControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-theme-choice]");
      if (button) setDisplaySetting("theme", button.dataset.themeChoice);
    });
    elements.systemLightControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-system-light]");
      if (button) setDisplaySetting("systemLight", button.dataset.systemLight);
    });
    elements.systemDarkControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-system-dark]");
      if (button) setDisplaySetting("systemDark", button.dataset.systemDark);
    });
    elements.typeScaleControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-type-scale]");
      if (button) setDisplaySetting("typeScale", button.dataset.typeScale);
    });
    elements.densityControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-density]");
      if (button) setDisplaySetting("density", button.dataset.density);
    });
    elements.motionToggle.addEventListener("click", () => {
      setDisplaySetting("motion", state.settings.motion === false);
    });
    elements.pageTransitionControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-page-transition]");
      if (button) setDisplaySetting("pageTransition", button.dataset.pageTransition);
    });
    elements.displayChecks.forEach((input) => {
      input.addEventListener("change", () => {
        setDisplaySetting(input.dataset.displayToggle, input.checked, { rerender: true });
      });
    });
    elements.settingsMaskControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-mask-mode]");
      if (button) applyMaskMode(button.dataset.maskMode);
    });
    elements.resetDisplayButton.addEventListener("click", resetDisplaySettings);

    if (themeMedia) {
      const onSchemeChange = () => {
        if (state.settings.theme === "system") applyDisplayPreferences();
      };
      if (themeMedia.addEventListener) themeMedia.addEventListener("change", onSchemeChange);
      else if (themeMedia.addListener) themeMedia.addListener(onSchemeChange);
    }

    document.querySelector("#takePhotoButton").addEventListener("click", () => elements.cameraInput.click());
    document.querySelector("#choosePhotoButton").addEventListener("click", () => elements.photoInput.click());
    document.querySelector("#chooseAnotherPhotoButton").addEventListener("click", () => {
      elements.photoPreview.hidden = true;
      elements.photoDrop.hidden = false;
    });
    elements.cameraInput.addEventListener("change", () => {
      const file = elements.cameraInput.files[0];
      elements.cameraInput.value = "";
      openCropEditor(file);
    });
    elements.photoInput.addEventListener("change", () => {
      const file = elements.photoInput.files[0];
      elements.photoInput.value = "";
      openCropEditor(file);
    });

    elements.ocrLangControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-ocr-lang]");
      if (button) applyOcrLang(button.dataset.ocrLang);
    });

    elements.cropFrame.addEventListener("pointerdown", startCropDrag);
    elements.cropFrame.addEventListener("pointermove", moveCropDrag);
    elements.cropFrame.addEventListener("pointerup", endCropDrag);
    elements.cropFrame.addEventListener("pointercancel", endCropDrag);
    document.querySelector("#cropRotateLeft").addEventListener("click", () => rotateCrop(-90));
    document.querySelector("#cropRotateRight").addEventListener("click", () => rotateCrop(90));
    elements.cropModeControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-crop-mode]");
      if (button) setCropMode(button.dataset.cropMode);
    });
    elements.cropFindEdgeButton.addEventListener("click", findCropEdge);
    document.querySelector("#cropResetButton").addEventListener("click", resetCropBox);
    document.querySelector("#cropConfirmButton").addEventListener("click", confirmCrop);
    document.querySelector("#cropCancelButton").addEventListener("click", closeCropDialog);
    document.querySelector("#cropCloseButton").addEventListener("click", closeCropDialog);
    elements.cropDialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      closeCropDialog();
    });
    elements.cropDialog.addEventListener("click", (event) => {
      if (event.target === elements.cropDialog) closeCropDialog();
    });
    window.addEventListener("resize", () => {
      if (state.crop && elements.cropDialog.open) {
        fitCropCanvas();
        layoutCropBox();
      }
    });

    elements.manualWordForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const term = elements.manualTerm.value.trim();
      if (!term) return;
      let meaning = elements.manualMeaning.value.trim();
      if (!meaning) meaning = BUILT_IN_MEANINGS[term.toLowerCase()] || "";
      const category = ensureCategory(elements.manualCategory?.value || "");
      const word = normalizeWord({
        id: makeId(),
        term,
        meaning,
        context: elements.manualContext.value.trim(),
        source: "手动添加",
        category,
        status: "active",
        createdAt: new Date().toISOString()
      });
      const result=learn.store(state.words,word);
      if(result.kind==="same" || result.kind==="deleted"){showToast(result.kind==="same"?"词库中已经有这条记录，填写新原句可追加。":"此词已移除，可从归档恢复。");return;}
      if(!await saveWords()) return;
      renderAll();
      elements.manualWordForm.reset();
      showToast(result.kind==="new"?`“${word.term}”已加入生词卡`:`已更新“${word.term}”的语境`);
      setView("study");
      if(!result.word.meaning) hydrateMissingMeanings([result.word]);
    });

    document.getElementById("archiveNext").addEventListener("click",()=>{archiveLimit+=80;renderArchive();});
    elements.archiveFilterControl.addEventListener("click", (event) => {
      const button = event.target.closest("[data-archive-filter]");
      if (!button) return;
      archiveLimit=80;
      state.archiveFilter = button.dataset.archiveFilter;
      elements.archiveFilterControl.querySelectorAll("button").forEach((item) => {
        item.classList.toggle("is-selected", item === button);
      });
      renderArchive();
    });

    elements.archiveGroupControl?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-archive-group]");
      if (!button) return;
      archiveLimit=80;
      state.archiveGroup = button.dataset.archiveGroup === "alpha" ? "alpha" : "time";
      saveArchiveGroup(state.archiveGroup);
      renderArchive();
    });

    elements.archiveList.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      const row = button.closest("[data-word-id]");
      const word = getWordById(row?.dataset.wordId);
      if (!word) return;
      const action = button.dataset.action;
      if (action === "restore") restoreWord(word);
      if (action === "soft-delete") softDeleteArchiveWord(word);
      if (action === "permanent-delete") permanentlyDeleteWord(word);
    });

    elements.wordsStatusControl?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-words-status]");
      if (!button) return;
      state.wordsStatus = button.dataset.wordsStatus;
      resetWordsLimits();
      elements.wordsStatusControl.querySelectorAll("button").forEach((item) => {
        item.classList.toggle("is-selected", item === button);
      });
      renderWordsView();
    });

    elements.wordsSearch?.addEventListener("input", () => {
      state.wordsQuery = elements.wordsSearch.value;
      resetWordsLimits();
      renderWordsView();
    });

    elements.wordsTagFilter?.addEventListener("change", () => {
      state.wordsTag = elements.wordsTagFilter.value;
      resetWordsLimits();
      renderWordsView();
    });

    elements.wordsStarredFilter?.addEventListener("click", () => {
      state.wordsStarred = !state.wordsStarred;
      resetWordsLimits();
      renderWordsView();
    });

    // 按钮直接传事件对象，得包一层，否则 scopeKey 会收到 MouseEvent。
    elements.deckButton?.addEventListener("click", () => openDeckDialog());
    elements.deckClose?.addEventListener("click", () => elements.deckDialog.close());
    elements.deckCancel?.addEventListener("click", () => elements.deckDialog.close());
    elements.deckExport?.addEventListener("click", exportDeck);
    elements.deckName?.addEventListener("input", () => {
      state.deckName = elements.deckName.value;
    });
    elements.deckFormatControl?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-deck-format]");
      if (!button || button.dataset.deckFormat === state.deckFormat) return;
      state.deckFormat = button.dataset.deckFormat;
      renderDeckDialog();
    });

    // 分组方式：分类（用户自己建的盒子）和来源（哪篇文章、哪本词书）随时切。
    elements.wordsGroupByControl?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-words-groupby]");
      if (!button || button.dataset.wordsGroupby === state.wordsGroupBy) return;
      // 只认表里这三种，别的一律退回按分类。
      const mode = button.dataset.wordsGroupby;
      state.wordsGroupBy = ["category", "source", "time"].includes(mode) ? mode : "category";
      resetWordsLimits();
      renderWordsView();
    });

    elements.wordsNewCategory?.addEventListener("click", () => openCategoryDialog("create"));

    // 每组头上的「导出这组」：筛选条件保留，范围收到这一组。
    elements.wordsGroups?.addEventListener("click", (event) => {
      const exportButton = event.target.closest("[data-words-export]");
      if (!exportButton) return;
      openDeckDialog(exportButton.dataset.wordsExportType || "category", exportButton.dataset.wordsExport);
    });

    elements.wordsGroups?.addEventListener("click", (event) => {
      const editButton = event.target.closest("[data-category-edit]");
      if (editButton) {
        openCategoryDialog("rename", editButton.dataset.categoryEdit);
        return;
      }
      const deleteButton = event.target.closest("[data-category-delete]");
      if (deleteButton) deleteCategory(deleteButton.dataset.categoryDelete);
    });

    elements.wordsGroups?.addEventListener("click", (event) => {
      const starButton = event.target.closest("[data-word-star]");
      if (starButton) setWordStar(starButton.dataset.wordStar);
    });

    elements.wordsGroups?.addEventListener("click", (event) => {
      const removeButton = event.target.closest("[data-tag-remove]");
      if (!removeButton) return;
      removeWordTag(removeButton.dataset.tagRemove, removeButton.dataset.tagValue);
    });

    elements.wordsGroups?.addEventListener("click", (event) => {
      const groupsMore = event.target.closest("[data-words-groups-more]");
      if (groupsMore) {
        state.wordsGroupLimit = (Number(state.wordsGroupLimit) || WORDS_GROUP_PAGE)
          + (Number(groupsMore.dataset.wordsGroupsMore) || WORDS_GROUP_PAGE);
        renderWordsView();
        return;
      }
      const button = event.target.closest("[data-words-more]");
      if (!button) return;
      const key = button.dataset.wordsMore;
      const step = Number(button.dataset.wordsMoreStep) || 100;
      state.wordsLimits[key] = (Number(state.wordsLimits[key]) || 100) + step;
      renderWordsView();
    });

    // 标签输入在 blur / 回车时落一条；不用 input 事件，免得每敲一个字都写一次 localStorage。
    elements.wordsGroups?.addEventListener("change", (event) => {
      const input = event.target.closest("[data-word-tag]");
      if (!input) return;
      addWordTag(input.dataset.wordTag, input.value);
      input.value = "";
    });

    elements.wordsGroups?.addEventListener("keydown", (event) => {
      const input = event.target.closest("[data-word-tag]");
      if (!input || event.key !== "Enter") return;
      // 回车先落标签再挪焦点，别让它把值提交给别处。
      event.preventDefault();
      addWordTag(input.dataset.wordTag, input.value);
      input.value = "";
    });

    // 行里的分类下拉：选「＋ 新建分类…」时开对话框，建完自动归到这个词。
    elements.wordsGroups?.addEventListener("change", (event) => {
      const select = event.target.closest("[data-word-category]");
      if (!select) return;
      const id = select.dataset.wordCategory;
      if (select.value === "__new__") {
        openCategoryDialog("create", "", id);
        return;
      }
      setWordCategory(id, select.value);
    });

    // 分类对话框
    elements.categoryDialogSave?.addEventListener("click", submitCategoryDialog);
    elements.categoryDialogCancel?.addEventListener("click", closeCategoryDialog);
    elements.categoryDialogClose?.addEventListener("click", closeCategoryDialog);
    elements.categoryDialogDelete?.addEventListener("click", () => {
      if (!pendingCategory || pendingCategory.mode !== "rename") return;
      const name = pendingCategory.name;
      closeCategoryDialog();
      deleteCategory(name);
    });
    elements.categoryDialogName?.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      submitCategoryDialog();
    });
    elements.categoryDialog?.addEventListener("click", (event) => {
      if (event.target === elements.categoryDialog) closeCategoryDialog();
    });
    elements.categoryDialog?.addEventListener("cancel", () => {
      pendingCategory = null;
    });

    elements.editForm.addEventListener("submit",async event=>{
      event.preventDefault();
      if (event.submitter?.value === "cancel") {
        elements.editDialog.close();
        return;
      }
      if(await saveEditedWord()) elements.editDialog.close();
    });

    elements.editDialog.addEventListener("click", (event) => {
      if (event.target === elements.editDialog) elements.editDialog.close();
    });

    elements.exportButton.addEventListener("click", exportBackup);
    elements.importBackupButton.addEventListener("click", () => elements.backupInput.click());
    elements.backupInput.addEventListener("change", () => importBackup(elements.backupInput.files[0]));

    elements.backupMergeButton.addEventListener("click", () => applyBackup("merge"));
    elements.backupReplaceButton.addEventListener("click", () => applyBackup("replace"));
    elements.backupCancelButton.addEventListener("click", closeBackupDialog);
    elements.backupCloseButton.addEventListener("click", closeBackupDialog);
    elements.backupDialog.addEventListener("cancel", () => {
      pendingBackup = null;
    });
    elements.backupDialog.addEventListener("click", (event) => {
      if (event.target === elements.backupDialog) closeBackupDialog();
    });

    elements.autoBackupNow?.addEventListener("click", async () => {
      try {
        const record = await writeAutoBackup();
        if (!record) {
          showToast("词库还是空的，先添加几个单词");
          return;
        }
        showToast(record.skipped ? "和上一份备份一致，没有重复保存" : "已在这台设备留存一份备份");
      } catch {
        showToast("本机备份失败，浏览器可能不允许存储");
      }
    });

    elements.wordStoreSwitch?.addEventListener("click", () => {
      location.href="./reader/?backup=1";
    });

    elements.autoBackupList?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-backup-restore]");
      if (!button) return;
      const id = button.dataset.backupRestore;
      readAutoBackups()
        .then((list) => {
          const item = list.find((entry) => entry.id === id);
          if (!item || !item.payload || !Array.isArray(item.payload.words)) {
            showToast("这份备份已经读不到了");
            return;
          }
          openBackupDialog(
            item.payload.words.map(normalizeWord),
            { from: "auto", createdAt: item.createdAt, categories: item.payload.categories }
          );
        })
        .catch(() => showToast("读取本机备份失败"));
    });

    elements.toastAction.addEventListener("click", () => {
      const callback = toastCallback;
      toastCallback = null;
      elements.toast.classList.remove("is-visible");
      if (callback) callback();
    });

    // 首页顶部的教程提示条：看过或手动关掉后不再出现
    const guideTipbar = document.querySelector("#guideTipbar");
    if (guideTipbar) {
      let dismissed = false;
      try {
        dismissed = localStorage.getItem(GUIDE_TIP_KEY) === "dismissed";
      } catch (error) {
        dismissed = false;
      }
      const dismissGuideTip = () => {
        guideTipbar.hidden = true;
        try {
          localStorage.setItem(GUIDE_TIP_KEY, "dismissed");
        } catch (error) {
          // 隐私模式下写不进去也没关系，本次会话先藏起来
        }
      };
      if (dismissed) guideTipbar.hidden = true;
      document.querySelector("#guideTipbarClose")?.addEventListener("click", dismissGuideTip);
      guideTipbar.querySelector(".guide-tipbar-link")?.addEventListener("click", dismissGuideTip);
    }
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  function applyPreviewParameters() {
    const params = new URLSearchParams(location.search);
    return params.get("view");
  }

  (() => {
    initWordCategories();
    bindEvents();
    refreshImportCategorySelects();
    const apiDeepLink = new URLSearchParams(location.search).get("api") === "1";
    const requestedView = applyPreviewParameters();
    renderAll();
    if (["study","import","archive","words","books"].includes(requestedView)) {
      setView(requestedView);
    }
    if(new URLSearchParams(location.search).get("demo")==="1" && state.words.length) startRound({demo:true});
    if (apiDeepLink) {
      window.setTimeout(openApiDialog, 100);
    }
    // 等首屏铺完再看更新：刚进来就叠一个弹窗，会跟首页的过场动画抢同一帧。
    window.setTimeout(maybeShowRelease, 700);
    registerServiceWorker();
    ensurePersistentStorage().then(() => reportStorageUsage());
    runAutoBackupIfDue().catch(() => {});
    renderAutoBackups().catch(() => {});
    renderWordStoreCard();
    initAccount();
  })();
}).catch(window.CizheLibrary.problem);
