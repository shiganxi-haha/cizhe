# 遮词源码交接说明

## 项目概况

- 项目名称：遮词
- 当前源码版本：v63（阅读器）· 首页资源 v22
- 公开仓库：https://github.com/shiganxi-haha/cizhe
- 部署地址：https://shiganxi-haha.github.io/cizhe/（GitHub Pages）
- 后端：Supabase（Postgres + Auth 邮箱密码 + Storage），配置见 `cloud.config.js`
- 阅读器地址：https://shiganxi-haha.github.io/cizhe/reader/
- 使用教程：`guide.html`（站内静态页，8 节；第 2 节专门讲「连接 AI」——供应商对照、拿 Key、四个字段、测试连接、费用、密钥存放位置、报错对照表）。入口：首页顶栏绿色「教程」按钮 + 页头可关闭的提示条 + 页脚，阅读器书库头部。教程本身无 JS 依赖，内容改动不用动 app.js
- **账号同步专用地址**：https://cizhe.app.workbuddy.host/?sharecode=DL4DM22VOQ —— 云服务按精确 Origin 放行，只有这个域名能登录；GitHub Pages 上登录会被云端以 `origin is not allowed for this client` 拒绝，页面会显示搬迁引导（导出备份 + 跳转正式网址）
- 技术栈：原生 HTML、CSS、JavaScript、IndexedDB、Service Worker
- 构建步骤：没有打包步骤，源码就是可直接部署的静态网站
- PDF 引擎：PDF.js 4.10.38，通过 CDN 动态加载
- DOCX 引擎：Mammoth.js 1.9.0，通过 CDN 动态加载
- OCR：浏览器端 Tesseract.js 5

## 目录结构

```text
/
├─ index.html          生词卡首页、DeepSeek 配置入口
├─ app.js              生词卡、词书、OCR、API 配置等逻辑
├─ styles.css          生词卡与词书样式
├─ manifest.webmanifest
├─ sw.js               首页 PWA 缓存
├─ serve.ps1           本机预览用的静态服务器（PowerShell）
├─ start-preview.cmd   Windows 双击启动 serve.ps1
├─ icon.svg / icon-180.png / icon-512.png
├─ .nojekyll           GitHub Pages 关闭 Jekyll，子路径部署用
├─ README.md
├─ data/
│  └─ wordbooks/      内置词书词表（高考 / 四级 / 六级 / 考研 / 医学）
│     ├─ gaokao.txt
│     ├─ cet4.txt
│     ├─ cet6.txt
│     ├─ kaoyan.txt
│     ├─ medical.txt
│     └─ README.md    词表来源与格式说明
├─ docs/
│  └─ SOURCE-HANDOFF.md  本文件
└─ reader/
   ├─ index.html       阅读器页面
   ├─ app.js           阅读器主逻辑（主要修改文件）
   ├─ styles.css       阅读器样式
   ├─ manifest.webmanifest
   └─ sw.js            阅读器 PWA 缓存
```

## 本地运行

不能直接双击 `reader/index.html`，因为 ES Module、PDF.js 和 Service Worker 需要 HTTP 服务。

在项目根目录启动任意静态服务器：

```powershell
# Windows：双击 start-preview.cmd，或
powershell -ExecutionPolicy Bypass -File .\serve.ps1
```

```powershell
npx serve .
```

或者：

```powershell
python -m http.server 8080
```

然后打开：

```text
http://127.0.0.1:8080/reader/
```

注意 `serve.ps1` 默认监听 `0.0.0.0:4173`（为了在同一 Wi-Fi 的 iPad 上测试），会把整个目录暴露给局域网。只在本机调试时用 `python -m http.server` 并绑定 `127.0.0.1`。

## 部署

- 站点托管在 GitHub Pages，仓库根目录即站点根目录，`main` 分支推送后自动重建（实测 30 秒内生效），没有构建步骤，也没有 `dist/`
- 推送凭据：`~/.ssh/cizhe_deploy`（ed25519，已在 GitHub 账号 `shiganxi-haha` 的 Settings → SSH keys 里登记为 `cizhe`，读写权限）。`~/.ssh/config` 里已为 `github.com` 指定该私钥；换机器时必须重新生成并登记，否则 `git push` 会报 `Permission denied (publickey)`
- 后端凭据：`cloud.config.js` 里的 Supabase 项目 `fgyjtqeaonkrdtopymem`，publishable key 可公开；`service_role` key 只存在于 Supabase 控制台，任何情况下都不要写进仓库
- 页面以子路径 `/cizhe/` 发布，所有资源引用必须是相对路径；写成 `/app.js` 会 404
- `.nojekyll` 必须保留，否则 Pages 会走 Jekyll
- 后端在 Supabase 上独立部署，改前端不影响数据；建表脚本见 `docs/supabase-schema.sql`
- `cloud.config.js` 里的项目 URL 与 anon key 必须和 Supabase 项目一致，否则登录会提示"后台还没配置好"
- 不要提交 PDF、API Key、浏览器 profile、测试依赖目录；`anon key` 可以公开，`service_role key` 绝对不能进仓库
- 发布后核对版本是否生效：`curl -s https://shiganxi-haha.github.io/cizhe/sw.js | head -4`，看 `V` / `CACHE_NAME` 是否已递增

