	// 有自己 shadow root 的界面（设置面板）登记在这里：换颜色时和页面同一下换，它里面的过渡也跳到终点
	var nsmaxColorRoots = new Map();
	// 各处带过渡的颜色直接跳到终点（mine 挑哪些要收）。文字颜色是继承的：外层跳到终点，里层才跟着开始自己的过渡，要多收几遍（实测两三遍就没有了）
	function nsmaxFinishTransitions(scopes, mine = () => true) {
		for (let pass = 0; pass < 6; pass++) {
			const running = scopes.flatMap((scope) => scope.getAnimations?.() || []).filter((animation) => "transitionProperty" in animation && mine(animation.effect?.target));
			if (!running.length) return;
			for (const animation of running) nsmaxTry("finishTransition", () => animation.finish());
		}
	}
	// 换深浅色时屏幕外的行、楼层、页脚先不算（2026-12-28）：颜色变量挂在 <html> 上，一换整页每个元素都要重算样式，95 行的首页 4000 多个，
	// 画面停 0.1 秒（4 倍降速 1.7 秒）才开始淡，往下多接几页还要翻倍。现在换之前先把它们的内容藏住、按原来的高度占着，页面不变长变短；
	// 淡完再趁空闲从近到远一批批放开。放完以前人滚了、点了、按了键、改了窗口大小，剩下的改成 content-visibility:auto，滚到的、「#楼号」跳到的
	// 由浏览器当场画出来。
	// 回复框挂着的那一层、焦点在里面的那一行不藏（焦点会丢）；手机浏览器的工具栏后面透得出内容，边上多留一截
	var NSMAX_FAR_BLOCKS = "#nsk-body-left ul.post-list:not(.topic-carousel-panel) > li.post-list-item, #nsk-body-left ul.comments > li.content-item:not([data-nsmax-replying]), body > footer";
	var nsmaxFarBlocks = new Set();
	var nsmaxFarTurn = 0;
	var nsmaxFarBusy = false;
	var nsmaxFarKick = null;
	var nsmaxFarWatch = null;
	function nsmaxHoldFarBlocks() {
		const turn = ++nsmaxFarTurn, margin = nsmaxTouchLayout() ? 200 : 64, found = new Map();
		nsmaxFarBusy = true;
		// 先全部量完再写，免得写一个、排一次
		if (window.CSS?.supports?.("content-visibility", "auto") && CSS.supports("contain-intrinsic-height", "auto 1px")) for (const block of document.querySelectorAll(NSMAX_FAR_BLOCKS)) {
			const box = block.getBoundingClientRect();
			if (!box.height || box.bottom > -margin && box.top < innerHeight + margin || block.contains(document.activeElement)) continue;
			const style = getComputedStyle(block);
			const edges = ["padding-top", "padding-bottom", "border-top-width", "border-bottom-width"].reduce((sum, name) => sum + (parseFloat(style.getPropertyValue(name)) || 0), 0);
			found.set(block, { height: box.height - edges, away: Math.max(box.top - innerHeight, -box.bottom) });
		}
		// 上一次换还没放完、这时已经滚到眼前的，先放开
		for (const block of nsmaxFarBlocks) if (!found.has(block)) nsmaxFreeFarBlock(block);
		for (const [block, { height }] of [...found].sort((a, b) => a[1].away - b[1].away)) {
			// 带上 auto：浏览器记着的这一行的高度不会因此丢掉（没画过、只占着位置的楼层，放开以后还按它占）
			block.style.setProperty("contain-intrinsic-height", `auto ${height}px`, "important");
			block.style.setProperty("content-visibility", "hidden", "important");
			nsmaxFarBlocks.add(block);
		}
		nsmaxFarWatch?.abort();
		const watch = nsmaxFarWatch = new AbortController();
		for (const type of ["scroll", "wheel", "touchstart", "click", "keydown", "resize"]) addEventListener(type, () => {
			watch.abort();
			for (const block of nsmaxFarBlocks) block.style.setProperty("content-visibility", "auto", "important");
		}, { capture: true, passive: true, signal: watch.signal });
		return () => {
			if (turn !== nsmaxFarTurn) return;
			nsmaxFarBusy = false;
			nsmaxFarKick ||= nsmaxIdleBatches(null, location.pathname.startsWith("/post-") ? 2 : 4, nsmaxFreeFarBlocks);
			nsmaxFarKick();
		};
	}
	function nsmaxFreeFarBlock(block) {
		nsmaxFarBlocks.delete(block);
		for (const name of ["content-visibility", "contain-intrinsic-height"]) block.style.removeProperty(name);
		if (!block.getAttribute("style")) block.removeAttribute("style");
	}
	function nsmaxFreeFarBlocks(count) {
		// 还没放完又换了一次：等那一次淡完再放
		if (nsmaxFarBusy) return 0;
		const batch = [...nsmaxFarBlocks].slice(0, count);
		batch.forEach(nsmaxFreeFarBlock);
		// 这几行到这时才换颜色，过渡同样直接到终点；页面上别的过渡（正在收起的面板）不碰
		if (batch.length) nsmaxFinishTransitions([document], (target) => batch.some((block) => block.contains(target)));
		else nsmaxFarWatch?.abort();
		return batch.length;
	}
	// 换深浅色（2026-12-24）：以前底色当场就换，标题、链接、按钮的文字颜色却各自带着 0.12 秒的过渡慢慢变，中间那一下深底配深字、浅底配浅字，
	// 整页闪一下。现在各处的过渡直接跳到终点，新旧两张画面整页一起淡过去（浏览器的视图过渡）；不支持的浏览器、没开动效时整页一下子换好
	function nsmaxFadeColors(apply) {
		const root = document.documentElement, free = nsmaxHoldFarBlocks();
		const change = () => {
			apply();
			for (const sync of nsmaxColorRoots.values()) sync();
			nsmaxFinishTransitions([document, ...nsmaxColorRoots.keys()]);
		};
		if (nsmaxCalmMotion() || typeof document.startViewTransition !== "function") {
			try { change(); } finally { free(); }
			return;
		}
		// 顶栏、侧栏在换页时各是单独一层（view-transition-name，见 first-paint.js）；这里要整页一起淡，换色期间合回一层
		const mark = String(Date.now() + Math.random());
		root.setAttribute("data-nsmax-color-switch", mark);
		const fade = document.startViewTransition(change);
		fade.ready.catch(() => {});
		fade.finished.catch(() => {}).then(() => {
			if (root.getAttribute("data-nsmax-color-switch") === mark) root.removeAttribute("data-nsmax-color-switch");
			free();
		});
	}
	var modernTheme = {
		id: "modern-theme",
		alwaysEnabled: true,
		title: "现代化主题",
		description: "全站按 sb.sb 重做：56px 顶栏、分隔行列表、卡片式帖子页、胶囊导航、统一线条图标、同款加载和动效。",
		group: "外观",
		defaults: {
			enabled: true,
			palette: "claude",
			accent: "mono",
			customAccent: "#33408f",
			density: "comfortable",
			font: "sbsb",
			get fontSize() { return nsmaxTouchLayout() ? "site" : "large"; },
			layout: "rows",
			grid: false,
			glassHeader: true,
			minimalHeader: true,
			navPosition: "header",
			typography: true,
			motion: true,
			scrollbar: true,
			progress: true,
			hideNewMembers: true,
			hideQuickAccess: true,
			colorMode: "site",
			autoDark: false
		},
		fields: {
			navPosition: {
				hidden: true,
				label: "版块导航位置（固定使用 sb.sb 风格顶栏）",
				type: "select",
				options: [{
					value: "header",
					label: "顶栏（默认）"
				}, {
					value: "sidebar",
					label: "左侧栏"
				}]
			},
			accent: {
				hidden: true,
				label: "强调色（默认墨黑，发送、发帖按钮为珊瑚色）",
				type: "select",
				options: [
					{
						value: "mono",
						label: "墨黑 + 珊瑚色（默认）"
					},
					{
						value: "site",
						label: "跟随站点"
					},
					{
						value: "indigo",
						label: "靛蓝"
					},
					{
						value: "blue",
						label: "湛蓝"
					},
					{
						value: "emerald",
						label: "翡翠绿"
					},
					{
						value: "violet",
						label: "紫罗兰"
					},
					{
						value: "amber",
						label: "琥珀"
					},
					{
						value: "rose",
						label: "玫红"
					},
					{
						value: "custom",
						label: "自定义"
					}
				]
			},
			customAccent: {
				hidden: true,
				label: "自定义强调色（强调色选「自定义」时生效）",
				type: "color"
			},
			density: {
				label: "信息密度",
				type: "select",
				options: [{
					value: "comfortable",
					label: "舒适"
				}, {
					value: "compact",
					label: "紧凑"
				}]
			},
			font: {
				label: "字体",
				type: "select",
				cards: "font",
				options: [
					{
						value: "sbsb",
						short: "sb.sb 同款",
						label: "sb.sb 同款：系统字体 + Space Mono 数字（默认，数字字体首次在线下载后缓存）"
					},
					{
						value: "inter",
						short: "Inter",
						label: "Inter + JetBrains Mono（首次在线下载后缓存）"
					},
					{
						value: "system",
						short: "系统字体",
						label: "系统字体：数字也用系统等宽字体（苹方 / 鸿蒙 / 微软雅黑，不联网）"
					}
				]
			},
			// 字号只改帖子列表、个人主页列表里的标题（sb.sb 个性设置同一项）；正文、按钮、侧栏都保持 sb.sb 原尺寸，比例不会乱。
			// 以前的说明写着「正文 16px / 17px」，实际正文从来没变过，这里按实际效果重写。
			fontSize: {
				label: "列表标题字号",
				type: "select",
				options: [
					{
						value: "site",
						label: "列表标题 15px（sb.sb 默认）"
					},
					{
						value: "large",
						label: "列表标题 17px"
					},
					{
						value: "xlarge",
						label: "列表标题 18px"
					}
				]
			},
			grid: {
				hidden: true,
				label: "保留站点网格背景",
				type: "text"
			},
			glassHeader: {
				hidden: true,
				label: "吸顶导航栏（滚动时固定在顶部）",
				type: "text"
			},
			minimalHeader: {
				hidden: true,
				label: "精简顶栏：只保留站点标志、标题、搜索框与深浅色切换，隐藏 DeepFlood 与版块链接（桌面端生效，手机布局保持原样）",
				type: "text"
			},
			typography: {
				hidden: true,
				label: "优化正文排版（行高、代码块、引用、表格、图片）",
				type: "text"
			},
			motion: {
				hidden: true,
				label: "回弹与淡入动效（遵循系统「减弱动态效果」）",
				type: "text"
			},
			scrollbar: {
				hidden: true,
				label: "纤细滚动条",
				type: "text"
			},
			hideNewMembers: {
				hidden: true,
				label: "隐藏右侧栏「欢迎新用户」面板",
				type: "text"
			},
			hideQuickAccess: {
				hidden: true,
				label: "隐藏右侧栏「快捷入口」面板（与用户卡片的通知、发帖重复）",
				type: "text"
			},
			progress: {
				hidden: true,
				label: "帖子页顶部阅读进度条",
				type: "text"
			},
			colorMode: {
				label: "深浅色（顶栏右上角的按钮也能换。选了浅色、深色或跟随系统，站点自己的切换就不起作用）",
				type: "select",
				cards: "mode",
				options: [
					{
						value: "site",
						short: "跟随站点",
						label: "跟随站点（默认）"
					},
					{
						value: "light",
						short: "浅色",
						label: "浅色"
					},
					{
						value: "dark",
						short: "深色",
						label: "深色"
					},
					{
						value: "system",
						short: "跟随系统",
						label: "跟随系统"
					}
				]
			},
			// 旧版「跟随系统深色模式」开关，只用于迁移到「深浅色」，设置里不显示
			autoDark: { hidden: true },
			// v1.6.9 起只有一种设计（sb.sb 版式 + Claude 配色）、列表统一为分隔行：这两项不再显示
			palette: { hidden: true },
			layout: { hidden: true }
		},
		mount(ctx) {
			const root = document.documentElement;
			const cleanups = [];
			// document-start 的兜底同步只负责首帧；正式主题模块接管后必须断开，避免旧监听器覆盖用户刚选的模式。
			if (nsmaxEarlyThemeObserver) { nsmaxEarlyThemeObserver.disconnect(); nsmaxEarlyThemeObserver = null; }
			cleanups.push(ctx.watch(nsmaxApplySbSuiteAliases));
			cleanups.push(ctx.watch(nsmaxBuildAccountCard));
			cleanups.push(mountSbMobileNav(ctx));
			// 深浅色模式：「跟随站点」时不动站点的 dark-layout；浅色 / 深色 / 跟随系统时由这里决定，系统切换深浅色时跟着变。
			const media = window.matchMedia("(prefers-color-scheme: dark)");
			let colorMode = nsmaxColorMode({
				colorMode: ctx.get("colorMode"),
				autoDark: ctx.get("autoDark")
			});
			// 2026-11-08 修：以前这里只改 body 的 dark-layout，没改 html[data-nsmax-dark]（主题配色认它），开机时那个兜底监听又已经断开，
			// 在顶栏「深浅色」里换模式页面颜色不变，要刷新才生效。现在两样一起改，「跟随站点」时盯着站点的 dark-layout
			const syncDarkAttr = () => {
				const dark = document.body.classList.contains("dark-layout");
				if (root.hasAttribute("data-nsmax-dark") !== dark) root.toggleAttribute("data-nsmax-dark", dark);
				try { if (localStorage.getItem("nsmax:boot-dark") !== (dark ? "1" : "0")) localStorage.setItem("nsmax:boot-dark", dark ? "1" : "0"); } catch {}
			};
			const applyColorMode = () => {
				root.dataset.nsmaxColorMode = colorMode;
				if (colorMode !== "site") nsmaxSetBodyDark(document.body, nsmaxColorModeIsDark(colorMode, media));
				syncDarkAttr();
			};
			applyColorMode();
			{
				// 固定浅色 / 深色 / 跟随系统时，站点自己的脚本（读它自己存的深浅色）晚一点还会把 dark-layout 加回去或去掉：
				// 2026-11-09 实测从「跟随系统（深色）」换成「浅色」后 body 还挂着 dark-layout，要刷新才变。站点一改就按脚本的模式改回来
				const bodyClass = new MutationObserver(() => {
					if (colorMode !== "site") {
						nsmaxSetBodyDark(document.body, nsmaxColorModeIsDark(colorMode, media));
					}
					syncDarkAttr();
				});
				bodyClass.observe(document.body, { attributes: true, attributeFilter: ["class"] });
				ctx.signal.addEventListener("abort", () => bodyClass.disconnect(), { once: true });
			}
			media.addEventListener("change", () => {
				if (colorMode === "system") nsmaxFadeColors(applyColorMode);
			}, { signal: ctx.signal });
			const colors = {
				get: () => colorMode,
				set(mode) {
					colorMode = mode;
					ctx.set("colorMode", mode);
					ctx.set("autoDark", false);
					// 换了模式、颜色其实不变（浅色换成跟随系统、系统也是浅色）时不用过渡
					const dark = mode === "site" ? null : nsmaxColorModeIsDark(mode, media);
					if (dark === root.hasAttribute("data-nsmax-dark")) applyColorMode();
					else nsmaxFadeColors(applyColorMode);
				}
			};
			nsmaxLiveColors = colors;
			cleanups.push(() => { if (nsmaxLiveColors === colors) nsmaxLiveColors = null; });
			cleanups.push(() => root.removeAttribute("data-nsmax-color-mode"));
			const siteHeader = pickSiteHeader();
			if (siteHeader) siteHeader.setAttribute("data-nsmax-header", "");
			if (root.dataset.nsmaxPage === "post") {
				// 帖子页楼层对齐：页面解析阶段已标记过，继续跟踪后来加载的楼层（自动翻页、站点重绘）。
				const stop = ctx.watch(() => nsmaxMarkPostLayout());
				cleanups.push(() => {
					stop();
					nsmaxClearPostLayout();
				});
			}
			{
				// 站点自带图标换成统一线条图标（页面解析阶段已先换过一次），继续跟踪站点后来插入或替换的元素。
				const swapper = nsmaxIconSwapper || (nsmaxIconSwapper = createIconSwapper());
				const stop = ctx.watch(() => swapper.apply());
				cleanups.push(() => {
					stop();
					swapper.clear();
				});
			}
			{
				// 编辑器工具栏换成统一线条图标；原图标只隐藏不删除，按钮本身和它的点击事件保持不变。
				_css(`html[data-nsmax-theme] .md-editor .mde-toolbar [data-nsmax-tool]{display:inline-flex!important;align-items:center;justify-content:center;width:30px;height:30px;min-width:30px;padding:0!important;margin:0!important;border-radius:min(var(--nsmax-pill,6px),8px);color:var(--nsmax-muted,#71717a)!important;background:transparent;line-height:0;cursor:pointer;transition:background-color .15s ease,color .15s ease}
html[data-nsmax-theme] .md-editor .mde-toolbar [data-nsmax-tool]:hover{background:var(--nsmax-fill,#f2f4f7)!important;color:var(--nsmax-text,#18181b)!important}
html[data-nsmax-theme] .md-editor .mde-toolbar [data-nsmax-tool]:active{opacity:.6}
html[data-nsmax-theme] [data-nsmax-icon]>svg:not(.nsmax-tool-icon),html[data-nsmax-theme] [data-nsmax-icon]>img{display:none!important}
html[data-nsmax-theme] [data-nsmax-icon]::before,html[data-nsmax-theme] [data-nsmax-icon]::after{content:none!important;display:none!important}
html[data-nsmax-theme] [data-nsmax-icon]{background-image:none!important;font-size:0!important;display:inline-flex!important;align-items:center;justify-content:center}
.nsmax-tool-icon{display:block;width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
html:not([data-nsmax-theme]) :is(.nsmax-tool-icon,.nsmax-icon){display:none}`);
				const marked = new Set();
				// 编辑器里「支持markdown语法 / 支持MD语法」的提示文字：按文字找到后隐藏（只加属性，不删元素）。
				// 只扫标签栏与工具栏，跳过输入区、预览和表情面板，内容再长也不影响性能。
				const hintPattern = /^支持\s*(?:markdown|md)\s*(?:语法)?$/i;
				const skip = ".CodeMirror, textarea, .expression, .exp-container, [class*=preview], .nspp-upload-status";
				const hideHints = () => {
					for (const editor of document.querySelectorAll(".md-editor")) {
						const walker = document.createTreeWalker(editor, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (node) => node.nodeType === 1 && node.matches(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
						while (walker.nextNode()) {
							const node = walker.currentNode;
							if (node.nodeType !== 3 || !hintPattern.test(node.data.trim())) continue;
							let element = node.parentElement;
							// 提示文字外面只包了一层链接之类时，隐藏到这一层为止（不碰含其他按钮的工具栏）。
							while (element.parentElement && element.parentElement !== editor && hintPattern.test((element.parentElement.textContent || "").trim()) && element.parentElement.children.length === 1) element = element.parentElement;
							if (element.hasAttribute("data-nsmax-md-hint")) continue;
							element.setAttribute("data-nsmax-md-hint", "");
							marked.add(element);
						}
					}
				};
				// 编辑器结构：站点可能把工具栏、「内容 / 预览」标签包在别的容器里。按类名找工具栏、按文字找标签，标记它们所在的那一行，
				// 样式里统一排成输入区上方的一条工具条；工具栏里既没有文字也没有图标的小元素当作分组竖线，标签行里的纯图标按钮按工具按钮样式显示。
				const tabWords = new Set(["内容", "预览", "对照", "编辑", "分屏"]);
				const tabSkip = ".CodeMirror, textarea, .expression, .exp-container, .nspp-upload-status, .mde-toolbar, article, [class*=markdown-body], [class*=preview-content], .md-preview";
				const structured = new Set();
				const markAttr = (element, name, value = "") => {
					if (element.getAttribute(name) === value) return;
					element.setAttribute(name, value);
					structured.add(element);
				};
				const markEditors = () => {
					for (const editor of document.querySelectorAll(".md-editor")) {
						if (editor.closest(".nspp-compose, .nspp-message-editor")) continue;
						const top = (node) => {
							while (node && node.parentElement !== editor) node = node.parentElement;
							return node;
						};
						const toolbar = editor.querySelector(".mde-toolbar");
						const tabs = [];
						const walker = document.createTreeWalker(editor, NodeFilter.SHOW_ELEMENT, { acceptNode: (node) => node.matches(tabSkip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
						let budget = 400;
						while (walker.nextNode() && tabs.length < 6 && budget--) {
							const node = walker.currentNode;
							if (node.childElementCount && Array.from(node.children).some((child) => (child.textContent || "").trim())) continue;
							if (tabWords.has((node.textContent || "").trim())) tabs.push(node);
						}
						for (const tab of tabs) markAttr(tab, "data-nsmax-ed-tab");
						if (toolbar) for (const child of toolbar.children) {
							if (child.matches(".toolbar-item, [data-nsmax-tool], .right, [data-nsmax-md-hint]") || (child.textContent || "").trim() || child.querySelector("svg, img")) continue;
							markAttr(child, "data-nsmax-tool-sep");
						}
						const tabRow = tabs.length ? top(tabs[0]) : null;
						const toolRow = toolbar ? top(toolbar) : null;
						if (tabRow && tabRow === toolRow && tabRow !== toolbar) markAttr(tabRow, "data-nsmax-ed-head");
						else {
							if (toolRow && toolRow !== toolbar) markAttr(toolRow, "data-nsmax-ed-bar", "tools");
							if (tabRow && !tabRow.matches(".tab-select")) markAttr(tabRow, "data-nsmax-ed-bar", "tabs");
						}
						const tabBox = tabRow && tabRow !== toolRow ? tabRow : tabs[0]?.parentElement;
						if (tabBox) for (const element of tabBox.querySelectorAll("*")) {
							if (element.matches("[data-nsmax-ed-tab], [data-nsmax-md-hint], svg, svg *, img") || element.closest("[data-nsmax-ed-icon]") || (element.textContent || "").trim() || element.querySelectorAll("svg, img").length !== 1) continue;
							if (element.parentElement.closest("[data-nsmax-ed-tab]")) continue;
							markAttr(element, "data-nsmax-ed-icon");
						}
					}
				};
				// 帖子页的发送按钮只显示箭头：把按钮文字（「发布评论」等）放进悬停提示。
				const titled = new Set();
				const editorSig = new WeakMap();
				const editorSignature = (editor) => {
					const body = editor.querySelector("#editor-body");
					const toolbar = editor.querySelector(".mde-toolbar");
					const tabs = editor.querySelector(".tab-select");
					return `${editor.childElementCount}|${body ? body.childElementCount : -1}|${toolbar ? toolbar.childElementCount : -1}|${tabs ? tabs.childElementCount : -1}|${toolbar?.querySelector(".toolbar-item:not([data-nsmax-tool]):not(.right)") ? 1 : 0}`;
				};
				const modernize = () => {
					let dirtyEditors = false;
					for (const editor of document.querySelectorAll(".md-editor")) {
						if (editorSig.get(editor) !== editorSignature(editor)) {
							dirtyEditors = true;
							break;
						}
					}
					if (!dirtyEditors) return;
					hideHints();
					markEditors();
					for (const button of document.querySelectorAll(".md-editor :is(button.submit,.btn.submit):not([title])")) {
						const label = (button.textContent || "").trim();
						if (!label) continue;
						button.title = label;
						titled.add(button);
					}
					for (const item of document.querySelectorAll(".md-editor .mde-toolbar .toolbar-item:not([data-nsmax-tool]):not(.right)")) {
						if (item.closest(".nspp-compose, .nspp-message-editor")) continue;
						const target = item.matches(".i-icon") ? item : item.querySelector(".i-icon") || item;
						const classes = [item, ...item.querySelectorAll("[class]")].map((element) => element.getAttribute("class") || "").join(" ");
						const name = NSMAX_EDITOR_ICONS.find(([pattern]) => pattern.test(`${item.getAttribute("title") || ""} ${item.getAttribute("aria-label") || ""} ${classes}`))?.[1];
						// 只替换本来就是图标的按钮（有 svg/图片/图标字体类名、没有文字），文字按钮保持原样。
						if (!name || !paths[name] || (item.textContent || "").trim() || !(target.querySelector("svg, img") || /i-icon|icon/.test(classes))) continue;
						const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
						svg.setAttribute("viewBox", "0 0 24 24");
						svg.setAttribute("class", "nsmax-tool-icon");
						svg.setAttribute("aria-hidden", "true");
						const path = document.createElementNS(svg.namespaceURI, "path");
						path.setAttribute("d", paths[name]);
						svg.append(path);
						target.append(svg);
						target.setAttribute("data-nsmax-icon", name);
						item.setAttribute("data-nsmax-tool", "");
						marked.add(item);
					}
					for (const editor of document.querySelectorAll(".md-editor")) editorSig.set(editor, editorSignature(editor));
				};
				const stop = ctx.watch(modernize);
				cleanups.push(() => {
					stop();
					for (const button of titled) button.removeAttribute("title");
					for (const element of structured) for (const name of ["data-nsmax-ed-tab", "data-nsmax-ed-head", "data-nsmax-ed-bar", "data-nsmax-ed-icon", "data-nsmax-tool-sep"]) element.removeAttribute(name);
					for (const item of marked) {
						item.removeAttribute("data-nsmax-md-hint");
						item.removeAttribute("data-nsmax-tool");
						item.querySelector("[data-nsmax-icon]")?.removeAttribute("data-nsmax-icon");
						item.removeAttribute("data-nsmax-icon");
						item.querySelector(".nsmax-tool-icon")?.remove();
					}
				});
			}
			{
				// 左侧栏可见性（精简顶栏用）：窗口缩放、站点重绘左侧栏时重新判断；「侧栏版块导航」关掉时也照常工作。
				// 不同步读布局：ResizeObserver 在浏览器排好版之后回报（左侧栏出现、消失、宽度变化），窗口缩放走下一帧。
				let frame = 0;
				const sync = () => {
					if (frame) return;
					frame = requestAnimationFrame(() => {
						frame = 0;
						nsmaxSyncSidenav();
					});
				};
				const sizes = typeof ResizeObserver === "function" ? new ResizeObserver(() => nsmaxSyncSidenav()) : null;
				let watched = null;
				const track = () => {
					const panel = document.getElementById("nsk-left-panel-container");
					if (panel === watched) return;
					if (watched) sizes?.unobserve(watched);
					watched = panel;
					if (panel && sizes) sizes.observe(panel);
					else sync();
				};
				track();
				window.addEventListener("resize", sync, {
					passive: true,
					signal: ctx.signal
				});
				const stopSide = ctx.watch(track);
				cleanups.push(() => {
					stopSide();
					sizes?.disconnect();
					cancelAnimationFrame(frame);
				});
			}
			if (ctx.get("minimalHeader")) {
				injectMinimalHeaderStyles();
				const planner = nsmaxHeaderPlanner || (nsmaxHeaderPlanner = createHeaderPlanner());
				planner.settleLater();
				const actions = mountHeaderActions(ctx, colors);
				const stop = ctx.watch(() => {
					planner.apply();
					actions.ensure();
					nsmaxHeaderExtras();
				});
				cleanups.push(() => {
					stop();
					actions.clear();
					planner.clear();
					nsmaxHeaderPlanner = null;
					root.removeAttribute("data-nsmax-minimal-header");
				});
			}
			{
				const lists = nsmaxListMarker || (nsmaxListMarker = createListControlMarker());
				const stopLists = ctx.watch(() => lists.apply());
				cleanups.push(() => {
					stopLists();
					lists.clear();
					nsmaxListMarker = null;
				});
			}
			{
				const marker = nsmaxCardMarker || (nsmaxCardMarker = createCardMarker({ hideNewMembers: ctx.get("hideNewMembers") }));
				const stopCard = ctx.watch(marker.apply);
				// 统计区的「回复 / @我 / 私信」一行出现（或 3 秒后）就撤掉预留高度，并记下最终高度供下次页面解析阶段预留。
				let statSettled = false, statMeasureFrame = 0, statMeasureTimer = 0;
				const settleStat = () => {
					if (statSettled) return;
					statSettled = true;
					releaseReserve("stat");
					statMeasureFrame = requestAnimationFrame(() => {
						statMeasureFrame = 0;
						statMeasureTimer = setTimeout(() => {
							statMeasureTimer = 0;
							const stat = document.querySelector("[data-nsmax-stat]");
							const height = Math.round(stat?.getBoundingClientRect().height || 0);
							if (height > 0 && Math.abs((ctx.get("stat-height") || 0) - height) > 1) ctx.set("stat-height", height);
						}, 0);
					});
				};
				// 页面解析阶段已经量过一次；这里放到下一帧再量（和浏览器自己的排版合在一起，不额外触发样式重算）。
				const gutterFrame = 0;
				cleanups.push(() => cancelAnimationFrame(gutterFrame), clearToolsGutter);
				const statTimer = setTimeout(settleStat, 3e3);
				const stopStat = ctx.watch(() => {
					if (document.querySelector("[data-nsmax-stat] .nspp-notification-row")) settleStat();
				});
				cleanups.push(() => {
					clearTimeout(statTimer);
					cancelAnimationFrame(statMeasureFrame);
					clearTimeout(statMeasureTimer);
					stopStat();
				});
				cleanups.push(() => {
					stopCard();
					marker.clear();
					nsmaxCardMarker = null;
				});
			}
			// 帖子页顶部阅读进度条已拿掉（2026-11-10）：它的样式早就不在主题里了（只剩一个 0 高的空 div，看不见），
			// 设置里也隐藏了，却在每一帧滚动里读一次整页高度（scrollHeight），鼠标下面的楼层刚换了悬停样式时要当场重算整页样式和排版
			return () => cleanups.forEach((cleanup) => cleanup());
		}
	};
	function themeOptions() {
		const raw = GM_getValue$1(SETTINGS_KEY, {})?.[modernTheme.id] || {};
		const normalized = normalizeSettings([modernTheme], { [modernTheme.id]: raw })[modernTheme.id];
		// 已知选项以校验后的值为准（已移除的选项值，例如旧的「Claude / 站点默认」字体，回到默认值）；raw 只补充默认值里没有的旧键。
		return {
			...modernTheme.defaults,
			...raw,
			...normalized,
			enabled: true
		};
	}
	// 资料卡（sb.sb .user-card）：右栏那张；手机上没有右栏，侧滑菜单（≡）里站点那张原版资料卡（一列图标 + 文字）也换成同一张，
	// 手机上也有「我的主页 / 我的通知 / 每日签到……」这些入口和发帖按钮
	// 先按 id 取到右栏、侧滑菜单再在里面找（2026-11-29）：整页查「#右栏 .user-card, #侧滑菜单 … > .user-card」这样两段的选择器浏览器
	// 不会只看那两块，要把整页每个元素都试一遍（每轮整理调两次，帖子页 100 层时 4 倍降速下共约 1.2ms；首帧前也要调好几次）。两块都有时按文档顺序处理，和以前一样
	function nsmaxBuildAccountCard() {
		const side = document.getElementById("nsk-right-panel-container"), drawer = document.getElementById("left-slide-panel");
		const cards = [...(side ? side.querySelectorAll(":scope .user-card") : []), ...(drawer ? drawer.querySelectorAll(":scope .user-card-container > .user-card") : [])];
		if (side && drawer && drawer.compareDocumentPosition(side) & Node.DOCUMENT_POSITION_FOLLOWING) cards.sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
		for (const card of new Set(cards)) nsmaxBuildAccountCardIn(card);
	}
	function nsmaxBuildAccountCardIn(card) {
		const panel = card.closest("#nsk-right-panel-container, #left-slide-panel") || document;
		const head = card.querySelector(":scope > .user-head");
		const stats = card.querySelector(":scope > .user-stat");
		if (!head || !stats) return;
		const name = head.querySelector(".Username,.user-name") || Array.from(head.querySelectorAll("a[href*='/space/']")).find((a) => !a.querySelector("img"));
		const avatar = head.querySelector("img");
		if (!name || !avatar) return;
		const rankLevel = stats.textContent.match(/Lv\.?\s*(\d+)/)?.[1];
		const readStat = (label) => stats.textContent.match(new RegExp(label + "\\s*(\\d+)"))?.[1] || "—";
		const coreSignature = `${name.textContent}|${avatar.getAttribute("src") || ""}|${rankLevel || ""}|${["鸡腿", "星辰", "主题帖", "评论数"].map(readStat).join("|")}`;
		const noticeState = () => {
			const nativeCount = (match) => {
				const native = Array.from(stats.querySelectorAll("a")).find(a => match(a.getAttribute("href") || ""));
				const value = Number(native?.querySelector(".notify-count,.nspp-notification-count")?.textContent);
				return native ? (Number.isSafeInteger(value) && value > 0 ? value : 0) : null;
			};
			const atMe = nativeCount(href => href.includes("#/atMe")), reply = nativeCount(href => href.includes("#/reply"));
			const notices = atMe === null && reply === null ? nativeCount(href => /(?:^|\/)notification\/?$/.test(href)) || 0 : (atMe || 0) + (reply || 0);
			const messages = nativeCount(href => href.includes("mode=list")) || 0;
			let href = "/notification";
			if (!notices && messages) href = "/notification#/message?mode=list";
			else if (!atMe && reply) href = "/notification#/reply";
			return { href, notices, messages, unread: notices + messages };
		};
		const syncNoticeLink = (noticeLink) => {
			if (!noticeLink) return;
			const { href, notices, messages, unread } = noticeState();
			if (noticeLink.getAttribute("href") !== href) noticeLink.href = href;
			let badge = noticeLink.querySelector(":scope > .nsmax-account-unread");
			if (unread > 0) {
				if (!badge) {
					badge = document.createElement("span");
					badge.className = "nsmax-account-unread";
					noticeLink.append(badge);
				}
				const text = unread > 99 ? "99+" : String(unread);
				if (badge.textContent !== text) badge.textContent = text;
				// 一位数、两位数是 16px 的正圆；过百写成「99+」，这时才是胶囊（data-nsmax-wide，样式见 design.css「右栏『我的通知』后面的未读数」）
				if (badge.hasAttribute("data-nsmax-wide") !== (unread > 99)) badge.toggleAttribute("data-nsmax-wide", unread > 99);
				const tip = [notices && `通知 ${notices}`, messages && `私信 ${messages}`].filter(Boolean).join("，");
				if (badge.title !== tip) badge.title = tip;
			} else if (badge) badge.remove();
		};
		const signature = name.textContent + stats.textContent;
		const existing = card.querySelector(":scope > .nsmax-sb-account");
		if (card._nsmaxAccountSignature === signature && existing) return;
		if (card._nsmaxAccountCore === coreSignature && existing) {
			card._nsmaxAccountSignature = signature;
			syncNoticeLink(existing.querySelector(".nsmax-account-menu > a[data-nsmax-account-notice]"));
			return;
		}
		card._nsmaxAccountCore = coreSignature;
		card._nsmaxAccountSignature = signature;
		let cta = panel.querySelector('a[href="/new-discussion"]');
		// Keep the existing native action when rebuilding the presentation.
		if (cta && card.contains(cta)) card.append(cta);
		card.querySelector(":scope > .nsmax-sb-account")?.remove();
		const root = document.createElement("div");
		root.className = "nsmax-sb-account";
		const identity = document.createElement("div");
		identity.className = "nsmax-account-head";
		const picture = document.createElement("a");
		picture.href = name.href;
		// 站点给还没加载完的头像挂 .skeleton（一个循环的闪烁动画），加载完由站点脚本摘掉——复制出来的这一个没人摘，
		// 深色模式下站点的规则让它无限循环，浏览器每一帧都要重画这块（页面一直不空闲）。复制时直接去掉。
		const picture$ = avatar.cloneNode(true);
		picture$.classList.remove("skeleton");
		picture.append(picture$);
		const words = document.createElement("div");
		words.className = "nsmax-account-info";
		const title = name.cloneNode(true);
		title.className = "nsmax-account-name";
		// 等级小标签点了进「等级进度」（站点 /progress：今天发帖、评论、签到还能得多少鸡腿）。站点原来的资料卡里「等级 Lv 6」就链到这里，
		// 换成 sb.sb 资料卡以后这个入口没了（2026-10-24 用户转来的反馈：找不到看每天鸡腿进度的地方）
		const rank = document.createElement("a");
		rank.className = "nsmax-account-rank";
		rank.href = "/progress";
		rank.title = "等级进度：今天发帖、评论、签到还能得多少鸡腿";
		if (rankLevel) nsmaxApplyLevel(rank, rankLevel);
		words.append(title, rank);
		identity.append(picture, words);
		const numbers = document.createElement("dl");
		numbers.className = "nsmax-account-numbers";
		for (const label of ["鸡腿", "星辰", "主题帖", "评论数"]) {
			const cell = document.createElement("a"), term = document.createElement("dt"), value = document.createElement("dd");
			term.textContent = label;
			const uid = new URL(name.href,location.href).pathname;
			cell.href = ({ "鸡腿":"/credit", "星辰":"/stardust/list", "主题帖":uid+"#/discussions", "评论数":uid+"#/comments" })[label];
			cell.className = "nsmax-account-stat";
			value.textContent = readStat(label);
			cell.setAttribute("aria-label",label+"："+value.textContent);
			cell.append(term, value);
			if (cell.href.includes("#/")) {
				cell.addEventListener("click", event => {
					if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
					try {
						const targetUrl = new URL(cell.href, location.href);
						if (targetUrl.pathname === location.pathname && targetUrl.hash) {
							event.preventDefault();
							if (location.hash !== targetUrl.hash) {
								location.hash = targetUrl.hash;
							}
							if (typeof nsmaxPrepareSpace === "function") {
								setTimeout(nsmaxPrepareSpace, 30);
							}
						}
					} catch {}
				});
			}
			numbers.append(cell);
		}
		const menu = document.createElement("nav");
		menu.className = "nsmax-account-menu";
		const profile = name.getAttribute("href").split("#")[0];
		const checkinNative = head.querySelector('a[href*="/board"], [title*="签到"]');
		const checkinHref = checkinNative?.getAttribute("href") || "/board";
		const entries = [["我的主页",profile,"user"],["我的主题",profile+"#/discussions","document"],["我的回帖",profile+"#/comments","comment"],["我的收藏",profile+"#/collections","award"],["我的粉丝","/fans?type=fans","users"],["我的关注","/fans?type=follow","follow"],["我的通知","/notification","bell"],["每日签到",checkinHref,"attendance"],["管理记录","/ruling","balance"],["个人设置","/setting","gear"]];
		for (const [label,href,icon] of entries) {
			const link = document.createElement("a");
			link.href = href;
			link.append(toolIcon(icon), document.createTextNode(label));
			if (href.includes("#/")) {
				link.addEventListener("click", event => {
					if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
					try {
						const targetUrl = new URL(link.href, location.href);
						if (targetUrl.pathname === location.pathname && targetUrl.hash) {
							event.preventDefault();
							if (location.hash !== targetUrl.hash) {
								location.hash = targetUrl.hash;
							}
							if (typeof nsmaxPrepareSpace === "function") {
								setTimeout(nsmaxPrepareSpace, 30);
							}
						}
					} catch {}
				});
			}
			if (label === "我的通知") {
				// 私信入口去掉了（消息中心里有「私信」分页），私信未读数并进这里。站点资料卡的数字：「@我」「回复」「私信」各一个，
				// 「通知」是总数；按分类相加，缺分类时才用总数，免得重复计算。只有一类有未读时直接打开那一类
				link.setAttribute("data-nsmax-account-notice", "");
				syncNoticeLink(link);
			}
			if (label === "每日签到") {
				link.addEventListener("click", event => {
					if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
					if (checkinNative) {
						checkinNative.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
						if (event.defaultPrevented) return;
					}
					if (checkinHref && !checkinHref.startsWith("#")) {
						location.href = checkinHref;
					}
				});
			}
			menu.append(link);
		}
		// 记一份自己的资料（见 nsmaxRememberAccount）：签到、管理记录、发帖页补右栏时先按它画；只记读到数字的项
		try {
			const uid = Number(new URL(name.href, location.href).pathname.match(/\/space\/(\d+)/)?.[1]);
			const read = (label) => {
				const value = Number(stats.textContent.match(new RegExp(label + "\\s*(\\d+)"))?.[1]);
				return Number.isFinite(value) ? value : undefined;
			};
			nsmaxRememberAccount({ id: uid, name: name.textContent.trim(), avatar: avatar.getAttribute("src") || undefined, rank: Number(rankLevel) || undefined, coin: read("鸡腿"), stardust: read("星辰"), nPost: read("主题帖"), nComment: read("评论数") });
		} catch {}
		root.append(identity, numbers, menu);
		if (!cta) {
			cta = document.createElement("a");
			cta.href = "/new-discussion";
		}
		cta.classList.add("nsmax-account-compose");
		cta.innerHTML = '<span class="nsmax-compose-text">+ 发帖</span>';
		root.append(cta);
		card.append(root);
		card.classList.add("nsmax-sb-account-host");
	}
	function mountSbMobileNav(ctx) {
		// 手机版顶栏自带 ≡（打开站点的侧滑菜单，里面有资料卡和所有版块），不再加一个重复的版块按钮。
		// 按钮在页面解析阶段就已放进顶栏（见 nsmaxPlaceMenuButton），这里只接上点击行为
		const button = nsmaxPlaceMenuButton();
		if (!button) return () => {};
		const head = document.getElementById("nsk-head");
		const dialog = document.createElement("dialog");
		dialog.className = "nsmax-mobile-nav";
		dialog.setAttribute("aria-label", "所有版块");
		button.addEventListener("click", () => {
			const nav = document.createElement("nav");
			const home = document.createElement("a");
			home.href = "/";
			home.textContent = "全部";
			nav.append(home);
			for (const link of head.querySelectorAll("ul.nav-menu a:is([href^='/categories/'],.nsmax-essence-tab)")) {
				if (link.closest("[data-nsmax-hidden],[data-nsmax-own-hide],[hidden]")) continue;
				const item = document.createElement("a");
				item.href = link.href;
				// 「精华」入口里还有一个「精」字小标，只取后面的文字
				item.textContent = (link.querySelector(":scope > span:last-child")?.textContent || link.textContent).trim();
				nav.append(item);
			}
			// NQ（NodeQuality 测机）：顶栏收起时它跟着版块一起藏了，这里单独放在最后一块（sb.sb 手机菜单的「论坛应用」）
			const nq = head.querySelector("ul.nav-menu a.nsmax-nq-tab");
			if (nq) {
				const apps = document.createElement("div");
				apps.className = "nsmax-mobile-nav-apps";
				apps.append(nq.cloneNode(true));
				dialog.replaceChildren(nav, apps);
			} else dialog.replaceChildren(nav);
			nsmaxShowDialog(dialog);
			button.setAttribute("aria-expanded", "true");
		}, { signal: ctx.signal });
		dialog.addEventListener("close", () => button.setAttribute("aria-expanded", "false"), { signal: ctx.signal });
		dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); }, { signal: ctx.signal });
		document.body.append(dialog);
		// 版块放不放得下，第一帧已经量过一次（见 nsmaxSyncNavOverflow），之后有变化再改。
		// 排到第二行的版块只是挪了位置、尺寸没变，ResizeObserver 收不到；用以版块条为根的 IntersectionObserver 看每一项还在不在可见的那一行里
		// （样式晚到、字体换了、窗口变宽变窄、NQ 后加进来，都会重新报）
		const nav = head.querySelector(":scope > ul.nav-menu");
		const clipped = new Set();
		const seen = nav && typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => {
			for (const entry of entries) {
				// display:none 的项（藏掉的推广等）没有框，不算
				if (entry.intersectionRatio > 0.5 || !entry.target.getClientRects().length) clipped.delete(entry.target);
				else clipped.add(entry.target);
			}
			const hidden = clipped.size > 0;
			if (head.hasAttribute("data-nsmax-nav-overflow") !== hidden) head.toggleAttribute("data-nsmax-nav-overflow", hidden);
		}, { root: nav, threshold: [0, 0.5, 1] }) : null;
		const watchItems = () => {
			if (!seen) return;
			seen.disconnect();
			clipped.clear();
			for (const li of nav.children) seen.observe(li);
		};
		const changes = seen ? new MutationObserver(watchItems) : null;
		changes?.observe(nav, { childList: true });
		watchItems();
		// ≡ 自己也占地方：亮着时版块条窄了一截，本来放得下的 NQ 就排不回来（2026-12-27：同一个宽度，把窗口从窄拖宽和从宽拖窄，顶栏不一样）。
		// 窗口变了宽，先当它不亮量一次，真放不下再亮；都在画出来之前，看不到闪
		const resized = seen ? new ResizeObserver(() => {
			if (!head.hasAttribute("data-nsmax-nav-overflow")) return;
			head.removeAttribute("data-nsmax-nav-overflow");
			nsmaxSyncNavOverflow(head);
		}) : null;
		resized?.observe(head);
		return () => {
			seen?.disconnect();
			resized?.disconnect();
			changes?.disconnect();
			head.removeAttribute("data-nsmax-nav-overflow");
			button.remove();
			if (dialog.open) dialog.close();
			nsmaxRemoveLeft(dialog);
		};
	}
