# 开发指南

[返回首页](../README.md) · [贡献说明](../CONTRIBUTING.md) · [上游维护](../upstream/README.md)

## 环境与初始化

推荐 Node.js 24（CI 使用同一主版本），最低 Node.js 22。云端运行环境固定为 Ubuntu 24.04，避免 latest 镜像迁移改变依赖安装环境。首次克隆后：

仓库的 [.nvmrc](../.nvmrc) 标出推荐主版本；已安装版本管理器时可先切换到该版本。

```bash
npm ci
npx playwright install chromium webkit
npm run check
```

Linux 安装浏览器系统依赖时可用 `npx playwright install --with-deps chromium webkit`。本地使用已有 Chrome / Edge 时，环境变量 `NSMAX_CHROMIUM` 可指定可执行文件；WebKit 专项仍需安装 Playwright WebKit。

依赖与传递依赖由 package-lock.json 锁定。普通开发用 npm ci；只有主动调整依赖时才更新锁文件，并检查差异。

## 目录与修改入口

| 位置 | 用途 |
| --- | --- |
| src/ | 脚本源码：元数据头、外链跳转、论坛核心模块和功能、第三方库（vendor/），按 src/index.mjs 的顺序拼接 |
| nodeseek-max.user.js | 构建产物（可安装脚本）：src/ 拼接后填入 theme/ 生成的样式和界面脚本；不要直接改 |
| theme/ui-runtime.js | 主题界面整理、编辑器和手机侧栏逻辑；对应脚本中的 SB_RUNTIME 块 |
| theme/design.css | 最后覆盖的主题规则，包含响应式适配 |
| theme/mobile.css | iPhone 触屏、手机菜单与 Safari 适配，按顺序接在设计层后构建 |
| theme/sb-mobile-reference.json | 实测 sb.sb 圆角手机版的样式来源、尺寸、圆角与适配差异 |
| theme/sb-adapter.css | 原站结构与主题之间的适配 |
| theme/tools.css / header.css | 工具条与功能弹窗、精简顶栏的样式；构建时拆好 :is() 后写进脚本，页面打开时不再逐条处理 |
| theme/messages.css / settings.css | 消息中心、设置面板样式 |
| theme/source.js | 主题基底及构建维护的样式内容；仅修改基底时直接编辑，构建更新的部分保留生成结果 |
| theme/sb-suite.css / sb-reference.json | 主题参考快照与来源记录 |
| scripts | 构建、校验、压缩、发布说明和上游检查 |
| tests | 浏览器回归、测试工具、模拟页面、截图和性能比较 |
| upstream | 已合并上游的原始基线，不直接作为本地功能实现 |
| docs/screenshots | 文档展示图片；完整审查输出放在忽略的 docs/validation 中 |

nodeseek-max.user.js 是构建产物，所有修改都在 src/ 或 theme/ 里做，再运行 npm run build；直接改 user.js 的内容会被下一次构建覆盖，npm run check 也会报「对不上」。

src/ 是纯文本拼接，不是模块打包：除 header.js、redirect.js 外，文件都在 forum/boot.js 打开、forum/main.js 收尾的同一个函数里，共用一个作用域，按名字互相调用，不写 import / export。新加文件要写进 src/index.mjs（漏写构建会报错），位置决定执行顺序。带「构建生成」注释的变量和 forum/runtime.js 里的 SB_RUNTIME 注释是占位，构建时由 theme/ 填入，不要在里面写内容。

```bash
node scripts/build-src.mjs   # 列出 src/ 各文件及行数
```

## 构建与检查

```bash
npm run build
npm run check
npm run minify -- --out dist/nodeseek-max.user.js
```

check 验证版本、锁文件、本地文档链接、脚本语法、主题构建与 meta 一致性。构建结果与源码一起提交；dist 是忽略的本地发布产物。

主题构建会检查分块前后规则顺序和声明一致性，也会拒绝未处理的 :has()。新增结构条件优先通过运行时属性标记表达，避免在大页面上增加昂贵的选择器。`[class*=…]`、`[class]`、`:not([class])` 也不能写在祖先或兄弟位置：页面上任何元素的 class 一变，底下匹配的元素都要重算样式。

