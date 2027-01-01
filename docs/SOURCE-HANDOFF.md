# 遮词源码与交接说明

首页 v64，阅读器 v103，浏览器扩展 3.7.4。静态 HTML、CSS 和 JavaScript。无打包步骤。运行、导入和回退见[站点 README](../README.md)。

## 主要入口

| 文件 | 维护内容 |
| --- | --- |
| `index.html`、`app.js` | 生词卡、词汇、词书、导入、归档、词库快照和视频消息 |
| `study.css` | 收起筛选、手机单卡、归档和导入页面的响应式布局 |
| `vendor/learning.js` | 语境、词形边界、短语遮挡、本机词表、复习时间和视频地址 |
| `vendor/selection-translate.js`、`selection-translate.css` | 两页共用的划词翻译内核：触发时机、选区浮层定位、加入生词卡的按钮状态（不碰存储，查词与写库由宿主注入） |
| `vendor/recall.js` 与 `recall.css` | 两页共用的原句练习、示例、提示、对照和撤销 |
| `vendor/library.js` | 按当前账号选库、迁移、字段合并、跨页更新及事务 |
| `reader/index.html`、`app.js` 与 `reading.css` | 阅读、原句定位、手动收词、段落练习、完整备份与替换前副本 |
| `reader/sync.js` | 阅读资料的发送队列、重试及增量同步 |
| `vendor/cloud-adapter.js` 与 `cloud.config.js` | 原包云适配器和公开前端配置 |
| `guide.html`、`vendor/onboard.js`、`reader/onboard-steps.js` | 使用教程与手动进入的引导 |
| `serve.ps1`、`start-preview.cmd` | 本机静态预览，默认仅绑定本机 |

## 本机存储

两页通过 `CizheLibrary.ready` 取同一个空间。旧版同步元数据只有一个可识别用户时，把未加前缀的旧库保留给该用户。两边用户不一致或缺失时，旧库保留给访客。其他空间使用独立前缀。登录身份不明确时先提示，不能把上一账号的待写入内容直接交给另一账号。

- IndexedDB `cizhe-reader` 版本 8 及各账号对应库保留原有阅读表，新增 `library`、`outbox`、`readingPrefs`。`library["words"]` 保存修订号、词数组、待上传状态，以及视频待选和已接收标识。旧版 localStorage 词条和启用中的 `cizhe-store` 在首次启动时迁移，原数据不主动删除。
- 普通修改用 `change` 在事务内取最新词库。首页以 `applyDelta` 提交本页实际改动，避免把未刷新的全量快照覆盖到新数据上。恢复、跨页更新和同步写入均有各自来源。提交后通过 BroadcastChannel 或存储事件通知。仅在该次修订仍是最新版时清除上传标记。
- 词条保留 `context`、`source`、`meaning` 等旧字段。`contexts` 存不同原句、句中义、来源、选中词形与位置、文档段落或视频定位。`review` 记录上次结果、提示、间隔、下次到期时间和语境索引。`updatedAt` 参与冲突处理；掌握状态不随一次自评自动改变。
- `collectBackupData` 使用同一只读事务读取完整备份。大文件导出为同组多个 JSON。`parseBackupFiles` 校验分卷归属和完整性。`restoreAll` 按模式在单一读写事务中更新词库、文档、附件、译文、问答、批注、概览、阅读记录和待发变更。非空库替换前的资料保留在 `readingPrefs["beforeReplace.v1"]`，可从完整备份对话框恢复或删除。事务失败不保留部分结果。
- 关闭旧版页面后再升级。旧版不认识 v8 的数据库和新字段。回退应先另存两份新版备份，并在独立来源试恢复，不要直接降级覆盖正在使用的浏览器数据库。

## 划词翻译（v64）

```text
选中英文词/短语（松开鼠标或键盘选区停稳）→ 内核在选区旁弹浮层 → 宿主查词
  → 点「＋ 生词卡」→ 宿主写库（首页 saveWords / 阅读器 captureWords / 扩展队列 → 站点 ingest）
```

