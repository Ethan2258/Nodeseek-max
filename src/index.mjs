// NodeSeek Max 源码清单。
//
// nodeseek-max.user.js 是构建产物：scripts/build-src.mjs 按下面的顺序把这些文件原样首尾相接，
// 再由 scripts/build-sb.mjs 把 theme/ 里的样式和界面脚本填进占位处（带「构建生成」注释的变量、
// forum/runtime.js 里的 SB_RUNTIME 两行注释之间）。改代码改这里的文件，然后 npm run build。
//
// 拼接是纯文本拼接，不是模块打包：除 header.js、redirect.js 外，所有文件都在 forum/boot.js 打开、
// forum/main.js 收尾的同一个函数里，共用一个作用域，文件之间直接按名字互相调用。
// 所以顺序有讲究：页面解析阶段同步执行的代码只能用到排在它前面的 var（见 forum/theme/first-paint.js 开头的说明）。
// vendor/ 下是打包进来的第三方库（保留原许可说明，见 header.js），一般不改。
export default [
	// 脚本头（==UserScript== 元数据）和合并来源、第三方许可说明
	"header.js",
	// Part 1：外链跳转（独立的函数，在所有匹配的站点上运行）
	"redirect.js",
	// Part 2：论坛增强，只在 NodeSeek / DeepFlood 上运行。打开外层函数、启动时的公共工具、选择器整理
	"forum/boot.js",
	// 油猴存储接口、写入队列、进页遮罩、功能状态存储、系统通知
	"forum/core/gm-storage.js",
	// 站点接口请求队列：请求节奏、限流退避、后台配额
	"forum/core/request-queue.js",
	// 设置的读取、合并、保存，出错记录
	"forum/core/settings-store.js",
	// 功能模块的启动和停止
	"forum/core/features.js",
	// 线条图标、弹层（焦点、滚动锁定）、对话框、工具按钮；设置面板和加载动画的样式
	"forum/ui/icons-and-layers.js",
	// 跨标签页的锁、更新检查
	"forum/core/update-check.js",
	// 「关于」和设置面板、复制按钮
	"forum/ui/settings-panel.js",
	// date-fns（第三方）
	"vendor/date-fns.js",
	// 论坛时间、帖子地址、关键词过滤这些各功能共用的小工具
	"forum/shared/forum-helpers.js",
	// 自动翻页
	"forum/features/infinite-scroll.js",
	// 阅读类功能
	"forum/features/reading.js",
	// 过滤类功能：内容过滤、用户备注
	"forum/features/filtering.js",
	// 图片上传（图床）
	"forum/features/image-upload.js",
	// 编辑器辅助和操作类功能
	"forum/features/compose-actions.js",
	// 预读、未读数这些后台服务类功能
	"forum/features/services.js",
	// 站点黑名单
	"forum/features/blocklist.js",
	// highlight.js（第三方）
	"vendor/highlight.js",
	// 代码语法高亮
	"forum/features/code-highlight.js",
	// Viewer.js（第三方）
	"vendor/viewer.js",
	// 看大图
	"forum/features/image-preview.js",
	// 把帖子正文整理成安全的节点（看图、帖子预览共用）
	"forum/shared/reading-content.js",
	// 帖子悬停预览
	"forum/features/post-preview.js",
	// 列表交互
	"forum/features/list-interactions.js",
	// 通知中心
	"forum/messages/notifications.js",
	// 私信记录归档
	"forum/messages/archive.js",
	// marked（第三方 Markdown 解析）
	"vendor/marked.js",
	// 私信 Markdown 渲染、系统消息分类、私信编辑器
	"forum/messages/editor.js",
	// 私信聊天界面和消息中心功能
	"forum/messages/chat.js",
	// 热榜
	"forum/features/hot-rankings.js",
	// 工具条和精简顶栏的样式、顶栏布局规划
	"forum/header/header-planner.js",
	// 深浅色、帖子页布局标记、只看楼主
	"forum/header/post-layout.js",
	// 顶栏里的版块、快捷入口和按钮
	"forum/header/header-actions.js",
	// 用户卡片、列表控件、图标替换的标记
	"forum/ui/list-markers.js",
	// 找站点顶栏、手机 / 精简顶栏规划
	"forum/header/site-header.js",
	// 编辑器工具栏图标、侧栏导航
	"forum/features/sidebar-nav.js",
	// 主题说明、强调色、字体
	"forum/theme/fonts.js",
	// 主题样式（构建生成）和侧栏热榜面板样式
	"forum/theme/theme-styles.js",
	// 现代化主题：选项、账号卡片、手机导航
	"forum/theme/modern-theme.js",
	// 首帧：页面解析阶段的预留、遮罩、早期整理、页面切换动效
	"forum/theme/first-paint.js",
	// 主题界面脚本的占位（构建时填入 theme/ui-runtime.js）
	"forum/runtime.js",
	// 启动入口，关上外层函数
	"forum/main.js"
];