线条图标合在 theme/design.css 的 `--nsmax-icons` 一张图里，每格 24×24。新加图标放进最后那格空位（再在后面补一格空的，并改掉所有位置的百分比），用的地方写 `mask: var(--nsmax-icons) 位置 0 / auto 100% no-repeat`，盒子必须是正方形，否则会露出隔壁的图标。

主题样式分段注入：页面专属段之外，body 段只有首页、版块、搜索这几种纯列表页不注入，side 段（右栏）手机版网页不注入，touch 段（手机布局）只给粗指针设备。真用到时 nsmaxThemeRequire 按原段序重写样式。段文本里的高频长串在构建时换成单字符，新增的规则不能用到 scripts/build-sb.mjs 里 themeTokens 占用的字符。相邻的特异度垫片 `:is(#x, *)` 在构建时合成一个（`:is(#x#x, *)`），合并前后逐条比对特异度，源文件照常写。

分段之前，构建会去掉永远轮不到的声明（scripts/prune-css.mjs）：同一属性被匹配同一批元素（选择器相同，或只差特异度垫片）、特异度更高或一样高但写在后面、条件不更窄、一定同时注入的声明盖住，而且后写的值在各浏览器都能解析（兼容写法留着兜底）。源文件里照常按层写覆盖，不用手动清理；`NSMAX_PRUNE_REPORT=1 node scripts/build-sb.mjs` 打印删了多少。

## 测试

| 命令 | 覆盖 |
| --- | --- |
| npm test | 所有浏览器回归 |
| npm run test:smoke | 页面、编辑、功能和性能相关回归 |
| npm run test:settings | 设置操作、持久化、开关与输入校验 |
| npm run test:mobile | Chromium / WebKit 的 iPhone 触屏布局与操作 |
| npm run test:userscripts | 异步 GM API、失败重试、隔离世界编辑与原生回退 |
| npm run test:lottery | 长网址预览、表格边界与开奖链接参数 |
| npm run test:pagination | 空末页、请求失败重试、标题小页码居中，帖子接上来的楼层操作按钮是原站的 |
| npm run test:polish | 手机弹窗操作区域、键盘提示与长文本边界 |
| npm run test:pin | 置顶评论入口、原生事件保留与取消状态 |
| npm run test:poll | 独立投票卡片、名单展开、已选进度、原生提交与动态结果 |
| npm run test:markers | 回复 / 参与标记、截止时间、账号与标签页同步、首屏稳定与零额外查询 |
| npm run test:details | 页面打开时的底色过渡、手机主楼操作行、代码复制、消息标签与个人主页回帖 |
| npm run test:first-frame | 首帧分档、图标雪碧图、线条图标合成一张图、页脚、侧栏抽屉和手机版块横条不强制排版、首帧前不注入浮层样式，以及主题分段和整份注入的一致性 |
| npm run test:ui | 全站走查修下来的对齐、间距、触控区与对比度 |
| npm run test:activity | 活跃度标签：个人主页日均、档位、作者栏与资料卡、设置开关 |
| npm run test:mobile-details | 手机页码、列表行、评论楼层同行、回复工具条、页脚、页面边距、私信列表、菜单，签到排行榜与注册页点击区，以及与 sb.sb 圆角手机版对齐的尺寸和颜色 |
| npm run test:typing | 回复框打字：状态字不引起整页整理、长回复按内容长高且页面不跳 |
| npm run test:prune-css | 构建期去冗余：该删的删，!important、更窄条件、兼容写法、浮层段先后都留着 |
| npm run test:batch | 每轮整页整理：看过的链接不再往上找框、没备注不查作者名，几处查找不再试遍整页（按次数数）；列表自动翻页只整理新行、整页整理等滚动停下、取来的页面清理干净 |
| npm run test:chat | 滚动位置不跳：私信发完消息、自动刷新后贴底，往上翻时看的那条不动，消息节点不重建；帖子页接下一页时正在看的楼层不动（关掉浏览器的滚动锚定，模拟 iPhone Safari）；手机返回帖子回到原来那一层 |
| npm run test:motion | 打开、关闭、切换的顺畅度：弹窗后面的页面点不到、点外面能关；关掉时淡出再收走，减弱动态时当场收走；手机设置和侧滑菜单滑进滑出、跟手；换深浅色时底色和文字同一帧一起变；手机几处控件的尺寸 |
| npm run test:walk | 2026-12-26 逐页走查的细节：论坛设置各分页、星辰账簿、管理记录、时间写法、等级锁、资料卡未读数、设置面板 |
| npm run test:settle | 点开帖子的等待和打开后的稳定：选中颜色、点击反馈、列表图标都不拖慢换页；操作菜单、回复数、顶栏版块、楼中楼配图第一帧就位；站点脚本晚到时每一层的操作仍是自己的、右栏不下挤；小头像进主页；手机回复框留在屏幕里；窄窗口的 ≡；短页面的顶栏画到最右边。站点自己的脚本照 `tests/fixtures/site-scripts.cjs` 模拟 |
| npm run test:pictures | 楼层和楼中楼里的图片：贴在「@某某 #楼号」或字后面的大图单独成块、看得清，小图标和表情留在字里；没加载出来的图写明原因、能重试 |
| npm run test:replies | 帖子里点「回复」「引用」「编辑」以后：编辑器停在哪、页面还能不能滑、发出去的是新回复还是改旧的那条；站点改版认不出菜单时不会点到别的楼层；地址里的 #楼号 不在这一页时去对的那一页 |

