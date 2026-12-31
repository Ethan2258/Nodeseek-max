	// 页面解析阶段用到的状态必须在 applyModernThemeEarly 之前定义：脚本管理器注入时 <html> 往往已经存在，
	// whenRoot 的回调会立即同步执行，这时排在后面的 var 还是 undefined（v1.6.6 之前因此整段脚本中断，只剩配色生效）。
	// 反过来也一样（2026-12-27）：这一轮里写好的值，等执行到排在后面的那句 var 又被清成初始值。所以这几个也放在这里（tests/settle.test.cjs 逐个变量查）
	// 点链接后的进度条（见 nsmaxNavProgress）：nsmaxNavStart 由脚本自己跳页时调，nsmaxNavClick 是没有 Navigation API 的浏览器听点击的那一段
	var nsmaxNavStart = null;
	var nsmaxNavClick = null;
	// 进页面时的滚动只管一次（见 nsmaxCalmEntryScroll）
	var nsmaxEntryScrollBound = false;
	// 页面加载完后才插入的块的预留空间（见 reserveSpace）；已经撤掉过的预留不再重新加。
	var nsmaxReserved = new Map();
	// 主栏和右栏一起出现的遮罩（data-nsmax-boot-body）怎么撤，见 startEarlyPass；主模块启动、出错兜底时也撤
	var nsmaxReleaseBody = null;
	// 首帧整页一次画好（2026-10-18）：脚本在页面开始解析前就运行时（油猴「Content Script API」选「UserScripts API Dynamic」），
	// 放一个 <link rel="expect" blocking="render">：浏览器等页面解析完（资料卡、帖子列表、右栏都在）再画第一帧，首屏直接是整理好的完整页面；
	// 站内跳转时旧页面一直留在屏幕上，新页面整页好了才换过去——不先闪站点原来的样子，也不一块块出现。要找的元素故意不存在，
	// 页面解析完浏览器自动放行，不会一直挡着。浏览器只认 body 出现之前插进来的这种标记：脚本注入得晚时用不上，退回「先藏主体」（startEarlyPass）
	// 网络很慢、站点的脚本迟迟下不来时最多等 1.2 秒，之后照常边解析边画，不让人对着旧页面或白屏干等
	var nsmaxRenderHeld = false;
	var nsmaxReleaseRender = null;
	function nsmaxHoldFirstPaint() {
		if (nsmaxRenderHeld || document.body || !document.documentElement) return false;
		try {
			const link = document.createElement("link");
			link.rel = "expect";
			link.href = "#nsmax-page-parsed";
			link.setAttribute("blocking", "render");
			link.id = "nsmax-render-hold";
			(document.head || document.documentElement).append(link);
			nsmaxRenderHeld = true;
			try { performance.mark("nsmax:render-hold"); } catch {}
			const release = () => {
				clearTimeout(timer);
				document.removeEventListener("DOMContentLoaded", release);
				link.remove();
				nsmaxReleaseRender = null;
				try { performance.mark("nsmax:render-release"); } catch {}
			};
			nsmaxReleaseRender = release;
			const timer = setTimeout(() => {
				// 站点脚本还没到、资料卡还是空骨架：先画主栏，右栏等资料卡、今日热门都放好了再淡入（见 startEarlyPass 的 region("right")）。
				// 以前先露出「所有版块」，资料卡一到整列往下挤将近 900px（2026-12-27）。脚本一直不来时 4 秒后也照常显示。
				// 不认 rel=expect 的浏览器（Safari）这时早就画过了，右栏再藏起来反而闪一下，照旧
				let painted = true;
				try { painted = performance.getEntriesByType("paint").length > 0; } catch {}
				if (!painted && document.querySelector("#usercard-me.skeleton")) {
					document.documentElement.setAttribute("data-nsmax-boot-right", "");
					setTimeout(() => revealRegion("right"), 2800);
				}
				release();
			}, 1200);
			document.addEventListener("DOMContentLoaded", release, { once: true });
		} catch {}
		return nsmaxRenderHeld;
	}
	// 油猴注入得晚（见 nsmaxLateInjection）：第三次碰到时提示一次怎么改，之后不再提示。只对油猴提示（别的管理器设置不一样）
	function nsmaxLateInjectionHint() {
		if (!nsmaxLateInjection || nsmaxIsChallengePage()) return;
		let handler = "";
		try { handler = typeof GM_info !== "undefined" ? String(GM_info?.scriptHandler || "") : ""; } catch {}
		if (handler && handler !== "Tampermonkey") return;
		const key = "nsmax:hint:late-injection";
		const seen = Number(GM_getValue$1(key, 0)) || 0;
		if (seen < 0) return;
		if (seen < 2) return GM_setValue$1(key, seen + 1);
		GM_setValue$1(key, -1);
		setTimeout(() => nsmaxToast("打开页面先闪一下原样？油猴设置里把「Content Script API」改成「UserScripts API Dynamic」，详见脚本设置 → 关于"), 2500);
	}
	var nsmaxReleased = new Set();
	// 第一帧之前先不整理的列表行（见 nsmaxHoldOffscreenRows），和撤掉遮挡时要补跑的那一轮整理
	var nsmaxLateRows = null;
	var nsmaxEarlyStep = null;
	var nsmaxEarlyThemeObserver = null;
	// 在 document-start 阶段（页面还未渲染）就挂上主题属性与样式，避免先闪一下原版界面。
	// v1.6.9 起默认字体改为 sb.sb 用的系统字体：仅在首次升级迁移一次，后续用户自定义不受影响。
	function nsmaxMigrateThemeFont(marker, from, to) {
		try {
			if (GM_getValue$1(marker, false)) return;
			const all = GM_getValue$1(SETTINGS_KEY, {});
			const theme = all?.["modern-theme"];
			if (theme?.font === from && nsmaxPatchStorage) {
				nsmaxPatchStorage(SETTINGS_KEY, { "modern-theme": { font: to } });
				// 迁移也不能绕过设置事务；写入成功后再登记，失败时下次仍会重试。
				void nsmaxFlushStorage().then(() => GM_setValue$1(marker, true), () => {});
			} else GM_setValue$1(marker, true);
		} catch {}
	}
	nsmaxMigrateThemeFont("nsmax:migrate:font-system", "claude", "system");
	// v1.8.0 按 sb.sb 1:1 重做：默认字体改为 sb.sb 同款（系统字体 + Space Mono 数字）。原来停在旧默认（系统字体）的迁移一次，之后的选择不再改动。
	nsmaxMigrateThemeFont("nsmax:migrate:font-sbsb", "system", "sbsb");
	// Cloudflare 安全验证页（「正在进行安全验证」）：脚本不套主题、不挂功能。
	// 普通页面里也有 Cloudflare 的检测脚本（/cdn-cgi/challenge-platform/scripts/jsd/…），不能只看脚本地址：
	// 有 NodeSeek 自己的页面框架（#nsk-frame、#nsk-head）就一定不是验证页；验证页认它的「验证页」脚本（orchestrate/chl_page）和标题结构
	// 选中文字的颜色只挂在 body::selection 上，靠浏览器的高亮继承传给页面里所有元素（见 design.css 第 1 节）。
	// 不支持高亮继承的浏览器里，body 里面的元素和 body 的 ::selection 不一样，这时补一条逐元素的规则。
	function nsmaxSelectionFallback() {
		try {
			const inner = document.body?.firstElementChild;
			if (!inner || !document.documentElement.hasAttribute("data-nsmax-theme")) return;
			if (getComputedStyle(inner, "::selection").backgroundColor !== getComputedStyle(document.body, "::selection").backgroundColor) _css("html[data-nsmax-theme] ::selection{background:var(--selection);color:var(--mark-text)}");
		} catch {}
	}
	function nsmaxIsChallengePage() {
		if (document.querySelector("#nsk-frame, #nsk-head")) return false;
		return !!document.querySelector("script[src*='/cdn-cgi/challenge-platform/'][src*='orchestrate'], #challenge-form, #challenge-stage, #challenge-running, .main-wrapper > .main-content > .zone-name-title");
	}
	// NodeSeek 自己的「常用偏好」存在 IndexedDB：ns-preference-db / ns-preference-store / configuration（openPostInNewPage、autoDarkMode……）。
	// 读不到（没设置过、浏览器不让读）时返回 undefined；库不存在时不替站点创建
	function nsmaxReadSitePreference(key) {
		return new Promise((resolve) => {
			try {
				const open = indexedDB.open("ns-preference-db");
				open.onupgradeneeded = () => {
					try { open.transaction?.abort(); } catch {}
				};
				open.onerror = () => resolve(void 0);
				open.onblocked = () => resolve(void 0);
				open.onsuccess = () => {
					const db = open.result;
					try {
						if (!db.objectStoreNames.contains("ns-preference-store")) {
							db.close();
							resolve(void 0);
							return;
						}
						const request = db.transaction("ns-preference-store", "readonly").objectStore("ns-preference-store").get("configuration");
						request.onsuccess = () => {
							db.close();
							resolve(request.result && typeof request.result === "object" ? request.result[key] : void 0);
						};
						request.onerror = () => {
							db.close();
							resolve(void 0);
						};
					} catch {
						db.close();
						resolve(void 0);
					}
				};
			} catch {
				resolve(void 0);
			}
		});
	}
	// 两个地址是不是同一个帖子（/post-ID-页码）：同一帖子的其它评论页、楼层链接不算「别的帖子」，不在新标签页打开
	function nsmaxSamePost(a, b) {
		const id = /^\/post-(\d+)/.exec(a)?.[1];
		return !!id && id === /^\/post-(\d+)/.exec(b)?.[1];
	}
	(function applyModernThemeEarly() {
		let options;
		try {
			options = themeOptions();
		} catch {
			return;
		}
		if (!options.enabled) return;
		nsmaxTry("enablePageTransitions", enablePageTransitions);
		_css(nsmaxThemeCss(), true);
		_css(hot_sidebar_default, true);
		// 浮层样式（弹窗 / 用户卡 / 搜索面板 / toast）首帧用不到：第一帧画完后空闲时补注入；
		// 用户在那之前移动鼠标 / 按键 / 点开弹窗时也会先补上，不会出现没样式的浮层
		const ensureOverlayCss = () => { nsmaxTry("nsmaxEnsureOverlayCss", nsmaxEnsureOverlayCss); };
		// 排查 / 测试用：地址带 ?nsmax-no-lazy-overlay 时关掉所有自动补注入（toast、预览、弹窗打开前的显式补注入仍生效）
		if (!new URLSearchParams(location.search).has("nsmax-no-lazy-overlay")) {
			// 第一帧还没画出来时（鼠标本来就停在窗口里、页面一打开就收到 pointermove）先不注入：这 70KB 要在首帧前当场解析，
			// 还会让首帧的样式重算多算一遍浮层规则。那时什么浮层都打不开，等第一帧画完（双 rAF）再补；弹窗、toast 打开前另有显式补注入
			const earlyOverlayCss = () => {
				let painted = true;
				try { painted = performance.getEntriesByType("paint").length > 0; } catch {}
				if (painted) ensureOverlayCss();
				else requestAnimationFrame(() => requestAnimationFrame(ensureOverlayCss));
			};
			for (const type of ["pointerdown", "pointermove", "keydown"]) document.addEventListener(type, earlyOverlayCss, { capture: true, once: true, passive: true });
			document.addEventListener("DOMContentLoaded", () => {
				// 双 rAF 保证在第一帧之后；之后再用空闲时间补，不影响滚动 / 点击
				const afterPaint = () => requestAnimationFrame(() => requestAnimationFrame(() => {
					if (typeof requestIdleCallback === "function") requestIdleCallback(ensureOverlayCss, { timeout: 800 });
					else setTimeout(ensureOverlayCss, 120);
				}));
				if (document.readyState === "complete") afterPaint();
				else window.addEventListener("load", afterPaint, { once: true });
			}, { once: true });
		}
		_css("html[data-nsmax-mounting] #nspp-tools{visibility:hidden!important}");
		_css("[data-nsmax-blocked]{display:none!important}");
		// Cloudflare 安全验证页不套主题：它自己处理深浅色，套上主题的背景后标题文字和底色同色，看不清
		document.addEventListener("DOMContentLoaded", () => {
			if (nsmaxIsChallengePage()) document.documentElement.removeAttribute("data-nsmax-theme");
			else (typeof requestIdleCallback === "function" ? requestIdleCallback : setTimeout)(nsmaxSelectionFallback);
		}, { once: true });
		if (options.font === "inter" || options.font === "sbsb") {
			nsmaxTry("loadWebFonts", () => loadWebFonts(options.font));
		}
		whenRoot((root) => {
			// 这里出任何错都只记录、不往外抛：否则整段脚本中断，后面的功能模块全都不会启动。
			try {
				applyThemeAttributes(root, options);
			// 固定浅色 / 深色 / 跟随系统时，html 和 body 都由脚本统一控制；跟随站点时才读取站点自己的 dark-layout。
				whenBody((body) => {
					// viewport meta 已解析，重新校准设备默认字号；显式保存的字号仍由 themeOptions 保留。
					nsmaxSetAttr(root, "data-nsmax-size", themeOptions().fontSize);
					const touch = nsmaxTouchLayout();
					if (root.hasAttribute("data-nsmax-touch") !== touch) {
						root.toggleAttribute("data-nsmax-touch", touch);
						root.toggleAttribute("data-nsmax-scroll-down", touch);
					}
					if (touch || matchMedia("(pointer: coarse)").matches) nsmaxThemeRequire("touch");
					if (!touch) nsmaxThemeRequire("side");
					const mode = nsmaxColorMode(options);
					const media = window.matchMedia("(prefers-color-scheme: dark)");
					const owned = mode !== "site";
					const sync = () => {
						const dark = owned ? nsmaxColorModeIsDark(mode, media) : body.classList.contains("dark-layout");
						if (owned) nsmaxSetBodyDark(body, dark);
						root.toggleAttribute("data-nsmax-dark", dark);
						// 记下这次是深色还是浅色：下次 Userscripts 等设置时的底色（见 nsmaxBootCover）跟着它，不先闪一下另一种颜色
						try { if (localStorage.getItem("nsmax:boot-dark") !== (dark ? "1" : "0")) localStorage.setItem("nsmax:boot-dark", dark ? "1" : "0"); } catch {}
					};
					sync();
					nsmaxEarlyThemeObserver = new MutationObserver(sync);
					nsmaxEarlyThemeObserver.observe(body, {
						attributes: true,
						attributeFilter: ["class"]
					});
					if (mode === "system") media.addEventListener("change", sync);
				});
				// 启动遮罩分三块（顶栏、左侧栏、右侧栏）：页面解析过程中每块一解析完就立即整理并显示，见 startEarlyPass。
				// 脚本出错时 2.5 秒后也会全部显示。
				// 原生内容立即绘制，组件整理在同一帧批量完成。
				// 首帧整页一次画好（见 nsmaxHoldFirstPaint）：要在页面开始解析、body 出现之前放进去才有用
				nsmaxHoldFirstPaint();
				if (options.minimalHeader) injectMinimalHeaderStyles();
				startEarlyPass(options);
				nsmaxWatchPostMenus();
				nsmaxFreeAvatars();
				// Userscripts 等设置时盖的那层（nsmaxBootCover）：主题和启动遮罩都放好了，同一个任务里撤，中间不会画出原站
				nsmaxReleaseBootCover?.();
			} catch (error) {
				nsmaxRecordError("early", error);
				revealAll();
			}
		});
	})();
	// 站内页面之间切换时用浏览器原生的跨文档视图过渡（Chrome 126+）：旧页面与新页面短暂交叉淡入，顶栏与左侧栏
	// 保持不动，不再「整页一换」。新页面还有区域没整理好（启动遮罩未撤）时跳过过渡，避免淡入到半成品；
	// 系统开启「减弱动态效果」时不播放；不支持的浏览器忽略这些规则，行为与原来一样。
	// 2026-11-09：电脑上顶栏单独拿出来（view-transition-name），位置不动、只在内容不同处（当前版块高亮）淡一下，不再跟着整页一起闪。
	// 过渡的伪元素都挂在根元素上：选择器前面写上 html（2026-10-24）。不写的话浏览器每次重算样式都拿页面上每个元素试这三条（真站首页约 2.4ms 一次）
	// 整页那一对（old / new root）淡出淡入时长、曲线必须一样，并且写上 mix-blend-mode: plus-lighter（2026-11-28）：自己写 animation 简写会把浏览器
	// 默认动画里带的 plus-lighter 一起换掉，两张截图就按普通透明度叠，中途合起来不到 100%，前后两页一样的地方（卡片边框、排序栏、回复框）
	// 跟着暗一下；v1.9.84 改成 130ms 出 / 170ms 进以后更明显（实测深色页上亮块最暗到原来对比度的 70%）。时长一样再用 plus-lighter，不变的像素不闪
	var nsmaxVtRevealed = false;
	function enablePageTransitions() {
		_css(`@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}
@keyframes nsmax-vt-out{from{opacity:1}to{opacity:0}}
@keyframes nsmax-vt-in{from{opacity:0}to{opacity:1}}
html::view-transition{pointer-events:none}
html::view-transition-group(*){animation-duration:160ms;animation-timing-function:var(--ease-out)}
html::view-transition-old(root){animation:nsmax-vt-out 160ms var(--ease-out) both;mix-blend-mode:plus-lighter}
html::view-transition-new(root){animation:nsmax-vt-in 160ms var(--ease-out) both;mix-blend-mode:plus-lighter}
html[data-nsmax-theme]:not([data-nsmax-mhead]) body>header{view-transition-name:nsmax-head}
html[data-nsmax-theme][data-nsmax-mhead] #nsk-head{view-transition-name:nsmax-head}
html[data-nsmax-theme][data-nsmax-mhead] body>header>ul.mobile-nav{view-transition-name:nsmax-mnav}
html::view-transition-group(nsmax-head),html::view-transition-group(nsmax-mnav){animation-duration:0s}
html::view-transition-old(nsmax-mnav):only-child{animation:nsmax-vt-out 130ms var(--ease-out) both}
html::view-transition-new(nsmax-mnav):only-child{animation:nsmax-vt-in 160ms var(--ease-out) both}}
@media (prefers-reduced-motion:no-preference) and (min-width:801px){html[data-nsmax-theme] :is(#nsk-body,section#nsk-frame[data-nsmax-side-page])>#nsk-right-panel-container{view-transition-name:nsmax-side}
html[data-nsmax-theme][data-nsmax-nav="sidebar"] #nsk-left-panel-container{view-transition-name:nsmax-nav}
html::view-transition-group(nsmax-side),html::view-transition-group(nsmax-nav){animation-duration:0s}
html::view-transition-old(nsmax-side):only-child,html::view-transition-old(nsmax-nav):only-child{animation:nsmax-vt-out 130ms var(--ease-out) both}
html::view-transition-new(nsmax-side):only-child,html::view-transition-new(nsmax-nav):only-child{animation:nsmax-vt-in 160ms var(--ease-out) both}}
html[data-nsmax-color-switch] :is(body>header,#nsk-head,ul.mobile-nav,#nsk-right-panel-container,#nsk-left-panel-container){view-transition-name:none!important}
html[data-nsmax-color-switch]::view-transition-old(root),html[data-nsmax-color-switch]::view-transition-new(root){animation-duration:200ms}
html[data-nsmax-theme] .nsmax-sb-account .nsmax-account-menu>a[data-nsmax-nav-pending]{color:var(--link-hover)!important}
@keyframes nsmax-nav-bar{from{transform:scaleX(0)}to{transform:scaleX(.9)}}
@keyframes nsmax-nav-bar-fade{from{opacity:0}to{opacity:1}}
#nsmax-nav-progress{position:fixed;top:0;left:0;right:0;z-index:2147483647;height:2px;border-radius:0 2px 2px 0;pointer-events:none;background:var(--mark,#f5c518);box-shadow:0 0 8px color-mix(in srgb,var(--mark,#f5c518) 55%,transparent);transform-origin:0 50%;will-change:transform,opacity}
#nsmax-nav-progress[data-on]{animation:nsmax-nav-bar 5.5s cubic-bezier(.16,1,.3,1) forwards,nsmax-nav-bar-fade 140ms var(--ease-out) forwards}
@media (prefers-reduced-motion:reduce){#nsmax-nav-progress[data-on]{transform:scaleX(.6);box-shadow:none;animation:nsmax-nav-bar-fade 140ms ease forwards}}`);
		window.addEventListener("pagereveal", (event) => {
			const transition = event?.viewTransition;
			if (!transition) return;
			const root = document.documentElement;
			// 新页面还有启动遮罩未撤，或桌面端历史回退未被 pageswap 拦到时直接跳过过渡，避免淡入半成品空白帧
			if (root && (root.hasAttribute("data-nsmax-boot-body") || root.hasAttribute("data-nsmax-boot-header") || root.hasAttribute("data-nsmax-boot-cover") || (!root.hasAttribute("data-nsmax-touch") && window.navigation?.activation?.navigationType === "traverse"))) {
				for (const promise of [transition.ready, transition.finished, transition.updateCallbackDone]) promise?.catch?.(() => {});
				try { transition.skipTransition(); } catch {}
				return;
			}
			nsmaxVtRevealed = true;
			root?.removeAttribute("data-nsmax-boot-fade");
		});
		nsmaxNavProgress();
	}
	// 点了链接、新页面还没回来的这段（2026-11-10 在用户 Chrome 里测：0.8–2 秒，服务器响应 + 脚本管理器注入 + 首屏整理）
	// 旧页面一动不动，看着像没点到。顶上画一条 2px 的进度条：点下去 0.08 秒后还没换页才出现（往返缓存瞬间回来的不闪），
	// 并立刻切换顶栏版块/排序/页码的高亮态（往返缓存离开或返回时自动还原），慢慢走到九成；导航被取消或被站点自己拦下就收掉
	function nsmaxNavProgress() {
		let timer = 0, giveUp = 0, revert = [], lastClick = null;
		const clearBar = () => {
			clearTimeout(timer);
			timer = 0;
			document.getElementById("nsmax-nav-progress")?.remove();
		};
		const stop = () => {
			clearBar();
			clearTimeout(giveUp);
			giveUp = 0;
			while (revert.length) try { revert.pop()(); } catch {}
		};
		const saveClass = (el, cls, add) => {
			const had = el.classList.contains(cls);
			if (had === add) return;
			el.classList.toggle(cls, add);
			revert.push(() => el.classList.toggle(cls, had));
		};
		const saveAttr = (el, name, val) => {
			const had = el.hasAttribute(name);
			const old = had ? el.getAttribute(name) : null;
			if (val === null) {
				if (!had) return;
				el.removeAttribute(name);
			} else {
				if (had && old === val) return;
				el.setAttribute(name, val);
			}
			revert.push(() => {
				if (had) el.setAttribute(name, old);
				else el.removeAttribute(name);
			});
		};
		const norm = (href) => {
			try {
				const u = new URL(href, location.href);
				if (u.origin !== location.origin) return "";
				return (u.pathname.replace(/\/$/, "") || "/") + u.search;
			} catch {
				return "";
			}
		};
		// 点中的链接淡一点。只有文字的（帖子标题）直接把字调淡：以前调整个链接的透明度，浏览器要把整页的绘制属性重走一遍（首页一次 30ms 上下）。
		// 里面有图、有小标的还是用透明度。两种都不做过渡、只画一次：过渡的每一帧都赶在换页之前，新页面就晚那么久出来
		// （2026-12-27）。写成行内样式：链接自己的过渡和颜色在主题里都是 !important，只有行内的 !important 一定压得住
		const fade = (link, color) => {
			saveAttr(link, "data-nsmax-nav-pending", "");
			for (const [name, value] of [["transition", "none"], color ? ["color", `color-mix(in srgb, ${color} 72%, transparent)`] : ["opacity", ".72"]]) {
				const old = [link.style.getPropertyValue(name), link.style.getPropertyPriority(name)];
				link.style.setProperty(name, value, "important");
				revert.push(() => {
					if (old[0]) link.style.setProperty(name, ...old);
					else link.style.removeProperty(name);
					if (!link.getAttribute("style")) link.removeAttribute("style");
				});
			}
		};
		const markActive = (url, clicked) => {
			// 字色在改别的东西之前读：这时样式是现成的，不会逼浏览器当场重算
			const color = clicked instanceof Element && !clicked.childElementCount ? getComputedStyle(clicked).color : "";
			const targetFull = (url.pathname.replace(/\/$/, "") || "/") + url.search;
			const targetPath = url.pathname.replace(/\/$/, "") || "/";
			const navMenus = [];
			for (const menu of document.querySelectorAll("#nsk-head ul.nav-menu, body > header > ul.mobile-nav")) {
				if (!menu.querySelector(":scope > #toggle-left-panel")) navMenus.push(menu);
			}
			const inHeaderNav = clicked && navMenus.some((menu) => menu.contains(clicked));
			const hasHeaderMatch = inHeaderNav || targetPath === "/" || navMenus.some((menu) => Array.from(menu.querySelectorAll("a[href]")).some((a) => (norm(a.href).split("?")[0] || "") === targetPath));
			if (hasHeaderMatch) {
				for (const menu of navMenus) {
					const links = Array.from(menu.querySelectorAll("a[href]"));
					const hits = links.filter((a) => a === clicked || (norm(a.href).split("?")[0] || "") === targetPath);
					if (!hits.length && targetPath !== "/") continue;
					for (const a of links) {
						const li = a.parentElement?.tagName === "LI" ? a.parentElement : null;
						const on = hits.includes(a);
						saveAttr(a, "data-nsmax-header-cat-on", on ? "" : null);
						saveAttr(a, "aria-current", on ? "page" : null);
						saveClass(a, "active", on);
						saveClass(a, "router-link-exact-active", on);
						if (li) {
							saveClass(li, "active", on);
							saveClass(li, "current-category", on);
						}
					}
				}
			}
			const controller = document.querySelector("#nsk-body-left > .post-list-controler");
			if (controller) {
				const sorter = controller.querySelector(":scope > .sorter");
				const sorterLinks = sorter ? Array.from(sorter.querySelectorAll("a")) : [];
				const matchedSorter = sorterLinks.find((a) => (clicked && a === clicked) || (a.hasAttribute("href") && norm(a.href) === targetFull));
				const kindLinks = Array.from(controller.querySelectorAll(".nsmax-kind-tab, a.nsmax-essence-tab"));
				const matchedKind = kindLinks.find((a) => (clicked && a === clicked) || (a.hasAttribute("href") && norm(a.href) === targetFull));
				if (matchedSorter) {
					for (const a of sorterLinks) {
						const on = a === matchedSorter;
						saveClass(a, "selected", on);
						saveClass(a, "active", on);
						saveAttr(a, "aria-current", on ? "page" : null);
					}
					if (!matchedKind) {
						for (const a of kindLinks) {
							saveAttr(a, "data-nsmax-on", null);
							saveClass(a, "active", false);
							saveAttr(a, "aria-current", null);
						}
						saveAttr(controller, "data-nsmax-kind-on", null);
					}
				}
				if (matchedKind) {
					for (const a of kindLinks) {
						const on = a === matchedKind;
						saveAttr(a, "data-nsmax-on", on ? "" : null);
						saveClass(a, "active", on);
						saveAttr(a, "aria-current", on ? "page" : null);
					}
					if (!matchedSorter) {
						for (const a of sorterLinks) {
							saveClass(a, "selected", false);
							saveClass(a, "active", false);
							saveAttr(a, "aria-current", null);
						}
					}
					saveAttr(controller, "data-nsmax-kind-on", "");
				}
			}
			const fansSwitcher = document.querySelector(".fans-switcher");
			if (fansSwitcher) {
				const fansLinks = Array.from(fansSwitcher.querySelectorAll("a.switcher-item[href]"));
				const matchedFans = fansLinks.find((a) => (clicked && a === clicked) || norm(a.href) === targetFull);
				if (matchedFans) {
					for (const a of fansLinks) {
						const on = a === matchedFans;
						saveClass(a, "selected", on);
						saveAttr(a, "aria-current", on ? "page" : null);
					}
				}
			}
			const mobileCats = document.querySelector("#left-slide-panel .category-mobile");
			if (mobileCats) {
				const catLinks = Array.from(mobileCats.querySelectorAll("a[href]"));
				const matchedCat = catLinks.find((a) => (clicked && a === clicked) || norm(a.href) === targetFull || (norm(a.href).split("?")[0] || "") === targetPath);
				if (matchedCat) {
					for (const a of catLinks) {
						const on = a === matchedCat;
						saveClass(a, "selected", on);
						saveAttr(a, "aria-current", on ? "page" : null);
					}
				}
			}
			for (const pager of document.querySelectorAll(".nsk-pager")) {
				const matched = Array.from(pager.querySelectorAll("a.pager-pos[href]")).find((a) => (clicked && pager.contains(clicked) && a === clicked) || norm(a.href) === targetFull);
				if (!matched) continue;
				for (const cur of pager.querySelectorAll(".pager-cur, [data-nsmax-pg-cur]")) {
					saveClass(cur, "pager-cur", false);
					saveClass(cur, "active", false);
					saveClass(cur, "current", false);
					saveAttr(cur, "data-nsmax-pg-cur", null);
				}
				saveClass(matched, "pager-cur", true);
				saveClass(matched, "active", true);
				saveAttr(matched, "data-nsmax-pg-cur", "");
				saveAttr(matched, "aria-current", "page");
			}
			for (const a of document.querySelectorAll(".nsmax-account-menu a[href]")) {
				const hrefNorm = norm(a.href);
				if (a === clicked || (hrefNorm && (hrefNorm === targetFull || hrefNorm.split("?")[0] === targetPath))) {
					saveAttr(a, "data-nsmax-nav-pending", "");
				}
			}
			const leftNav = document.getElementById("nsk-left-panel-container");
			if (leftNav) {
				const leftLinks = Array.from(leftNav.querySelectorAll("a[href]"));
				const leftHit = leftLinks.find((a) => a === clicked || (norm(a.href).split("?")[0] || "") === targetPath);
				if (leftHit) {
					for (const a of leftLinks) {
						const on = a === leftHit;
						const li = a.parentElement?.tagName === "LI" ? a.parentElement : null;
						saveAttr(a, "data-nsmax-header-cat-on", on ? "" : null);
						saveAttr(a, "aria-current", on ? "page" : null);
						saveClass(a, "active", on);
						if (li) {
							saveClass(li, "active", on);
							saveClass(li, "current-category", on);
						}
					}
				}
			}
			if (clicked && clicked instanceof Element && clicked.closest("#nsk-body, #nsk-frame, #nsk-left-panel-container, #left-slide-panel, dialog.nsmax-mobile-nav") && !clicked.hasAttribute("aria-current")) fade(clicked, color);
		};
		const start = (url, clicked) => {
			stop();
			if (url) markActive(url, clicked);
			timer = setTimeout(() => {
				const host = document.body || document.documentElement;
				if (!host) return;
				const bar = document.createElement("div");
				bar.id = "nsmax-nav-progress";
				bar.setAttribute("aria-hidden", "true");
				bar.setAttribute("data-on", "");
				host.append(bar);
			}, 80);
			giveUp = setTimeout(stop, 15e3);
		};
		nsmaxNavStart = start;
		window.addEventListener("pageswap", (event) => {
			clearBar();
			// 电脑上后退 / 前进不播过渡（2026-11-20；手机布局照旧）：要回去的那页多半在往返缓存里，原样瞬间回来。过渡反而要先给这页截一帧，
			// 恢复的那页再一帧帧把淡入画完（恢复时浏览器要重算几遍整页样式，每帧都慢）：4 倍降速实测从帖子后退回列表，
			// 整页到位从约 0.96 秒（淡入拖到最后）变成约 0.62 秒（直接换好）。点链接进新页面照旧淡入
			try {
				const transition = event.viewTransition;
				if (!transition || event.activation?.navigationType !== "traverse" || document.documentElement.hasAttribute("data-nsmax-touch")) return;
				// 跳过时 ready / finished 会以「已跳过」拒绝：接住，不报未处理的错误
				for (const promise of [transition.ready, transition.finished, transition.updateCallbackDone]) promise?.catch?.(() => {});
				transition.skipTransition();
			} catch {}
		});
		window.addEventListener("pagehide", stop);
		window.addEventListener("pageshow", stop);
		window.addEventListener("click", (event) => {
			if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
			const link = event.target instanceof Element ? event.target.closest("a") : null;
			if (link && (!link.target || link.target === "_self") && !link.hasAttribute("download")) lastClick = { el: link, at: performance.now() };
		}, true);
		const nav = window.navigation;
		if (nav && typeof nav.addEventListener === "function") {
			nav.addEventListener("navigate", (event) => {
				try {
					if (event.hashChange || event.downloadRequest || event.destination?.sameDocument) return;
					const url = new URL(event.destination.url);
					if (url.origin !== location.origin) return;
					const clicked = lastClick && performance.now() - lastClick.at < 300 ? lastClick.el : null;
					lastClick = null;
					// 电脑上后退 / 前进（2026-11-20；手机布局照旧）：多半从往返缓存瞬间回来，不提前改高亮、只留 0.08 秒后的进度条。
					// 以前照样按目标地址把顶栏、侧栏、页码的高亮全改一遍：要离开的这页先算一遍样式、再画一帧，
					// 同一个渲染进程排在后面的「从缓存恢复」就得等它（4 倍降速实测从帖子后退回列表多等约 0.4 秒）
					start(event.navigationType === "traverse" && !document.documentElement.hasAttribute("data-nsmax-touch") ? null : url, clicked);
				} catch {}
			});
			nav.addEventListener("navigateerror", stop);
			return;
		}
		// 没有 Navigation API 的浏览器（Safari）：看站内链接的普通点击，站点自己没拦下的才算
		nsmaxNavClick = (event) => {
			if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
			const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
			if (!link || link.target && link.target !== "_self" || link.hasAttribute("download")) return;
			let url;
			try { url = new URL(link.href, location.href); } catch { return; }
			if (url.origin !== location.origin || url.pathname === location.pathname && url.search === location.search) return;
			start(url, link);
		};
		window.addEventListener("click", nsmaxNavClick);
	}

	function revealRegion(region) {
		const root = document.documentElement;
		if (!root) return;
		if (region === "right" && root.hasAttribute("data-nsmax-boot-right")) {
			root.setAttribute("data-nsmax-boot-fade", "");
			setTimeout(() => root.removeAttribute("data-nsmax-boot-fade"), 400);
		}
		root.removeAttribute(`data-nsmax-boot-${region}`);
		// 最后一块整理好：结束「旧页面停留」，转入正常的快速交叉淡入。
		const regions = Array.isArray(typeof NSMAX_BOOT_REGIONS !== "undefined" ? NSMAX_BOOT_REGIONS : null) ? NSMAX_BOOT_REGIONS : ["header", "left", "right"];
		if (!regions.some((name) => root.hasAttribute(`data-nsmax-boot-${name}`))) root.removeAttribute("data-nsmax-vt-hold");
	}
	// 兜底显示（页面加载完或 2.5 秒后还没整理的区域）才淡入；页面解析阶段整理好的区域还没画出来过，直接显示。
	function revealAll() {
		const root = document.documentElement;
		nsmaxReleaseBody?.();
		const regions = Array.isArray(typeof NSMAX_BOOT_REGIONS !== "undefined" ? NSMAX_BOOT_REGIONS : null) ? NSMAX_BOOT_REGIONS : ["header", "left", "right"];
		if (!root || !regions.some((region) => root.hasAttribute(`data-nsmax-boot-${region}`))) return;
		if (!nsmaxVtRevealed) root.setAttribute("data-nsmax-boot-fade", "");
		for (const region of regions) revealRegion(region);
		if (!nsmaxVtRevealed) setTimeout(() => root.removeAttribute("data-nsmax-boot-fade"), 400);
	}
	// 页面加载完后才插入的块（侧栏热榜、NQ 快捷入口）：页面解析阶段按上次实测的高度先在原位置留出空白，
	// 插入时同一帧撤掉，内容不会被顶开。没有记录（第一次使用）时不预留；2.5 秒后无论如何撤掉。
	// 已经撤掉过的预留不再重新加：模块有时比页面解析阶段先完成插入（站点脚本与脚本加载的先后不固定），
	// 这时再按记录预留，空白会一直挂到 2.5 秒兜底才撤掉，下面的卡片先被顶开再跳回来。
	// margin / padding：在原值上加上位移；min-height：shift 是要撑到的整体高度（含内边距与边框）。
	function reserveSpace(name, element, property, shift) {
		if (!element || !(shift > 0) || shift > 2e3 || nsmaxReleased.has(name) || nsmaxReserved.has(name)) return;
		const style = getComputedStyle(element);
		let value;
		if (property === "min-height") {
			const extra = style.boxSizing === "border-box" ? 0 : ["padding-top", "padding-bottom", "border-top-width", "border-bottom-width"].reduce((sum, key) => sum + (parseFloat(style.getPropertyValue(key)) || 0), 0);
			value = shift - extra;
		} else {
			let base = parseFloat(style.getPropertyValue(property)) || 0;
			// 上外边距会和前一个可见兄弟的下外边距合并：按合并后的间距再加上位移。
			if (property === "margin-top") {
				let previous = element.previousElementSibling;
				while (previous && getComputedStyle(previous).display === "none") previous = previous.previousElementSibling;
				if (previous) base = Math.max(base, parseFloat(getComputedStyle(previous).marginBottom) || 0);
			}
			value = base + shift;
		}
		element.style.setProperty(property, `${value}px`, "important");
		nsmaxReserved.set(name, () => {
			element.style.removeProperty(property);
			if (!element.getAttribute("style")) element.removeAttribute("style");
		});
	}
	function releaseReserve(name) {
		nsmaxReleased.add(name);
		nsmaxReserved.get(name)?.();
		nsmaxReserved.delete(name);
	}
	function clearToolsGutter() {
		for (const name of ["--nsmax-body-max", "--nsmax-body-pad"]) document.documentElement.style.removeProperty(name);
	}
	function featureState(id) {
		const { gm, local } = nsmaxReadFeatureState(id);
		return { ...gm, ...local };
	}
	function featureEnabled(feature) {
		return normalizeSettings([feature], { [feature.id]: GM_getValue$1(SETTINGS_KEY, {})?.[feature.id] })[feature.id];
	}
	function sidebarNavSettings() {
		const options = normalizeSettings([sidebarNav], { [sidebarNav.id]: GM_getValue$1(SETTINGS_KEY, {})?.[sidebarNav.id] })[sidebarNav.id];
		if (!options.enabled) return null;
		const hidden = new Set(filterLines(options.hidden === "生活\nDev\n贴图\n沙盒" ? NSMAX_HIDDEN_DEFAULT : options.hidden).map((name) => name.toLocaleLowerCase()));
		return {
			hidden,
			names: new Set([...NSMAX_CATEGORY_NAMES, ...hidden]),
			dedupe: options.dedupe
		};
	}
	function nsmaxAddClasses(element, ...names) {
		if (!element) return;
		for (const name of names) if (!element.classList.contains(name)) element.classList.add(name);
	}
	// 列表的一行、评论的一层（还没解析完的先不动，下一遍再来）。自动翻页接上来的只整理新的这几个，不再把整页过一遍
	function nsmaxAliasListRow(item) {
		if (!nsmaxParsedPast(item)) return;
		nsmaxAddClasses(item, "post-item");
		if (item.querySelector(".post-title svg.pined, .post-title .pined")) nsmaxAddClasses(item, "topic-pinned");
		nsmaxAddClasses(item.querySelector(".post-list-content"), "post-body");
		nsmaxAddClasses(item.querySelector(".post-info"), "post-meta");
		nsmaxAddClasses(item.querySelector(".post-category"), "post-forum-badge");
	}
	function nsmaxAliasFloor(item) {
		if (!nsmaxParsedPast(item)) return;
		nsmaxAddClasses(item, "comment-item");
		nsmaxAddClasses(item.querySelector(".nsk-content-meta-info"), "post-head");
		nsmaxAddClasses(item.querySelector(".author-info > a.author-name, .author-info > a"), "post-author");
		nsmaxAddClasses(item.querySelector(".floor-link"), "post-reply-no");
		nsmaxAddClasses(item.querySelector(".comment-menu"), "post-ops");
	}
	// 把真实 NodeSeek DOM 映射到 SB Theme UI 套件的语义类名，让套件的帖子、正文、导航和组件规则直接复用。
	function nsmaxApplySbSuiteAliases() {
		for (const hint of document.querySelectorAll('.md-editor .tab-select > div:not([data-nsmax-md-hint])')) if (/^支持\s*markdown\s*语法$/i.test(hint.textContent?.trim() || "")) hint.setAttribute('data-nsmax-md-hint','');
		const add = nsmaxAddClasses;
		const header = pickSiteHeader();
		add(header, "top");
		const head = document.querySelector("#nsk-head");
		add(head, "bar");
		add(head?.querySelector("strong.site-title > a, .site-title > a"), "brand");
		// 手机版顶栏的 ul.nav-menu 是 ≡ / 标志 / 搜索 / 深浅色那一排，不是版块导航（版块在 ul.mobile-nav）
		if (!head?.querySelector("#toggle-left-panel")) add(head?.querySelector("ul.nav-menu"), "forum-nav");
		const search = head?.querySelector("form.search-box, form.search-form");
		add(search, "search-form");
		add(search?.querySelector("#search-site2, input:not([type=hidden]):not(#search-site)"), "search-input");
		add(search?.querySelector("button"), "search-btn");

		const frame = document.querySelector("#nsk-frame");
		const body = document.querySelector("#nsk-body");
		const left = document.querySelector("#nsk-body-left");
		add(frame, "wrap");
		add(body, "forum-layout");
		add(left, "forum-main", "main-panel");
		add(document.querySelector("#nsk-right-panel-container"), "sidebar");
		const list = document.querySelector("ul.post-list");
		add(list, "post-list");
		// 每一行、每一层只整理一次（2026-10-23：以前解析阶段每一遍、之后每次扫描都把 95 行各查 4 遍）：行上已经有 post-item /
		// comment-item 就是整理过了——站点重画这一行时这个类会跟着没了，那时再整理；还没解析完的行先不动，下一遍再来
		if (document.getElementsByClassName("post-list-item").length) {
			for (const item of document.querySelectorAll("ul.post-list > li.post-list-item:not(.post-item)")) nsmaxAliasListRow(item);
		}

		const post = document.querySelector(".nsk-post");
		add(post, "post-entry");
		if (document.getElementsByClassName("content-item").length) {
			for (const item of document.querySelectorAll("ul.comments > li.content-item:not(.comment-item)")) nsmaxAliasFloor(item);
		}
		add(document.querySelector(".nsk-post .comment-menu"), "topic-actions");

		const footer = document.querySelector("body > footer");
		add(footer, "footer");
		add(footer?.querySelector(".contain"), "footer-inner");
		for (const list of footer?.querySelectorAll("ul") || []) add(list, "footer-links");
	}
	// 页面解析阶段的整理：不等整页加载完（DOMContentLoaded），顶栏、左侧栏、右侧栏各自一解析完，就立即做只加属性、
	// 不改结构的那部分整理（精简顶栏、吸顶标记、隐藏版块与重复项、用户卡与发帖按钮），然后显示这一块——
	// 首屏直接是整理好的样子，不再先空着再淡入。会插入新元素的部分（热榜面板、NQ 快捷入口）仍在页面加载完后由各模块完成，
	// 避免和站点自己的脚本抢着改同一块 DOM；各模块启动后沿用同一份标记继续跟踪页面变化。
	function startEarlyPass(options) {
		const root = document.documentElement;
		const regions = Array.isArray(typeof NSMAX_BOOT_REGIONS !== "undefined" ? NSMAX_BOOT_REGIONS : null) ? NSMAX_BOOT_REGIONS : ["header", "left", "right"];
		const pending = new Set(regions);
		// 元素后面已经出现兄弟节点（或页面已解析完），说明解析器已经越过它的结束标签。
		const parsed = (element) => {
			if (document.readyState !== "loading") return true;
			for (let node = element; node && node !== document.body; node = node.parentElement) if (node.nextSibling) return true;
			return false;
		};
		const region = (name, find, work) => {
			if (!pending.has(name)) return;
			const element = find();
			if (!element || !parsed(element)) return;
			pending.delete(name);
			try {
				work(element);
			} catch (error) {
				nsmaxRecordError(`early:${name}`, error);
			}
			revealRegion(name);
		};
		// 主栏和右栏一起出现（2026-10-18）：右栏在页面最后才解析出来，站点的资料卡还要再晚一点才画；以前帖子列表先一行行出来，
		// 右栏隔一会儿才整块冒出来。脚本开始时右栏还没好、主栏也还没出来几行的话，先不显示整个主体（#nsk-body：帖子列表 / 帖子
		// 和右栏），等右栏整理好（资料卡、今日热门、最近浏览都在）再一起淡入；最多等 1.5 秒，之后照常边解析边显示。
		// 只在有右栏的页面（列表、帖子、搜索、精华）的宽屏上这样做
		let bodyHeld = false;
		const releaseBody = () => {
			if (!bodyHeld) return;
			bodyHeld = false;
			try { performance.mark("nsmax:body-release"); } catch {}
			if (!nsmaxVtRevealed) root.setAttribute("data-nsmax-boot-fade", "");
			root.removeAttribute("data-nsmax-boot-body");
			if (!nsmaxVtRevealed) setTimeout(() => root.removeAttribute("data-nsmax-boot-fade"), 400);
		};
		nsmaxReleaseBody = releaseBody;
		try {
			const right = document.getElementById("nsk-right-panel-container");
			const ready = right && parsed(right) && !right.querySelector("#usercard-me.skeleton");
			if (!nsmaxRenderHeld && document.readyState === "loading" && nsmaxForumPage() && matchMedia("(min-width: 960px)").matches && !ready && document.querySelectorAll("#nsk-body-left :is(li.post-list-item, li.content-item)").length < 3) {
				bodyHeld = true;
				root.setAttribute("data-nsmax-boot-body", "");
				setTimeout(releaseBody, 1500);
				try { performance.mark("nsmax:body-hold"); } catch {}
			}
		} catch {}
		let domRevision = 1, stepRevision = 0, stepParsed = false;
		const step = () => {
			if (!document.body) return;
			stepRevision = domRevision;
			stepParsed = false;
			if (document.getElementById("nsk-right-panel-container")) nsmaxTry("early:nsmaxThemeRequire", () => nsmaxThemeRequire("side"));
			nsmaxTry("early:nsmaxApplySbSuiteAliases", nsmaxApplySbSuiteAliases);
			const earlyPath = location.pathname;
			// 先按地址判断再调用：nsmaxPrepareSpace 有近 400 行，别的页面上调用一次就要先整段编译（首帧前 4 倍降速下约 5ms），进去又马上返回
			if (/^\/space\/\d+/.test(earlyPath)) nsmaxTry("early:nsmaxPrepareSpace", nsmaxPrepareSpace);
			if (earlyPath === "/search" && parsed(document.getElementById("nsk-body-left"))) nsmaxTry("early:nsmaxPrepareSearch", nsmaxPrepareSearch);
			if (/^\/board(?:\/|$)/.test(earlyPath) && parsed(document.querySelector(".board-container, #nsk-body-left"))) nsmaxTry("early:nsmaxPrepareBoard", nsmaxPrepareBoard);
			if (/^\/(?:credit|ruling|stardust\/list)(?:\/|$)/.test(earlyPath)) {
				nsmaxTry("early:nsmaxPrepareCredit", nsmaxPrepareCredit);
				nsmaxTry("early:nsmaxWatchCredit", () => nsmaxWatchCredit({ signal: new AbortController().signal }));
			}
			// 登录 / 注册页的卡片、设置页的页签：站点表单一解析出来就排好。以前等模块挂载才改，表单先满宽画出来再缩成卡片，
			// 设置页先画表单再被插进来的页签往下推 50px（2026-10-30）
			if (NSMAX_AUTH_PAGES[earlyPath]) nsmaxTry("early:nsmaxPrepareAuth", nsmaxPrepareAuth);
			if (/^\/setting(?:\/|$)/.test(earlyPath)) {
				nsmaxTry("early:nsmaxPrepareSetting", nsmaxPrepareSetting);
				nsmaxTry("early:nsmaxWatchSetting", () => nsmaxWatchSetting({ signal: new AbortController().signal }));
			}
			// 我的关注 / 粉丝、个人主页：站点画出卡片的那一刻就改好（见 nsmaxWatchFans / nsmaxWatchSpace），不等模块挂载
			nsmaxTry("early:nsmaxWatchFans", () => nsmaxWatchFans({ signal: new AbortController().signal }));
			nsmaxTry("early:nsmaxWatchSpace", () => nsmaxWatchSpace({ signal: new AbortController().signal }));
			nsmaxTry("early:nsmaxPrizeBadges", () => nsmaxPrizeBadges(parsed));
			nsmaxTry("early:nsmaxProcessPostListRows", nsmaxProcessPostListRows);
			const stats = document.querySelector("#nsk-right-panel-container .user-stat");
			if (stats && parsed(stats)) nsmaxTry("early:nsmaxBuildAccountCard", nsmaxBuildAccountCard);
			if (document.querySelector("#nsk-head, #nsk-left-panel-container, #nsk-right-panel-container .user-stat")) nsmaxTry("early:icons", () => (nsmaxIconSwapper || (nsmaxIconSwapper = createIconSwapper())).apply());
			if (!root.hasAttribute("data-nsmax-site") && document.getElementById("nsk-body")) root.setAttribute("data-nsmax-site", "");
			region("header", () => document.querySelector("#nsk-head, body > header, header.nsk-header, .nsk-header, body > div > header"), (candidate) => {
				const header = pickSiteHeader() || candidate;
				// 手机版顶栏（服务器按手机 UA 输出：≡ + 标志 + 搜索图标 + 深浅色，版块单独一排 ul.mobile-nav）：主题按这个标记排手机顶栏
				root.toggleAttribute("data-nsmax-mhead", !!document.getElementById("toggle-left-panel"));
				if (options.glassHeader) {
					header.setAttribute("data-nsmax-header", "");
					if (!header.querySelector("#nsk-head") && getComputedStyle(header).position === "static") {
						header.setAttribute("data-nsmax-sticky", "");
						root.setAttribute("data-nsmax-sticky-header", "");
					}
				}
				if (options.minimalHeader) {
					(nsmaxHeaderPlanner || (nsmaxHeaderPlanner = createHeaderPlanner())).apply();
					nsmaxPlaceHeaderButtons(GM_getValue$1(SETTINGS_KEY, {})?.["content-filter"]?.enabled !== false);
					nsmaxHeaderExtras();
				}
				nsmaxTry("early:nsmaxPlaceMenuButton", nsmaxPlaceMenuButton);
				(nsmaxIconSwapper || (nsmaxIconSwapper = createIconSwapper())).apply("header");
			});
			region("left", () => document.getElementById("nsk-left-panel-container"), () => {
				(nsmaxIconSwapper || (nsmaxIconSwapper = createIconSwapper())).apply("left");
				const nav = sidebarNavSettings();
				if (nav) {
					injectSidebarNavStyles();
					const found = markSidebarNav(nav, (element, attribute, value = "") => { if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value); });
					if (found) {
						nsmaxSideNavContainer = found.best.container;
						root.setAttribute("data-nsmax-sidenav-page", "");
						const navOptions = featureEnabled(sidebarNav);
						if (navOptions.shortcuts.trim()) {
							const container = found.best.container;
							reserveSpace("nav", container, /^(UL|OL)$/.test(container.tagName) ? "margin-bottom" : "padding-bottom", featureState("sidebar-nav")["reserve-shift"]);
						}
					}
				}
				nsmaxTry("early:nsmaxSyncSidenav", nsmaxSyncSidenav);
				if (options.minimalHeader) nsmaxTry("early:nsmaxHeaderExtras", nsmaxHeaderExtras);
			});
			// 发帖页与无右栏子页面（/board、/ruling、/space/*）：主栏 / 外框一解析完就按记下的资料补一个右栏，首屏就是两栏，避免首帧后再横向跳 280px
			if (nsmaxNewPostPage() && document.getElementById("nsk-body-left") && parsed(document.getElementById("nsk-body-left"))) {
				nsmaxTry("early:new-side", () => nsmaxPrepareSidePage(true));
			} else if (nsmaxSidePage() && document.getElementById("nsk-frame") && parsed(document.getElementById("nsk-frame"))) {
				nsmaxTry("early:side-page", () => nsmaxPrepareSidePage(true));
			}
			// 右栏：服务器只给资料卡一个 #usercard-me 骨架，站点脚本解析到它后面时才画出真正的资料卡（真实站点上晚约 0.2 秒）。
			// 等资料卡画好再整理、再显示：侧栏资料卡、今日热门、最近浏览在同一帧一起出现，不先露出骨架、再一张张补上。
			// 页面解析完资料卡还没画好时不再等。
			region("right", () => {
				const sidebar = document.getElementById("nsk-right-panel-container");
				return sidebar && document.readyState === "loading" && sidebar.querySelector("#usercard-me.skeleton") ? null : sidebar;
			}, (sidebar) => {
				nsmaxTry("early:nsmaxBuildAccountCard", nsmaxBuildAccountCard);
				(nsmaxCardMarker || (nsmaxCardMarker = createCardMarker({ hideNewMembers: options.hideNewMembers }))).apply();
				(nsmaxIconSwapper || (nsmaxIconSwapper = createIconSwapper())).apply("right");
				// 热榜面板的位置与 mountHotSidebar 一致：首页在「快捷入口」面板前，其他页面在右侧栏最上方。
				// 有缓存时按缓存画出来，没有时画同样高的骨架（见 nsmaxEarlyHotPanel），模块挂载后原地接管
				const hot = featureEnabled(hotRankings);
				if (location.hostname === "www.nodeseek.com" && hot.enabled && hot.sidebar) try { nsmaxEarlyHotPanel(sidebar, hot); } catch (error) { nsmaxRecordError("early:hot", error); }
				try { nsmaxEarlyRecentPanel(sidebar); } catch (error) { nsmaxRecordError("early:recent", error); }
			});
			// 这一页没有某一块（如窗口较窄时站点不渲染左侧栏）：左侧栏在主体解析完、其余在整页解析完还没出现就不再等，
			// 直接撤掉它的遮罩，不用等 2.5 秒兜底；否则站内跳转的过渡动画也会一直因为「还有区域没整理好」被跳过。
			const main = document.getElementById("nsk-body");
			for (const name of [...pending]) if (document.readyState !== "loading" || name === "left" && main && parsed(main)) {
				pending.delete(name);
				revealRegion(name);
			}
			// 右栏整理好了（或页面解析完了还没有右栏）：主栏和右栏一起显示
			if (!pending.has("right")) releaseBody();
			// 帖子列表里作者名后面的等级徽章：先放一个和读完后差不多宽的空占位（首屏就在），徽章模块启动后接着用它，
			// 读完资料时这一行的浏览数、回复数等不会被一下推开。
			if (badgePlaceholders) for (const author of document.querySelectorAll("ul.post-list .post-info a.info-author:not([data-nsmax-badge-slot])")) {
				if (!parsed(author)) continue;
				author.setAttribute("data-nsmax-badge-slot", "");
				if (author.nextElementSibling?.matches(".nspp-user-badges")) continue;
				const slot = document.createElement("span");
				slot.className = "nspp-user-badges";
				slot.setAttribute("data-nsmax-early", "");
				slot.setAttribute("aria-hidden", "true");
				author.after(slot);
			}
			// 列表顶部的排序切换与分页：帖子列表一出现就整理（排序在列表之前），之后每个分页解析完再整理一次。
			if (!listSeen && document.querySelector("ul.post-list") || Array.from(document.querySelectorAll(".nsk-pager:not([data-nsmax-pager])")).some(parsed)) {
				listSeen ||= !!document.querySelector("ul.post-list");
				nsmaxTry("early:list-controls", () => (nsmaxListMarker || (nsmaxListMarker = createListControlMarker())).apply(parsed));
			}
			// 帖子页楼层对齐：每解析出一段楼层就标记（见 nsmaxMarkPostLayout），首屏就是对齐好的样子，不会先错开再跳回来。
			if (root.dataset.nsmaxPage === "post") nsmaxTry("early:nsmaxMarkPostLayout", nsmaxMarkPostLayout);
			nsmaxEarlyVisuals(parsed);
			// 页尾之后还有同步脚本（如 Cloudflare 邮件解码）。正文、侧栏和页尾都齐了且整理好就画，
			// 不必等这些脚本下载完；资料卡还是骨架时继续等，最多仍由 1.2 秒兜底放行。
			if (nsmaxReleaseRender && !document.querySelector("#usercard-me.skeleton")) {
				const footer = document.querySelector("body > footer, #nsk-frame > footer");
				if (footer && parsed(footer)) {
					// 手机等页面本来就没有侧栏；解析到页尾之后不再等不存在的区域。
					for (const name of pending) revealRegion(name);
					pending.clear();
					releaseBody();
					nsmaxReleaseRender();
				}
			}
			observer.takeRecords();
			// 这一轮完整跑完、而且是在页面解析完之后跑的（中途出错不算，readystatechange 那一轮照常补）
			stepParsed = document.readyState !== "loading";
			if (!pending.size && (listSeen || !document.querySelector("ul.post-list")) && document.readyState !== "loading") observer.disconnect();
		};
		nsmaxEarlyStep = step;
		let listSeen = false;
		const badgePlaceholders = false;
		// 徽章模块没能启动（被关掉或出错）时，8 秒后撤掉还没被接手的占位。
		if (badgePlaceholders) setTimeout(() => {
			for (const slot of document.querySelectorAll(".nspp-user-badges[data-nsmax-early]")) slot.remove();
		}, 8e3);
		setTimeout(() => {
			for (const name of [...nsmaxReserved.keys()]) releaseReserve(name);
		}, 2500);
		let queued = 0;
		const observer = new MutationObserver(() => {
			domRevision++;
			// render hold 会一起挡住 rAF：页面尾部已齐时同步做最后一轮，才能在慢脚本之前放行。
			if (nsmaxReleaseRender && !document.querySelector("#usercard-me.skeleton")) {
				const footer = document.querySelector("body > footer, #nsk-frame > footer");
				if (footer && parsed(footer)) {
					cancelAnimationFrame(queued);
					queued = 0;
					step();
					return;
				}
			}
			if (!queued) queued = requestAnimationFrame(() => { queued = 0; step(); });
		});
		observer.observe(document, {
			childList: true,
			subtree: true
		});
		// Tampermonkey 默认是异步注入：脚本开始执行时页面可能已经解析了一大半、甚至已经过了 DOMContentLoaded。
		// 已经解析出来的部分在脚本执行完（微任务，早于下一次画面）就整理一遍，不等下一次 DOM 变动；
		// 已经过了 DOMContentLoaded 的话这个事件不会再来，整理完直接停止观察（以前顶栏、侧栏会一直遮着，等 2.5 秒兜底才出来）
		if (document.readyState === "loading") {
			// 页面解析完的那一刻（readyState 变成 interactive：站点的延迟 / 模块脚本还没开始跑，浏览器还没画第一帧）就同步整理一次。
			// 2026-10-19：以前要等下一帧的 requestAnimationFrame 或 DOMContentLoaded；真站上解析完到 DOMContentLoaded 之间站点的
			// 模块脚本要跑两三百毫秒，第一帧先画出来了，楼中楼收进框里（签名跟着收起）、面包屑、作者栏接着才变，进帖子看着一卡一卡的
			document.addEventListener("readystatechange", () => {
				if (document.readyState !== "interactive") return;
				cancelAnimationFrame(queued);
				queued = 0;
				// 页尾一齐、观察器那一轮（见上面）已经在解析完之后同步跑过，之后页面也没再变：同样的页面再整理一遍只是白跑
				// （2026-11-20 实测列表页 4 倍降速下这一遍约 9ms，正好压在首帧前）
				if (stepParsed && stepRevision === domRevision) return;
				domRevision++;
				step();
			}, { once: true });
			document.addEventListener("DOMContentLoaded", () => {
				observer.disconnect();
				cancelAnimationFrame(queued);
				queued = 0;
				if (stepRevision !== domRevision || pending.size) step();
			}, { once: true });
			if (document.body) queueMicrotask(step);
		} else {
			observer.disconnect();
			queueMicrotask(step);
		}
	}
	// 站点（Vue）晚挂上来的操作菜单当场认出来（2026-12-13）：主帖的「点赞 / 收藏…」和楼层的「回复 / 引用…」是站点脚本跑起来以后才放进页面的，
	// 以前要等下一轮整页整理（一两帧到一百多毫秒）才加上主题认的类名、换成主题图标，这期间露着原站的样式，换完主帖矮 14px、
	// 每条楼中楼矮 21px（iPhone 实测原样露 60–100ms）。现在菜单一放进页面，画出来之前就整理好
	function nsmaxWatchPostMenus() {
		if (nsmaxPageKind() !== "post" || typeof MutationObserver !== "function") return;
		const tag = (menu) => {
			if (menu.closest(".nsk-post")) {
				if (!menu.classList.contains("topic-actions")) menu.classList.add("topic-actions");
				nsmaxTry("menus:nsmaxCleanPostActions", () => nsmaxCleanPostActions(menu));
				return;
			}
			// 已经归到右上角那一行的菜单（站点后来又往里加按钮），楼层是再外面一层
			const floor = menu.parentElement?.matches(".nsmax-floor-actions") ? menu.parentElement.parentElement : menu.parentElement;
			if (!floor?.matches("ul.comments li.content-item")) return;
			// 收进楼中楼的回复不在 ul.comments 下面一层了，类名照旧只给楼层本身的菜单加（和整页整理一样），图标都换
			if (floor.parentElement?.matches("ul.comments") && !menu.classList.contains("post-ops")) menu.classList.add("post-ops");
			nsmaxTry("menus:nsmaxCleanPostActions", () => nsmaxCleanPostActions(menu));
			// 楼层的操作和楼号也当场归到右上角那一行（2026-12-27）：以前等下一轮整页整理，菜单先在正文下面占一行，
			// 每层先高 7px、楼中楼每条高 22px，过一两帧到一百多毫秒再收回去，下面的楼层跟着往下掉、再弹回来
			nsmaxTry("menus:nsmaxGroupFloorActions", () => nsmaxGroupFloorActions(null, [floor]));
		};
		const observer = new MutationObserver((records) => {
			const menus = new Set();
			for (const record of records) {
				// 站点有时先放一个空菜单，再往里加按钮：加按钮时也要整理
				const host = record.target.nodeType === 1 ? record.target.closest(".comment-menu") : null;
				if (host) menus.add(host);
				for (const node of record.addedNodes) {
					if (node.nodeType !== 1) continue;
					if (node.classList.contains("comment-menu")) menus.add(node);
					else if (node.firstElementChild) for (const menu of node.getElementsByClassName("comment-menu")) menus.add(menu);
				}
			}
			// 站点刚挂上来的菜单先按楼号对一遍（见 nsmaxPageFloorMenus），再整理
			let moved = false;
			if (menus.size) nsmaxTry("menus:rebind", () => { moved = nsmaxRebindFloorMenus(); });
			const tagAll = () => { for (const menu of menus) tag(menu); };
			tagAll();
			// 重新对上的菜单，站点（Vue）下一个微任务才重画，「编辑」和「回复」那时才换过来：画完再整理一遍，仍然赶在画面出来之前（2026-12-28）
			if (moved) Promise.resolve().then(tagAll);
		});
		whenBody((body) => observer.observe(body, { childList: true, subtree: true }));
	}
	// 小头像点了要进主页（2026-12-27）：站点给列表行、楼层的头像绑了点击，拦下链接、弹它自己的旧资料卡。旧卡主题里不显示（悬停时有新的资料卡），
	// 点下去就什么反应也没有。在捕获阶段截住，不让这一下走到头像自己的监听上，链接照常打开；按着 Ctrl 点也能开新标签页
	function nsmaxFreeAvatars() {
		document.addEventListener("click", (event) => {
			const avatar = event.target instanceof Element && event.target.matches("img.avatar-normal") ? event.target : null;
			if (!avatar?.closest("a[href*='/space/']") || !document.documentElement.hasAttribute("data-nsmax-theme")) return;
			event.stopPropagation();
			// 这一下到不了 window 了，那边靠点击画进度条的（Safari，见 nsmaxNavProgress）在这里转告一声
			nsmaxNavClick?.(event);
		}, true);
	}
	function whenBody(callback) {
		if (document.body) return callback(document.body);
		const observer = new MutationObserver(() => {
			if (!document.body) return;
			observer.disconnect();
			callback(document.body);
		});
		observer.observe(document.documentElement || document, { childList: true, subtree: !document.documentElement });
	}
	// 首帧只算屏幕上的行（2026-10-30，样式见主题第 73 节）：按窗口高度分三档，一屏放得下的行直接画、只排一遍，后面的行第一帧画出来以后才开始算。
	// 用屏幕高度和窗口外框高度估：innerHeight 会逼浏览器当场排一次版，手机上 viewport 还没解析时读到的还是按 980px 宽换算的。
	// 脚本注入得晚、页面已经画过时不分档：那时再把行藏起来反而闪一下
	function nsmaxHoldOffscreenRows(root) {
		let painted = true;
		try { painted = performance.getEntriesByType("paint").length > 0; } catch {}
		if (painted || document.readyState === "complete") return;
		const height = nsmaxTouchLayout() ? screen.height : Math.min(screen.height, outerHeight || screen.height);
		const fold = height <= 900 ? "s" : height <= 1250 ? "m" : height <= 1700 ? "l" : "";
		if (!fold) return;
		root.dataset.nsmaxFold = fold;
		root.setAttribute("data-nsmax-cv-hold", "");
		// 第一帧不显示的行，脚本也先不整理：解析末尾那一轮整理的大头是逐行的活，撤掉遮挡之前补上
		nsmaxLateRows = `ul.post-list:not(.topic-carousel-panel)>li.post-list-item:nth-child(n+${{ s: 13, m: 19, l: 26 }[fold]})`;
		const release = () => {
			if (!nsmaxLateRows) return;
			nsmaxLateRows = null;
			nsmaxEarlyStep?.();
			root.removeAttribute("data-nsmax-cv-hold");
		};
		const afterFirstFrame = () => requestAnimationFrame(() => requestAnimationFrame(release));
		if (document.readyState === "loading") document.addEventListener("readystatechange", afterFirstFrame, { once: true });
		else afterFirstFrame();
		// 标签页在后台时 requestAnimationFrame 不跑，也没有第一帧要等
		setTimeout(release, 2500);
	}
	function applyThemeAttributes(root, options) {
		const first = !root.hasAttribute("data-nsmax-theme");
		root.setAttribute("data-nsmax-theme", "");
		const touch = nsmaxTouchLayout();
		root.toggleAttribute("data-nsmax-touch", touch);
		// 手机上「回到顶部」在页面顶上时收着（ui-runtime.js 的 onScroll 接着管）：打开时先当在顶上，不为它读滚动位置（会让浏览器当场排版）
		if (first && touch) root.setAttribute("data-nsmax-scroll-down", "");
		root.toggleAttribute("data-nsmax-auth", /^\/(?:signIn|register|login|signin|signup)(?:\.html)?\/?$/i.test(location.pathname));
		root.dataset.nsmaxPage = nsmaxPageKind();
		// 帖子页排法：经典（sb.sb 帖子页的左侧作者栏）或简洁（以前的紧凑排法），回复区标题栏的「简洁模式」切换，记在本机
		root.dataset.nsmaxPostLayout = nsmaxPostLayout();
		// 「抽奖」页（站内搜索「抽奖」当分类用，见 nsmaxLotteryView）：首屏就按分类页排，没确认是抽奖的行先不显示
		const isLotteryView = nsmaxIsLotteryView();
		root.toggleAttribute("data-nsmax-lottery-view", isLotteryView);
		// 长列表只画看得见的部分（design.css 第 53 节）：只在正常打开非抽奖列表页面时用；刷新、前进后退时浏览器要按原来的滚动位置恢复
		let navigationType = "navigate";
		try { navigationType = performance.getEntriesByType("navigation")[0]?.type || "navigate"; } catch {}
		root.toggleAttribute("data-nsmax-cv", navigationType === "navigate" && !isLotteryView);
		if (navigationType === "navigate" && root.dataset.nsmaxPage === "list" && !isLotteryView) nsmaxHoldOffscreenRows(root);
		nsmaxCalmEntryScroll(root, navigationType);
		// 设计风格：Claude（默认）或 sb.sb。只切换配色、圆角、头像形状与发送按钮颜色这些变量，布局两种风格共用。
		root.dataset.nsmaxPalette = "claude";
		// 版块导航放在顶栏（默认，像 sb.sb）时隐藏站点的左侧版块栏；需要精简顶栏来排版块标签。
		root.dataset.nsmaxNav = options.navPosition === "sidebar" || !options.minimalHeader ? "sidebar" : "header";
		root.toggleAttribute("data-nsmax-minimal-header", options.minimalHeader !== false);
		// v1.6.9 起列表与评论统一用 sb.sb 的分隔行（原「独立卡片 / 站点默认」选项已去掉，已保存的值不再生效）
		root.dataset.nsmaxList = "rows";
		for (const [option, attribute] of [
			["grid", "data-nsmax-grid"],
			["glassHeader", "data-nsmax-glass"],
			["typography", "data-nsmax-type"],
			["motion", "data-nsmax-motion"],
			["scrollbar", "data-nsmax-scrollbar"]
		]) root.toggleAttribute(attribute, options[option] === true);
		// 照 sb.sb 的圆角模式（用户浏览器开的就是圆角：--r-scale 1）；属性仍写上，旧主题规则以它为条件
		root.dataset.nsmaxRadius = "large";
		root.dataset.nsmaxDensity = options.density;
		root.dataset.nsmaxFont = options.font;
		root.dataset.nsmaxSize = options.fontSize;
		// 只保留简洁风格（液态玻璃风格已移除）；属性保留，主题与设置面板的样式仍以它为条件。
		root.dataset.nsmaxStyle = "flat";
		// 脚本在运行（侧边工具栏会出现）：窄窗口时内容区给工具栏让位的规则以它为条件，独立主题 CSS 里没有工具栏，不让位。
		root.setAttribute("data-nsmax-tools", "");
		// 「快捷入口」面板与用户卡片的通知、发帖重复：页面开始解析时就按设置加上属性，面板从第一帧起不显示，不会先出现再消失。
		root.toggleAttribute("data-nsmax-hide-quick", options.hideQuickAccess !== false);
		const custom = /^#[0-9a-f]{6}$/i.test(options.customAccent) ? options.customAccent : NSMAX_ACCENTS.indigo;
		const accent = options.accent === "custom" ? custom : NSMAX_ACCENTS[options.accent];
		if (accent) {
			root.dataset.nsmaxAccent = "color";
			root.style.setProperty("--nsmax-accent-base", accent);
		} else root.dataset.nsmaxAccent = options.accent === "mono" ? "mono" : "site";
		const colorMode = nsmaxColorMode(options);
		root.dataset.nsmaxColorMode = colorMode;
		if (colorMode !== "site") {
			const dark = colorMode === "dark" || colorMode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches;
			const apply = () => {
				if (!document.body) return false;
				document.body.classList.toggle("dark-layout", dark);
				document.body.classList.toggle("light-layout", !dark);
				return true;
			};
			if (!apply()) {
				const observer = new MutationObserver(() => {
					if (apply()) observer.disconnect();
				});
				observer.observe(document.documentElement, { childList: true });
			}
		}
	}
	// 刷新之前点过回复框的「发送」（见 nsmaxSetupComposer），而且地址换成了新的楼号、或者就是刚编辑的那一层
	function nsmaxJustPosted() {
		try {
			const saved = JSON.parse(sessionStorage.getItem("nsmax:posted") || "null");
			sessionStorage.removeItem("nsmax:posted");
			return !!saved && saved.path === location.pathname && Date.now() - saved.at < 12e4 && /^#\d+$/.test(location.hash) && (location.hash !== saved.hash || location.hash === "#" + saved.floor);
		} catch {
			return false;
		}
	}
	// 桌面 Chrome 从 #楼号 进来时跳过的楼层只占估计高度。返回、刷新会排好全部楼层，原来的 scrollY 可能已相差几百像素。
	// 按浏览器历史条目标记，仅离开时量一次正在看的楼层。导航 API 缺失、页面宽度变化或楼层已隐藏时沿用浏览器的恢复结果。
	function nsmaxDesktopReadingPoint(navigationType) {
		if (!window.navigation?.currentEntry?.key || !/^\/post-/.test(location.pathname) || !matchMedia("(pointer: fine)").matches) return;
		const storage = "nsmax:desktop-floors";
		const records = () => JSON.parse(sessionStorage.getItem(storage) || "[]");
		window.addEventListener("pagehide", () => {
			try {
				const key = window.navigation.currentEntry?.key;
				if (!key || !/^#\d+$/.test(location.hash)) return;
				const anchor = nsmaxTouchScrollAnchor();
				const rest = records().filter(item => item.key !== key).slice(-31);
				if (anchor) rest.push({ key, hash: location.hash, width: innerWidth, anchor });
				sessionStorage.setItem(storage, JSON.stringify(rest));
			} catch {}
		});
		if (navigationType === "navigate" || !/^#\d+$/.test(location.hash)) return;
		try {
			const saved = records().find(item => item.key === window.navigation.currentEntry.key);
			if (saved?.width !== innerWidth || saved.hash !== location.hash || !Number.isFinite(saved.anchor?.top)) return;
			return () => {
				if (saved.hash !== location.hash || saved.width !== innerWidth) return;
				const el = document.getElementById(saved.anchor.id);
				if (!el?.matches("#nsk-body-left .content-item") || !el.getClientRects().length) return;
				const delta = el.getBoundingClientRect().top - saved.anchor.top;
				if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: "instant" });
			};
		} catch {}
	}
	// 进页面、跳楼层时一步到位，落地后钉住（2026-11-23）。主题给 html 设了 scroll-behavior: smooth（sb.sb 的手感），浏览器带着 #楼号
	// 打开帖子、点本页的 #楼号 链接时也跟着「平滑」滚：从顶上慢慢滚过几千像素，路上的楼层（第 9 层以后先不排，见第 55 节）和图片一层层
	// 变高，目标早挪走了，动画还停在出发时算好的位置——测试页（30 层、带图）落点差出 1600 多像素，要找的那一层根本不在屏幕里。
	// 返回列表页时浏览器要按原位置恢复，没有滚动锚定时（Safari）也变成从顶上滑下来。现在：
	// - 页面加载完之前（load 之后两帧，或者人先动了）html 上临时写 scroll-behavior:auto；点本页锚点的那一下也一样；
	// - 落到目标以后钉住它一会儿：上面的图片下好、楼层排好变高时，页面跟着滚同样的距离（Chrome 自己已经锚定好了，这里量到差 0 不动；
	//   Safari 没有滚动锚定，靠这里）。人一滚、一点、一按键就撒手，load 之后 4 秒、最多 20 秒也撒手。v1.9.109 起手机上也这样
	function nsmaxCalmEntryScroll(root, navigationType) {
		if (nsmaxEntryScrollBound) return;
		nsmaxEntryScrollBound = true;
		const style = root.style;
		let holds = 0, owned = false;
		const hold = () => {
			if (holds++ || style.getPropertyValue("scroll-behavior")) return;
			style.setProperty("scroll-behavior", "auto");
			owned = true;
		};
		const release = () => {
			if (--holds > 0 || !owned) return;
			owned = false;
			if (style.getPropertyValue("scroll-behavior") === "auto" && !style.getPropertyPriority("scroll-behavior")) style.removeProperty("scroll-behavior");
		};
		const inputs = ["wheel", "pointerdown", "keydown", "touchstart"];
		const loaded = () => document.readyState === "complete";
		// 地址里的 #楼号 对应的元素（#/discussions 这种是站点的页内路由，#nsmax-reply 由回复框那边处理）
		const idOf = (hash) => {
			if (!hash || hash.length < 2 || hash.startsWith("#/") || hash === "#nsmax-reply") return "";
			try { return decodeURIComponent(hash.slice(1)); } catch { return hash.slice(1); }
		};
		// Safari 一步跳到 #楼号 以后会一直记着：人往上滑、页面跟着一变，它又把人拽回去；从别的页返回，位置恢复好了又被拽到 #楼号（2026-12-29，
		// 不装脚本时没有这个问题：那时滑动不会引起重排）。慢慢滑过去的它不记，所以 Safari 带着 #楼号 时不写 auto，由下面的脚本自己一步滚到位
		const safari = /Apple/.test(navigator.vendor), held = !(safari && idOf(location.hash));
		if (held) hold();
		let entered = false;
		const enter = () => {
			if (entered) return;
			entered = true;
			if (held) release();
			for (const type of inputs) window.removeEventListener(type, enter, true);
		};
		for (const type of inputs) window.addEventListener(type, enter, { capture: true, passive: true });
		const restore = !safari && nsmaxDesktopReadingPoint(navigationType);
		const afterLoad = () => requestAnimationFrame(() => requestAnimationFrame(() => {
			if (!entered) {
				if (keeper) keeper.finish?.();
				else if (restore) restore();
			}
			enter();
		}));
		if (loaded()) afterLoad();
		else window.addEventListener("load", afterLoad, { once: true });
		setTimeout(enter, 2e4);
		let keeper = null;
		// landed：浏览器刚跳到这里（点链接那一下，同一个任务里已经跳完），按现在的位置钉；否则等浏览器跳到目标再钉。
		// go：浏览器不一定跳过去，脚本自己滚；下面还没接完、不够长时停不到位，加载完之前每次都重新对齐
		const keep = (hash, landed = false, go = false) => {
			const id = idOf(hash);
			keeper?.stop();
			if (!id || typeof ResizeObserver !== "function") return;
			const started = performance.now(), cap = started + 2e4;
			let target = null, armed = false, last = 0, lastAbs = 0, timer = 0, frame = 0;
			const self = {};
			const stop = () => {
				if (keeper !== self) return;
				keeper = null;
				observer.disconnect();
				clearTimeout(timer);
				cancelAnimationFrame(frame);
				window.removeEventListener("scroll", moved);
				for (const type of inputs) window.removeEventListener(type, stop, true);
			};
			// load 之前钉到最多 20 秒；load 之后再钉 4 秒（图片大多下完了）
			const later = () => {
				clearTimeout(timer);
				timer = setTimeout(stop, Math.max(0, loaded() ? Math.min(4e3, cap - performance.now()) : cap - performance.now()));
			};
			// 浏览器滚到了目标（或者目标太靠下、页面已经到底 / 太靠上、页面还在顶上）才开始钉；浏览器没滚过去（链接被站点拦下）就不管
			const arm = (rect, force) => {
				const margin = (parseFloat(getComputedStyle(target).scrollMarginTop) || 0) + (parseFloat(getComputedStyle(root).scrollPaddingTop) || 0);
				const diff = rect.top - margin;
				if (force || Math.abs(diff) < 2 || diff > 0 && scrollY + innerHeight >= root.scrollHeight - 1 || diff < 0 && scrollY <= 0) {
					armed = true;
					last = rect.top;
					lastAbs = rect.top + scrollY;
				}
			};
			const measure = () => {
				if (keeper !== self) return null;
				if (location.hash !== hash) return stop(), null;
				target ||= document.getElementById(id);
				if (!target) return null;
				if (!target.isConnected) return stop(), null;
				const rect = target.getBoundingClientRect();
				// 藏着的（收起的楼中楼）：等它露出来
				return rect.width || rect.height ? rect : null;
			};
			// 目标在页面里的位置变了（上面的图片、楼层变高）：在屏幕上离上次差多少就滚多少；只是页面滚了（浏览器跳到锚点、
			// 自己的锚定、拖滚动条这种没有输入事件的）：跟着记新位置，不把人拽回去
			const check = () => {
				const rect = measure();
				if (!rect) return;
				if (go && !(armed && loaded())) {
					target.scrollIntoView({ block: "start", behavior: "instant" });
					return arm(target.getBoundingClientRect(), true);
				}
				if (!armed) return arm(rect);
				const abs = rect.top + scrollY;
				if (Math.abs(abs - lastAbs) < 1) {
					last = rect.top;
					return;
				}
				lastAbs = abs;
				const diff = Math.round(rect.top - last);
				if (Math.abs(diff) >= 1) window.scrollBy({ top: diff, behavior: "instant" });
			};
			// 尺寸变了（排版刚算完、还没画出来）时 ResizeObserver 里量，同一帧里改好，看不到跳；滚动过后在下一帧开头量
			const moved = () => {
				if (frame) return;
				frame = requestAnimationFrame(() => {
					frame = 0;
					check();
				});
			};
			const observer = new ResizeObserver(check);
			self.stop = stop;
			// WebKit 预排完楼层时有时先按之前的高度补了滚动距离，留出额外 16px。
			// 只在脚本主动定位、用户还没动时，等首次排版完成再对齐一次。
			if (safari && go) self.finish = () => { armed = false; check(); };
			keeper = self;
			observer.observe(root);
			if (document.body) observer.observe(document.body);
			window.addEventListener("scroll", moved, { passive: true });
			for (const type of inputs) window.addEventListener(type, stop, { capture: true, passive: true });
			later();
			if (!loaded()) window.addEventListener("load", () => { later(); check(); }, { once: true });
			const rect = landed ? measure() : null;
			if (rect) arm(rect, true);
			else requestAnimationFrame(() => requestAnimationFrame(moved));
		};
		// 带着 #楼号 打开（刷新、前进后退时浏览器按原来的位置恢复，不钉）。Safari 到整页解析完才跳过去，先画出来的是帖子开头：脚本自己先滚
		if (navigationType === "navigate" && idOf(location.hash)) keep(location.hash, false, safari);
		// 发出回复、保存编辑以后（2026-12-28）：站点把地址改成那一层的 #楼号 再刷新这一页。Chrome 刷新时恢复写字时的位置，
		// 刚发的、刚改的那一层常在屏幕外面（复刻真站：新回复差 700 多像素）。这一次停在那一层，不恢复；加载完或者离开时改回去，
		// 以后返回这一页照样恢复。Safari 不管谁刷新都停在 #楼号；它没加载完就离开时不发 pagehide，早改了就改不回去，到加载完那一刻才恢复，那时再改
		else if (navigationType === "reload" && (nsmaxJustPosted() || safari && idOf(location.hash))) {
			if (!loaded()) {
				const before = history.scrollRestoration;
				const set = (value) => { history.scrollRestoration = value; }, back = () => set(before);
				if (!safari) set("manual");
				window.addEventListener("load", () => {
					set("manual");
					setTimeout(back, 100);
				}, { once: true });
				window.addEventListener("pagehide", back, { once: true });
			}
			keep(location.hash, false, true);
		}
		// Safari 返回：整页解析完，它又从恢复好的位置往 #楼号 滑过去。什么时候恢复、什么时候起步都不一定，滑起来再停会差几像素，也有停不住的时候。
		// 解析完那一刻把那一层的 id 拿开（挂在 window 上，别的监听先跑完），它找不到就不滑，马上放回去。
		// 这样它也不认 :target 了，左边那道线改用 data-nsmax-target 画。
		// Chrome 不用管，也不能照搬：完整版恢复了位置就不再去 #楼号；它靠元素的 id 找回离开时看的那一段，id 正好拿开时按旧高度滚，会停偏（2026-12-29）
		else if (navigationType === "back_forward" && !held) window.addEventListener("DOMContentLoaded", () => {
			const id = idOf(location.hash), target = document.getElementById(id), back = () => { target.id ||= id; };
			if (!target) return;
			target.removeAttribute("id");
			target.setAttribute("data-nsmax-target", "");
			window.addEventListener("hashchange", () => target.removeAttribute("data-nsmax-target"), { once: true });
			setTimeout(back, 0);
			requestAnimationFrame(back);
			window.addEventListener("load", back, { once: true, capture: true });
		}, { once: true });
		// 点本页的锚点（楼号、引用里的 #12、「我的回复」）：这一下一步到位，落地后同样钉住
		document.addEventListener("click", (event) => {
			if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
			const link = event.target instanceof Element ? event.target.closest("a[href*='#']") : null;
			if (!link || link.target && link.target !== "_self") return;
			let url;
			try { url = new URL(link.href, location.href); } catch { return; }
			if (url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search) return;
			const id = idOf(url.hash);
			if (!id || !document.getElementById(id)) return;
			hold();
			requestAnimationFrame(() => requestAnimationFrame(release));
			// 浏览器跳过去以后（同一个任务里地址已经换了）再开始钉；链接被站点拦下、地址没换的不管
			setTimeout(() => { if (location.hash === url.hash) keep(url.hash, true); }, 0);
		}, true);
	}