- 内核 `vendor/selection-translate.js`：`CizheSelection.mount(host)`。只认英文、1–6 个词、≤80 字符，整句拖选不弹；`ignore(node)` 排除输入框、弹窗、引导层、译文栏。浮层定位 `placePopover` 默认贴选区下方，下面放不下翻到上方，左右夹在视口内。同一页只留一个实例。
- 宿主接口：`lookup(term, info)` 返回 `{text, source}`；`exists(term)` 同步返回 `{status}`（`active` / `known` / `deleted`）；`add(payload)` 返回 `{added, merged?, restored?, reason?}`；`locate(range, term)` 可返回 `{context, meta}` 覆盖默认截句；`source` 可为字符串或函数；`onOpen` 是「去生词卡」的跳转。`info` = `{term, context, source, meta}`。
- 首页宿主在 `app.js` 的 `installSelectionTranslate()` / `addSelectionWord()`：查词走 `translateWord`（`lookupMeaning` 现在额外返回 `source`: `builtin` / `local` / `online`），写库走 `state.words` + `saveWords()`，来源 `划词 · 网页`，分类 `划词`；和视频取词共用 `findVideoDuplicate`（词形还原）。
- 阅读器宿主在 `reader/app.js` 的 `installSelectionTranslate()` 及助手 `selectionIgnored` / `selectionBlockContext` / `selectionExists` / `selectionLookup` / `addSelectionWord`：上下文用 `sentenceAt`（`meta` 带 `blockId` / `start` / `end` / `quoteAt`），写库走 `newReaderWord` + `captureWords`，来源 `划词 · <文档名>`，并在 `category` 记 `划词`。查词：`localWordEntry`（阅读器自建词表索引，同时读 `data/wordbooks/*.txt` 第二列释义与第三列音标）→ 用户勾过 `cizhe.consent.mymemory.v1` 才查 MyMemory。
- 阅读器查词栏（v103）：`lookupBookIndex()` 一次读五本词表（medical / cet6 / cet4 / kaoyan / gaokao），索引 `term → {meaning, phonetic}`，`localWordEntry(term)` 供查词自动补全、`#offlineLookup` 与划词宿主共用；`normalizePhonetic()` 只留 IPA 本身，`setLookupPhonetic()` 写入 `#lookupPhonetic`（显示为 `/…/`），`clearLookupPhonetic()` 在换词/关面板时清空。`#lookupSpeakButton` 调 `speak()`（`speechSynthesis`，en-US，rate 0.88）；`generateLookup` 的 JSON 多了 `phonetic`，`newReaderWord` 带 `phonetic` 入库，`#closeLookupButton` 会 `cancel()` 朗读。
- 扩展（`cizhe-video` 3.7.4）：`selection-core.js`（内核拷贝，与站点 `vendor/selection-translate.js` 同源）+ `selection.js`（宿主）+ `selection-core.css`，在全部 http/https 页面生效，但排除 YouTube、遮词站点、`127.0.0.1:8791`，并且页面已挂站点版划词（含 `selection-translate.css`）时自动退出。后台 `cizheSelLookup` 查 MyMemory 并缓存到 `cizhe.sel.cache.v1`（30 天 / 400 条），`cizheSelAdd` 把条目（`kind:"selection"`）并入 `cizhe.queue.v1` 并尝试立刻 `cizheRelay` 给站点页，`cizheOpenSite` 切到或新开 `https://shiganxi-haha.github.io/cizhe/?view=study`。站点桥 `site-bridge.js` 的 `pageReady()` 只缓存成功、不缓存失败：站点自己的脚本要等 `CizheLibrary.ready` 才挂上消息监听，刚开页第一次 `ping` 可能没人应，`flush()` 会隔 700ms 重试（最多 5 次），就绪后再灌队列。
- 站点 `ingestVideoItems` 按 `kind === "selection"` 分流：`sanitizeSelectionItem` 校验（`SELECTION_TERM_RE`：≤6 个词）→ 直接入库（不进待选区、不记 `seen`，删掉后可再收），分类 `划词`，来源带 `划词 · ` 前缀；同词再次收到时追加原句。`selectionAdded` 由 `lib.change` 的返回值带出（回调里声明、外面解构），不要在外层直接引用回调内的变量。