设置 `NSMAX_SCRIPT_PATH` 可用同一套测试验证压缩文件。CI 分别跑源码和压缩产物，每样再把测试文件按名字轮流分成四份（`--test-shard`），八个任务同时跑，都成功后，统一 test 检查才通过。新加的测试文件放进 tests/、名字以 .test.cjs 结尾，就会自动跑到。

模拟页面由 tests/fixtures 提供。修复功能问题时优先增加能复现用户操作的回归，避免只检查实现字符串；关闭功能后的行为也应覆盖。

## 截图与性能比较

```bash
npm run screenshots
npm run performance
npm run performance -- --baseline=v1.8.46
```

截图默认输出到 docs/validation；`NSMAX_AUDIT_DIR` 可指定目录，`NSMAX_AUDIT_ENGINE=webkit` 可使用 WebKit，`NSMAX_AUDIT_PAGES=home,post` 可缩小页面范围。手机截图使用触屏配置与原生手机结构。

性能脚本默认与 HEAD 比较，也可指定本地可解析的 Git 提交或标签；不依赖固定的历史版本。使用相同模拟页面、浏览器和采样窗口，各跑三次取中位数。结果用于本地比较，不代表论坛服务器、网络或真机速度；相同比较对象仍可能存在测量噪声。

## 发布

1. 同步脚本 @version、NSMAX_VERSION、package.json 与锁文件版本，在 CHANGELOG.md 顶部写当前版本说明。
2. 运行 build、check 和相关测试，检查生成差异与更新截图。
3. 推送或合并到 main；CI 完整测试源码与压缩包。
4. CI 成功后，Release 工作流从该 CI 的提交构建，创建版本标签与安装附件；已有标签会直接跳过依赖安装与构建。
5. 核对标签提交、版本与附件哈希。不要用手动发布绕过失败的 CI。

Release 使用锁文件和与 CI 相同的 Node.js 主版本。手动运行仅允许 main，且同一提交必须已有成功的 main push CI；不会用手动发布绕过浏览器回归。新版本附件还包括 SHA256SUMS，下载两个安装文件后可在同目录用 `sha256sum -c SHA256SUMS` 校验。Windows PowerShell 可用 `Get-FileHash -Algorithm SHA256` 逐个核对。

仅修改文档或仓库配置时，无需增加脚本版本；当前版本已有标签，发布任务会跳过。上游检查只报告与登记基线的差异，不会自动移植代码。

## 仓库维护

- CI 在安装浏览器和字体前执行 check，让语法、链接和生成文件问题更早暴露；完整源码与压缩包回归仍然执行。
- Dependabot 每月为 npm 与 GitHub Actions 检查更新，开发依赖的兼容更新会分组。更新通过 PR 审查和 CI 后再合并，不自动合并；主版本升级单独评估。
- 问题与功能建议使用不同的 issue 表单；安装和设置说明直接从反馈选择页进入。