## 数据和隐私

- 生词、阅读设置、API 配置主要保存在 `localStorage`
- 文档、原始 PDF、译文、批注、问答记录保存在 IndexedDB
- IndexedDB 名称：`cizhe-reader`
- 登录账号后，**词库、文档、原文、译文、批注、问答、概览、阅读设置和原始文件**都会同步到云端（WorkBuddy 云服务）：首页词库走 `cizhe_snapshots`，阅读器数据走 `cizhe_reader_docs` / `cizhe_reader_records` 加对象存储；两处都开了行级权限，只允许本人读写
- 不登录时仍然是纯本地应用；云同步只在发布域名上可用，其它来源会显示"未开通"提示
- DeepSeek API Key 由用户在本机配置，源码和发布包中不包含密钥
- **例外：内置词表 `BUILT_IN_MEANINGS` 没覆盖、且当前还没有释义的单词，会回落到公共翻译接口 `api.mymemory.translated.net`（`app.js` 的 `translateWord()`，由 `hydrateMissingMeanings()` 调用），词条原文会被发送给第三方。** 只有词条本身外发，不含上下文和文档内容；阅读器（`reader/`）不走这条回落
- 不要把用户的 IndexedDB 数据、浏览器 profile 或 API Key 附给第三方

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

改完资源后必须递增版本号，否则用户拿到的是旧文件。两套编号互相独立，不要混用：

| 位置 | 要改什么 | 处数 |
| --- | --- | --- |
| 首页 | `index.html` 里 `styles.css?v=`、`app.js?v=`、`vendor/supabase.js?v=`、`vendor/cloud-adapter.js?v=`、`cloud.config.js?v=` 五处 | 5 |
| 首页 | `sw.js` 的 `V`（同时把 `CACHE_NAME` 的 `cizhe-shell-vN` 递增） | 2 |
| 阅读器 | `reader/index.html` 里 `styles.css?v=`、`app.js?v=`、`sync.js?v=` 三处 | 3 |
| 阅读器 | `reader/sw.js` 的 `READER_VERSION` | 1 |

`reader/sw.js` 的 `CACHE_NAME` 和 `APP_SHELL` 里的预缓存 URL 都由 `READER_VERSION` 推出，不要再手写 `?v=`；首页 `sw.js` 同理由 `V` 推出。

只改 `sw.js` 里的常量而不改 `index.html` 的 `?v=`，页面仍会请求旧 URL，缓存里存的还是旧文件；只改 `index.html` 而不改常量，SW 会把旧 URL 当成新文件预缓存。两处必须一起改。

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
- 换了词表内容后，只改 txt 不会让老用户更新——必须按「版本号与缓存版本」递增首页 `V` 和 `CACHE_NAME`，让旧缓存整体作废。

关键函数（都在根目录 `app.js`）：

- `WORD_BOOKS`：书名、`badge`、字数、简介、文件路径。新增词书在这里加一项即可
- `parseBookText()`：按 `\t` 切词条与释义
- `openBook()` / `loadBook()`：打开词书并拉取数据，失败时显示重试面板
- `computeBookView()`：按「搜索词 + 全部/未加入/已在词库」过滤，并切出当前页（`BOOK_PAGE_SIZE` = 60）
- `renderBookShelf()` / `renderBookList()` / `renderBookRow()`：书架与列表渲染
- `addBookSelection()`：把勾选的词写进词库，单次最多 200 个

进度按 `source` 统计（`countBookWordsInLibrary()`），所以不需要预先加载全部词书；一本书加了词，书架上的进度条会立刻变化。

词条是否「已在词库」用 `term` 小写比对（`libraryTermSet()`），跨词书、跨导入方式都算重复，勾选框会禁用。

## 遮词与自动下一个

单词卡分两个遮挡组，组内元素一起遮、一起显：

| 组 | 包含元素 | 说明 |
| --- | --- | --- |
| `en` | `.english-block`（单词 + 音标 + 朗读按钮） | 音标跟着单词一起遮 |
| `zh` | `.meaning-block`（中文释义）、`.example-panel`（例句，`data-mask-partner="zh"`） | 例句跟着释义一起遮 |