## 联网边界

按需加载 PDF.js、Mammoth 和 Tesseract.js 5.1.1，失败可重试。静态词表在站点目录内。MyMemory 查询默认关闭，选择允许后只发送未命中词条。AI 请求可能带上下文，配置的密钥默认不持久化。禁止在浏览器代码里放服务端凭据或用户密钥。
## 阅读器核心入口

主要逻辑都在 `reader/app.js`：

- `renderTranslations()`：切换原文、上下对照、左右对照、仅译文
- `renderPdfPairedView()`：PDF 沉浸式左右对照布局
- `renderPdfPreviewPage()`：渲染 PDF Canvas、文本层和 Block 热区
- `focusReaderBlock()`：点击或选中后定位对应段落
- `locatePdfSelectionTranslation()`：选中英文后定位中文句
- `locateSelectionTranslation()`：原文模式下选中英文后切到对照布局并定位该句译文（悬浮工具栏「看译文」）
- `syncPdfScroll()`：左右 PDF/译文按 Block 锚点同步滚动
- `translateBlockBatch()`：调用模型生成原句/译句对
- `reparsePdfDocument()`：重新解析 PDF
- `notifySync(kind, payload)`：每次写库事务完成后通知 `reader/sync.js`
- `window.CizheReaderBridge`：给同步层用的受控读写接口（文件末尾）

## PDF 解析流程

入口：`parsePdfFile()`

1. `groupPdfLines()` 将 PDF.js 文本项组合成行。
2. 行内出现大于约 8pt 的间隔时拆分成独立片段，避免左右栏被拼成一行。
3. `orderPdfLines()` 识别左栏、右栏和跨栏内容。
4. 同一阅读带先输出左栏，再输出右栏。
5. `pdfLinesToLayout()` 将行组合为标题、列表、段落和公式块。
6. `pdfImageLayouts()` 识别位图和矢量 Figure：
   - `paintImage...` 用于嵌入图片
   - `constructPath` 用于纯矢量 Figure
   - 附近矢量区域会聚合成完整图片块
7. `figureContainsBlock()` 剔除 Figure 内部文字标签，避免标签被重复翻译。
8. `orderPdfLayoutBlocks()` 按跨栏区、左栏、右栏组织最终 Block 顺序。
9. 每个 Block 保存页码、矩形坐标、列、页面宽度和稳定 ID。

验证用例：一份双栏、栏间距约 11pt、Figure 为纯矢量绘制的 Nature 论文 PDF（第 5 页即为此类版面）。这份测试文件体积较大且涉及版权，不放进公开仓库，请自备同类样本。

## 版本号与缓存版本

| 页面 | 资源版本 | 缓存名 |
| --- | --- | --- |
| 首页与教程 | `?v=64` | `cizhe:home:<编码后的作用域路径>:v64` |
| 阅读器 | `?v=103`，共用词库与练习资源使用 `?v=63`，划词插件使用 `?v=64` | `cizhe:reader:<编码后的作用域路径>:v103` |

- 修改版本时同步更新 HTML、对应 `sw.js` 中的 `VERSION` 与 `SHELL` 清单，以及首页 `CHANGELOG`。共用脚本改动需两页一起核对。检查首页、阅读器和教程的引用是否与各自缓存匹配。
- 新缓存按应用与路径隔离。旧版无作用域缓存只在可确认归属时清理。导航在线优先，离线返回安装时预存的同页 HTML。静态路径白名单不含账号、第三方接口和带参数的文档地址。
- 先开首页和先开阅读器都要验证。离线测试应覆盖带查询参数的入口、文档恢复、本机词表和教程。
## 翻译数据结构