- `setMaskGroup(group, hidden)` 同时处理 `[data-mask-group]` 与 `[data-mask-partner]`，所以例句不在点击区域内，但会跟着释义一起隐藏。
- 例句用 `display: none` 隐藏（`.example-panel.is-hidden`），不是模糊——遮住时卡片会变矮，不至于留一大块斜纹空位。
- 遮英文时给卡片加 `is-en-hidden`，用 CSS 把原句 / 例句里 `<mark>` 包住的这个词涂成色块（`color: transparent`），避免答案从例句里漏出来。开关遮挡要用 `setMaskGroup` 而不是直接改 class，否则这个状态会不同步。
- 释义块从 `<button>` 改成了 `<div role="button" tabindex="0">`（`button` 不能包含块级元素）；键盘回车/空格的处理在 `wordGrid` 的 keydown 里。

「自动下一个」（`state.settings.autoNext`，存 `cizhe.settings.v1`）：

- 打开后 `renderStudy()` 走单卡分支，只渲染 `visible[state.studyIndex]`，并显示 `#studyPager`（上一个 / n / N / 下一个）。
- 标记已会或移除后不重置索引，下一张会顶到同一位置，所以看起来就是「自动换到下一个」；列表刷完自动回到空状态。
- 左右方向键在 `document` 上监听，输入框、`dialog[open]` 内不响应；搜索框输入时 `state.studyIndex` 归零。
- 关闭开关回到网格列表，`studyIndex` 一并归零。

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

首页与阅读器共用同一个云环境、同一份登录态（同源 `localStorage` 里的 session），各有一套同步代码：

- 首页 `app.js`：生词与遮词设置，整包快照（表 `cizhe_snapshots`）
- 阅读器 `reader/sync.js`：文档、原文、译文、批注、问答、概览、阅读设置与阅读活动（表 `cizhe_reader_docs` / `cizhe_reader_records` + 对象存储）

公共部分：

- 客户端：`vendor/supabase.js`（官方 UMD 构建，随仓库分发，不走 CDN——CDN 挂掉会阻塞整页脚本）
- 适配层：`vendor/cloud-adapter.js` —— 把 Supabase 包装成站点原本用的那套接口（`auth` / `database` / `storage`），换后端只替换这一个文件
- 配置：`cloud.config.js` 里的 `window.CIZHE_CLOUD_CONFIG`（项目 URL + anon key + 桶名），都是可公开的前端凭据
- 登录方式：邮箱 + 密码（`signUp` / `signInWithPassword`）。**注册依赖后台关闭 "Confirm email"**，否则 signUp 只返回 user、不返回 session。原先规划的「手机号 + 密码」在 Supabase 上走不通——`phone` 标识必须先启用 Phone provider，而该页面强制要求填 Twilio 凭据（`phone_provider_disabled`，实测 400）；适配层保留了 `phone` 分支与 `toE164()`，将来接入短信通道可直接复用
- 未登录一律不发请求；打开弹窗时先做一次**只读探测**。Supabase 对未登录请求返回的是空结果而不是 403，探测失败只提示一次，不锁表单
- 不在前端保存任何长期密钥；DeepSeek API 密钥始终只留本机 `localStorage`

#### 为什么不再有 Origin 限制

旧后端（WorkBuddy 云）按精确 Origin 放行，换域名必然登录失败，因此有过"分享码 + 只认预留域名"的一整套引导。Supabase 不限制来源，权限完全由数据库的行级策略决定：每张表都要求 `owner_id = auth.uid()`，Storage 桶要求首段目录等于用户 id。所以站点可以放在任何静态托管上，`anon key` 泄露也不等于数据泄露。

代价是 `service_role key` 绝不能出现在前端或仓库里；它绕过行级策略。

### 首页：整包快照

- 表 `cizhe_snapshots`，`owner_id uuid DEFAULT auth.uid()`，唯一索引保证一人一行，四个策略都按 `owner_id = auth.uid()`
- 模型：**整包快照 + 版本号乐观锁**。`payload` 含 `{v, savedAt, words, settings}`；写回时 `update ... eq(id).eq(rev)`，命中 0 行即视为冲突，拉云端合并后重推一次
- 合并规则：词按 `term` 小写去重，同词取 `statusChangedAt || createdAt` 更新的一条；设置取云端
- 触发时机：`saveWords()` / `saveSettings()` 后 1.4s 防抖推送；页面重新可见、`online` 事件时静默拉取
- 本地元数据：`cizhe.sync.v1` 存 `{rev, userId, lastSyncedAt, localSavedAt}`，`localSavedAt > lastSyncedAt` 才认为本机有未推送改动

### 阅读器：元数据 + 对象存储

正文动辄上兆，塞进 `jsonb` 会让列表查询背着整篇文章，所以**元数据进数据库、正文与原始文件进对象存储**。