缓存条目大致结构：

```json
{
  "key": "documentId|blockId|model|sourceHash",
  "docId": "document-id",
  "blockId": "block-id",
  "sourceHash": "source-hash",
  "model": "deepseek-chat",
  "status": "complete",
  "text": "整段中文译文",
  "sentences": [
    {
      "source": "English sentence.",
      "target": "中文译句。",
      "start": 0,
      "end": 17,
      "anchor": "English sentence."
    }
  ]
}
```

其中 `start`、`end` 是句子在压缩后原文中的字符范围，用于 PDF 文本层高亮和英文/中文互跳。

## 左右对照布局

- PDF 使用固定高度双滚动区域
- 左右栏会按当前阅读 Block 同步滚动
- 选择英文或点击单词会定位中文段落/句
- 原文模式下的选区工具栏带「看译文」：点一下切到上下对照（PDF 为左右对照），滚到该段并高亮选中句对应的中文；该段没有缓存译文时只切布局并提示先翻译
- 图片按原页宽度比例和水平缩进显示
- 图注紧跟图片，随后是左栏正文、右栏正文
- 进入左右对照时会自动收起侧栏，形成沉浸式全屏布局

## 拍照识别（生词卡导入）

首页「导入单词 → 拍照识别」这条链路，全部在浏览器本地完成：

```text
选图/拍照 → 裁剪对话框（框选 + 旋转）→ canvas 导出 JPEG → Tesseract 识别
        → 写入粘贴文本框 → extractCandidates() 提取生词
```

关键函数（都在根目录 `app.js`）：

- `openCropEditor()`：读图后打开裁剪对话框，默认整张
- `buildCropWorkCanvas()`：按旋转角度把原图画到工作画布，长边封顶 `CROP_MAX_SIDE`（2400）
- `fitCropCanvas()`：把工作画布缩放绘制到可见 canvas，先按视口估算一次，再用对话框实际剩余高度修正一次，避免弹窗出现滚动条
- `rotateCrop()`：±90°，同时把归一化裁剪框映射到新坐标系（`x' = 1 - y - h`）
- `confirmCrop()` → `canvasToJpegBlob()`：按归一化框裁出 JPEG（质量 0.94）。`toBlob` 在部分 WebView 不可靠，2.5 秒没回调就回落到 `toDataURL`
- `runPhotoOcr()`：按 `OCR_LANGS` 里的语言列表 `createWorker(langs, 1, …)`，识别完写回文本框

裁剪框坐标一律用 0–1 的归一化值，跟显示尺寸、设备像素比解耦；不要改成像素值，否则换窗口大小后框会漂。

识别语言存在 `localStorage` 的 `cizhe.settings.v1.ocrLang`，取值 `eng` / `chi_sim` / `eng+chi_sim`。中文模型由 Tesseract 自行下载并缓存到 IndexedDB，第一次切换语言会明显变慢。

只选中文时不会调用 `extractCandidates()`——那里只认 `[A-Za-z]`，中文页面提取不出生词，文本会留在文本框里供复制。

## 识别校对（导入后确认错词）

OCR 和粘贴文本都会误识别（`rn`→`m`、`l`→`1`、`cl`→`d`、丢字母等）。所以 `extractCandidates()` 提取完候选词后会触发一次 AI 校对，把可疑项做成弹窗让用户确认。

```text
extractCandidates() → proofreadCandidates({auto:true}) → requestProofreadIssues()
   → collectReviewIssues() → openReviewDialog()
   → 每条选「采用建议 / 保留原样 / 自己改」→ applyReviewChoices()
   → dedupeCandidates() → enrichCorrectedCandidates()（改过的词重新生成释义与音标）
```

关键函数（都在根目录 `app.js`）：

- `proofreadCandidates({auto})`：入口。未配置 API 时只更新提示条（「去配置」），不会发请求；`auto=true` 只在导入时用，用户点提示条按钮时传 `false`
- `requestProofreadIssues()`：一次 chat completion 处理最多 80 个候选词，只回 `{"issues":[…]}`；提示词明确要求「宁可漏报不要误报」，专业术语、人名不改
- `collectReviewIssues()`：把模型结果按 `candidate.key` 对回候选词，只保留 term 或 meaning 真的发生变化的项，最多 12 条
- `openReviewDialog()` / `renderReviewList()` / `reviewCardHtml()`：弹窗渲染，卡片结构为「识别为 → 可能为」+ 三个选择 chip
- `setReviewChoice()`：切换处理方式；选「自己改」时展开英文 / 释义输入框并把焦点放到英文
- `applyReviewChoices()`：把决定写回 `state.candidates`；换词的清空 `phonetic`、清空旧释义、用 `replaceTermInText()` 把原句里旧拼写换成新拼写，并更新 `candidate.key`
- `dedupeCandidates()`：改完可能撞上已有词库或彼此重复，撞上的取消勾选
- `enrichCorrectedCandidates()`：改过的词按 6 个一批调 `generateVocabularyDetails()` 补释义与音标，失败回落 `translateCandidateMeanings()`

状态说明：

- `state.review.issues` 是当前待确认列表，`choice` 取 `pending` / `accept` / `keep` / `custom`；
- 关掉弹窗不清空 issues，「稍后处理」后提示条会显示「还有 N 处可疑写法等你确认」，点按钮重新打开；
- 候选词上加 `candidate.corrected = true` 后，列表里显示「已更正」小标签；
- `state.review.running` 防重入，校对期间提示条按钮禁用。

注意：校对是自动触发的（`extractCandidates()` 末尾），每导入一次会多消耗一次模型调用；不想自动跑就删掉那一行，只保留提示条按钮手动触发。

## 词书（内置词汇表）

首页「词书」页提供五本内置词书：高考词汇、四级词汇、六级词汇、考研词汇、医学词汇。选词后，词条以 `source` = 词书标题（如「高考词汇」）写进同一个 `cizhe.words.v1`，进入正常的生词卡复习流程。

数据格式（`data/wordbooks/*.txt`，UTF-8、LF、无 BOM）：

```text
abandon<TAB>v. 遗弃；放弃<TAB>əˈbændən
ability<TAB>n. 能力，能耐；才能<TAB>əˈbiliti
```

一行一个词：第一列词条，第二列中文释义，第三列音标（IPA，不带斜杠）。第三列可整行省略，前端 `parseBookText()` 只用 `split("\t")` 取前三段，缺音标不显示。文件按字母序排列。