| 存什么 | 放在哪 | 键 |
| --- | --- | --- |
| 文档元数据（标题/格式/进度/版本号/文件信息） | 表 `cizhe_reader_docs` | `(owner_id, doc_id)` 唯一 |
| 译文、批注、问答、概览、阅读设置 | 表 `cizhe_reader_records` | `(owner_id, kind, record_id)` 唯一，`kind ∈ {translation, qa, annotation, summary, prefs}` |
| 原文 + `sourceHtml` + `pdfLayout` | 对象存储 `users/<uid>/cizhe-reader/docs/<docId>.json` | 按需下载 |
| 原始 PDF/DOCX | 对象存储 `users/<uid>/cizhe-reader/files/<docId>.bin` | 按需下载 |

- 增量拉取：记录表按 `updated_at_ms` 水位线（`cizhe.reader.sync.v1.pulledRecordsAt`）分批 500 条拉取，首次全量
- 正文只在内容签名变化时上传（`text + sourceHtml + JSON(pdfLayout)` 的哈希），并递增 `content_version`；另一端只有版本不同才重新下载正文，滚动进度不会触发正文重传
- 冲突：一律取 `updated_at_ms` 较新的一方；**阅读进度单独取较大值**，避免先读的书被后读的覆盖回去
- 删除：走墓碑 `deleted = true`。删文档会同时清对象存储、并把该文档下所有记录写墓碑，否则另一台设备下次同步又会把它推回来
- 触发：`reader/app.js` 的每个写入函数在事务完成后 `notifySync(kind, payload)`；`reader/sync.js` 收集脏集合，1.2s 防抖推送。同步写库时 `bridge.setApplying(true)`，`notifySync` 会静默跳过，避免回环
- `reader/app.js` 通过 `window.CizheReaderBridge` 暴露受控读写（`putRecord` / `putRecords` / `getByKeys` / `deleteRecord` / `deleteByDoc` / `readPrefs` / `applyPrefs` / `refresh`），同步层不直接碰 IndexedDB 细节
- 注意：**不要用 `getAll(keys)` 做批量取**。Chrome 对"键数组"形式的查询会返回空，改用事务内逐条 `get()`（见 `rawGetByKeys`）
- 阅读器首次加载延迟 900ms 再初始化同步，避开 `restoreLastDocument()` 的恢复流程

## 已知限制

- 双栏识别目前针对常见两栏论文，尚未完整覆盖三栏、侧注和复杂浮动版面
- 矢量 Figure 使用路径聚类启发式，可能遗漏非常稀疏的图形
- 表格可能被识别为图片，这是当前为保证版式保留而接受的行为
- 原文/译文只能做到段落级同步，无法保证每一行像素级对齐
- 重新解析后会按原文哈希迁移已有译文，但原文本身变化时可能无法复用
- 扫描版 PDF 仍不支持
- 云同步会同步文档、原文、译文、批注、问答、概览、阅读设置与原始文件；API 密钥不参与同步
- 云同步只在发布域名可用；同一份代码在其它域名下会提示"未开通"。注意未登录时的 401 属于正常状态，不要拿它当作域名不可用的判据
- 新设备首次打开文档需要先下载原文；几十 MB 的 PDF 会有可见等待
- 冲突统一取较新的一方，没有"以云端覆盖本机"的手动回滚入口；要回滚目前只能靠导出的完整备份
- 中文 OCR 只输出文本，不参与生词提取（提取规则只匹配英文字母）
- 拍照识别按整张或矩形区域处理，没有透视矫正，倾斜拍摄会降低准确率
- 词书词表来自公开词库整理，释义只保留 1–2 个常见义项，个别词会缺义项
- 词书首次打开要联网拉取对应 txt（约 23–330 KB），之后走 Service Worker 缓存
- 音标覆盖率不是 100%（医学 93%、考试类 99% 以上），缺音标的词不显示，也不会补占位
- 音标是 ECDICT 的老式英式标注（如 `ə` 代 `ɜː`、`ɔ` 与 `ɒ` 混用），个别词与现行词典略有出入，可在卡片上手动改
- 医学词表约 980 词，偏基础与临床通用术语，不含各专科细分病名、药物商品名

## 建议其他 AI 修改时优先检查

1. 先打开真实 PDF，不要只用纯文本样例。
2. 修改列顺序时检查 `groupPdfLines()`、`orderPdfLines()`、`orderPdfLayoutBlocks()` 三个函数。
3. 修改 Figure 时检查 `pdfImageLayouts()` 和 `figureContainsBlock()`。
4. 修改阅读顺序或任何前端资源后，按上面「版本号与缓存版本」一节四处同步递增，不要只改其中一半。
5. 不要删除旧 IndexedDB 翻译数据，必要时通过 `reparsePdfDocument()` 迁移。
6. 不要提交用户 API Key、PDF 文件、浏览器 profile 或测试依赖目录。