音标来自 ECDICT stardict 数据，生成方式见 `data/wordbooks/README.md`（含错字映射表：`^`→`ɡ`、`\`→`ɜ`、`є`→`ɛ`、`ә`→`ə`）。

加载方式：

- 词书是**按需拉取**的，没有打进 `app.js`，首屏不受影响；
- 第一次打开某本词书时 `fetch()` 该 txt，解析后存在内存 `state.books.cache`；
- `sw.js` 的 fetch 分支对同源 GET 是 cache-first，所以第二次打开（包括离线）直接命中缓存；
- 换词表内容后需要更新两页资源与缓存版本，并重新验证离线加载。

关键函数（都在根目录 `app.js`）：

- `WORD_BOOKS`：书名、`badge`、字数、简介、文件路径。新增词书在这里加一项即可
- `parseBookText()`：按 `\t` 切词条与释义
- `openBook()` / `loadBook()`：打开词书并拉取数据，失败时显示重试面板
- `computeBookView()`：按「搜索词 + 全部/未加入/已在词库」过滤，并切出当前页（`BOOK_PAGE_SIZE` = 60）
- `renderBookShelf()` / `renderBookList()` / `renderBookRow()`：书架与列表渲染
- `addBookSelection()`：把勾选的词写进词库，单次最多 200 个

进度按 `source` 统计（`countBookWordsInLibrary()`），所以不需要预先加载全部词书；一本书加了词，书架上的进度条会立刻变化。

词条是否「已在词库」用 `term` 小写比对（`libraryTermSet()`），跨词书、跨导入方式都算重复，勾选框会禁用。

## 普通遮挡与原句练习

- `renderStudy` 和 `setMaskGroup` 负责普通卡片。遮英文时，原句、例句及来源中的目标词同步遮住，读屏只提示空白。无释义的中文区域直接进入编辑。归档仅在进入后渲染，首批 80 行。
- `CizheRecall.make` 接受实际词卡、按索引指定的语境或只在内存中的示例。`CizheLearning.matches` 只在完整词形边界匹配，`target` 提供论文搭配的介词遮挡，`grade` 计算复习间隔。
- 阅读器按点选或划选位置调用 `sentenceAt`。`lookupPassage` 记录句内相对偏移和原段位置。`locateSource` 先检查原段文字是否仍然匹配，再尝试唯一匹配；定位失败保留摘录。
- 视频接收 `ingestVideoItems` 提交成功后才回传新增、已排队、重复等 ID。数据库写入失败时三个确认列表均为空。扫描项保留到明确收下或丢弃。扩展仍按原有频道与版本通信。
## API 配置

配置页：

```text
/?api=1
```

前端请求函数：

- `requestChatCompletion()`：非流式请求
- `streamChatCompletion()`：流式问答请求
- `getChatEndpoint()`：拼接 `/chat/completions`

默认预设是 DeepSeek，也支持 OpenAI 兼容接口和自定义接口。

## 账号与跨设备同步

配置保留原快照的 Supabase 公开客户端参数。数据库建表脚本见 [supabase-schema.sql](supabase-schema.sql)。维护者可在隔离测试库核对已有表和相关策略，生产配置没有在本次本地改版中改动。适配器测试用 `node docs/test-adapter.mjs`。

| 对象 | 本地责任与数据库接口 |
| --- | --- |
| 词库与首页设置 | `app.js` 管理 `cizhe_snapshots`。本机更新会保留待发状态，断网或冲突时重新读取远端修订。登录后在阅读器收词，可打开首页继续推送。 |
| 文档元数据 | `reader/sync.js` 对 `cizhe_reader_docs` 写入 `owner_id,doc_id` 联合键。正文包和原始文件由对象存储承载。 |
| 译文、批注、问答、概览、偏好 | `cizhe_reader_records` 使用 `owner_id,kind,record_id`。按 `updated_at_ms` 做增量读取，删除记录用标记传递。 |
| 离线与恢复 | `outbox` 保存待发操作。批量恢复写入完成后唤醒重放。离线或失败时保留队列，恢复连接或手动重试时继续。 |

登录前后会重新载入对应的空间。密码重置在选取数据库前接收恢复会话，避免登录事件跳过设置新密码的对话框。单独的词库自动快照按空间保存。清空浏览器存储会移除尚未同步及未导出的本机数据。

## 回归重点

- 两页交错收词、标星、归档，再刷新。用相同备份核对新增、更新、保持不变。测试异常数据、容量不足、整库替换、取消及分卷缺失。
- 分别验证访客、账号 A、账号 B。检查队列的所有者、失败后的手动重试、另一个页面更新与重新加载。
- 复测原文、上下、左右对照与译文切换，保留旧 PDF 坐标、批注与译文。复杂公式、扫描页、加密文件和特殊排版仍可能需要手工处理。
- 保留原许可证和词表来源声明。不要提交个人资料、真实备份、密钥或浏览器缓存。
