	// 评论编辑器工具栏：按按钮的标题或图标类名换成统一的线条图标（与消息中心编辑器同一套）。顺序有意义：先判断更具体的。
	var NSMAX_EDITOR_ICONS = [
		[/text-bold|\bbold\b|加粗|粗体/i, "bold"],
		[/text-italic|\bitalic\b|斜体/i, "italic"],
		[/strikethrough|\bstrike\b|删除线/i, "strike"],
		[/list-two|unordered|bullet|无序列表/i, "unordered"],
		[/ordered-list|\bordered\b|有序列表|编号/i, "ordered"],
		[/\bquote\b|引用/i, "quote"],
		[/link-one|\blink\b|链接/i, "link"],
		[/i-icon-pic\b|\bimage\b|图片/i, "image"],
		[/\bcode\b|代码/i, "code"],
		[/\btable\b|表格/i, "table"],
		[/divider|\bminus\b|\bhr\b|分割线|分隔线|水平线/i, "rule"],
		[/\bundo\b|撤销|撤回/i, "undo"],
		[/\bredo\b|重做|恢复/i, "redo"],
		[/clear|eraser|清空|清除/i, "clear"],
		[/(?:^|\s)i-icon-h(?:\s|$)|i-icon-h\d|heading|标题/i, "heading"]
	];
	var NSMAX_NQ_SHORTCUT = "NQ|https://nodequality.com|nq|NodeQuality 测机";
	var NSMAX_HIDDEN_DEFAULT = "生活\nDev\n贴图\n沙盒\nDeepFlood";
	var NSMAX_CATEGORY_NAMES = [
		"日常",
		"技术",
		"情报",
		"测评",
		"交易",
		"拼车",
		"推广",
		"生活",
		"dev",
		"贴图",
		"曝光",
		"内版",
		"沙盒"
	];
	function parseShortcuts(text) {
		const result = [];
		for (const line of String(text || "").split("\n")) {
			const [name, href, icon, note] = line.split("|").map((part) => part.trim());
			if (!name || !href || name.length > 24) continue;
			try {
				const url = new URL(href);
				if (url.protocol !== "https:" && url.protocol !== "http:") continue;
				result.push({
					name,
					href: url.href,
					icon: Object.hasOwn(NSMAX_SHORTCUT_ICONS, icon) || Object.hasOwn(NSMAX_BRAND_ICONS, icon) ? icon : "link",
					note: note ? note.slice(0, 60) : name
				});
			} catch {}
			if (result.length >= 8) break;
		}
		return result;
	}
	var navLabel = (element) => (element.textContent || "").replace(/\s+/g, " ").trim().toLocaleLowerCase();
	var navHeaderSelector = "[data-nsmax-header], #nsk-head, header";
	var navSkipSelector = ".post-list-item, ul.post-list, ul.comments, .nsk-post, .post-content, .md-editor, .user-card, .user-stat, #nspp-tools, #nspp-settings, .nsmax-hot-panel, .nsmax-shortcuts, .nspp-messages, .nspp-monitor, .nspp-user-hover, .nspp-post-preview, .hover-user-card";
	// 在页面文字里找版块名称（不依赖标签、类名或链接格式），再找出把它们组织在一起的最小容器作为一组导航。
	function scanCategoryTexts(names, roots = [document.body]) {
		const matches = [];
		for (const scope of roots) {
			const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
			while (walker.nextNode()) {
				const text = walker.currentNode.data.trim();
				if (!text || text.length > 16 || !names.has(text.toLocaleLowerCase())) continue;
				const element = walker.currentNode.parentElement;
				if (!element || element.closest(navSkipSelector)) continue;
				matches.push({
					element,
					label: text.toLocaleLowerCase()
				});
			}
		}
		const counts = new Map();
		for (const match of matches) for (let node = match.element; node && node !== document.body; node = node.parentElement) {
			if (!counts.has(node)) counts.set(node, new Set());
			counts.get(node).add(match.label);
		}
		const candidates = Array.from(counts).filter(([, labels]) => labels.size >= 4).map(([element]) => element);
		const containers = candidates.filter((element) => !candidates.some((other) => other !== element && element.contains(other)));
		const groups = containers.map((container) => {
			const items = [];
			const seen = new Set();
			for (const match of matches) {
				if (!container.contains(match.element)) continue;
				let item = match.element;
				while (item.parentElement && item.parentElement !== container) item = item.parentElement;
				if (seen.has(item)) continue;
				seen.add(item);
				items.push({
					item,
					link: item.matches("a") ? item : item.querySelector("a") || item,
					label: match.label
				});
			}
			return {
				container,
				items,
				score: new Set(items.map(({ label }) => label)).size,
				header: !!container.closest(navHeaderSelector)
			};
		});
		return {
			matches,
			groups
		};
	}
	// 诊断信息（脚本管理器菜单「NodeSeek Max：复制导航诊断信息」）：版本、窗口、功能开关、左侧栏 / 顶栏 / 排序 / 分页的识别结果
	// 与结构片段（去掉图标路径），以及运行中记录的错误。不依赖任何模块，模块关掉或启动失败时也能用。
	async function copyDiagnostics(notify) {
		const root = document.documentElement;
		const snippet = (element, size) => element ? element.outerHTML.replace(/\s+/g, " ").replace(/<path [^>]*>/g, "<path/>").slice(0, size) : null;
		const box = (element) => {
			if (!element) return null;
			const rect = element.getBoundingClientRect();
			return `${Math.round(rect.left)},${Math.round(rect.top)} ${Math.round(rect.width)}x${Math.round(rect.height)} ${getComputedStyle(element).display}`;
		};
		const nav = sidebarNavSettings();
		const { matches, groups } = scanCategoryTexts(new Set([...NSMAX_CATEGORY_NAMES, ...nav?.hidden || []]));
		const header = document.querySelector("[data-nsmax-header]") || pickSiteHeader();
		const sortText = (() => {
			const scope = document.getElementById("nsk-body-left") || document.getElementById("nsk-left") || document.body;
			const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
			while (walker.nextNode()) if (walker.currentNode.data.trim() === "新评论") return walker.currentNode.parentElement;
			return null;
		})();
		let theme = {};
		try {
			theme = themeOptions();
		} catch {}
		const report = {
			version: NSMAX_VERSION,
			url: location.href,
			viewport: `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}`,
			userAgent: navigator.userAgent,
			features: {
				theme: theme.enabled,
				palette: theme.palette,
				colorMode: theme.colorMode,
				minimalHeader: theme.minimalHeader,
				sidebarNav: !!nav,
				dedupe: nav?.dedupe
			},
			attributes: Object.fromEntries(Array.from(root.attributes).filter(({ name }) => name.startsWith("data-nsmax")).map(({ name, value }) => [name, value])),
			leftPanel: box(document.getElementById("nsk-left-panel-container")),
			navContainer: nsmaxSideNavContainer ? `${describeElement(nsmaxSideNavContainer)} ${box(nsmaxSideNavContainer)}` : null,
			header: header ? describeElement(header) : null,
			headerMarks: {
				hide: document.querySelectorAll("[data-nsmax-header-hide]").length,
				cats: document.querySelectorAll("[data-nsmax-header-cat]").length,
				toggle: !!document.querySelector("[data-nsmax-header-toggle]"),
				search: document.querySelectorAll("[data-nsmax-header-search]").length,
				hiddenItems: document.querySelectorAll("[data-nsmax-hidden]").length
			},
			headerHtml: snippet(header, 4000),
			sorter: document.querySelector("[data-nsmax-sorter]") ? describeElement(document.querySelector("[data-nsmax-sorter]")) : null,
			sorterHtml: snippet(document.querySelector("[data-nsmax-sorter]") || sortText?.parentElement?.parentElement, 1500),
			pagerHtml: snippet(document.querySelector(".nsk-pager"), 2500),
			groups: groups.map((group) => ({
				container: describeElement(group.container),
				header: group.header,
				box: box(group.container),
				labels: group.items.map(({ label }) => label),
				sample: group.items[0]?.item.outerHTML.replace(/\s+/g, " ").slice(0, 400)
			})),
			matches: matches.slice(0, 30).map(({ element, label }) => `${label} @ ${describeElement(element)}`),
			errors: nsmaxErrors
		};
		try {
			await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
			notify("诊断信息已复制，粘贴发给开发者即可", "success");
		} catch {
			console.info("[NodeSeek Max] 诊断信息", report);
			notify("复制失败，诊断信息已输出到浏览器控制台", "error");
		}
	}
	function describeElement(element) {
		const parts = [];
		for (let node = element, depth = 0; node && node !== document.documentElement && depth < 5; node = node.parentElement, depth++) {
			const classes = Array.from(node.classList).slice(0, 3).map((name) => `.${name}`).join("");
			parts.unshift(`${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ""}${classes}`);
		}
		return parts.join(" > ");
	}
	function shortcutIcon(name) {
		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.setAttribute("viewBox", "0 0 24 24");
		svg.setAttribute("width", "1em");
		svg.setAttribute("height", "1em");
		if (Object.hasOwn(NSMAX_BRAND_ICONS, name)) {
			svg.setAttribute("aria-hidden", "true");
			svg.setAttribute("data-nsmax-brand", name);
			for (const [color, d] of NSMAX_BRAND_ICONS[name]) {
				const path = document.createElementNS(svg.namespaceURI, "path");
				path.setAttribute("fill", color);
				path.setAttribute("d", d);
				svg.append(path);
			}
			return svg;
		}
		svg.setAttribute("fill", "none");
		svg.setAttribute("stroke", "currentColor");
		svg.setAttribute("stroke-width", "1.5");
		svg.setAttribute("stroke-linecap", "round");
		svg.setAttribute("stroke-linejoin", "round");
		svg.setAttribute("aria-hidden", "true");
		const path = document.createElementNS(svg.namespaceURI, "path");
		path.setAttribute("d", NSMAX_SHORTCUT_ICONS[name]);
		svg.append(path);
		return svg;
	}
	function buildShortcuts(shortcuts, sample) {
		const group = document.createElement("div");
		group.className = "nsmax-shortcuts";
		group.setAttribute("data-nsmax-shortcut", "");
		group.setAttribute("role", "group");
		group.setAttribute("aria-label", "快捷入口");
		for (const shortcut of shortcuts) {
			const link = document.createElement("a");
			link.className = "nsmax-shortcut";
			link.href = shortcut.href;
			link.target = "_blank";
			link.rel = "noopener noreferrer";
			link.title = `${shortcut.note}（新标签页打开）`;
			const label = document.createElement("span");
			label.textContent = shortcut.name;
			link.append(shortcutIcon(shortcut.icon), label);
			group.append(link);
		}
		// 字号、内边距、图标尺寸与颜色跟随原生版块条目，看起来就是导航里的一项。
		if (sample) {
			const style = getComputedStyle(sample);
			const icon = sample.querySelector("svg")?.getBoundingClientRect();
			group.style.setProperty("--nsmax-nav-font", style.fontSize);
			group.style.setProperty("--nsmax-nav-line", style.lineHeight);
			group.style.setProperty("--nsmax-nav-color", style.color);
			group.style.setProperty("--nsmax-nav-pad", `${style.paddingTop} ${style.paddingRight} ${style.paddingBottom} ${style.paddingLeft}`);
			if (style.display.includes("flex") && style.columnGap !== "normal") group.style.setProperty("--nsmax-nav-gap", style.columnGap);
			if (icon?.width) group.style.setProperty("--nsmax-nav-icon", `${Math.round(icon.width)}px`);
		}
		return group;
	}
	// 侧栏导航的样式：页面解析阶段（早期整理）和侧栏导航模块都会调用，_css 自动去重。
	function injectSidebarNavStyles() {
		_css(`[data-nsmax-hidden],[data-nsmax-dup=sidebar],html[data-nsmax-sidenav] [data-nsmax-dup=header]{display:none!important}
.nsmax-shortcuts{display:grid;gap:2px;margin-top:4px}
.nsmax-shortcuts::before{content:"";display:block;height:1px;margin:0 12px 4px;background:var(--nsmax-divider,var(--border-color,rgb(0 0 0/.08)))}
.nsmax-shortcut{display:flex;align-items:center;gap:var(--nsmax-nav-gap,6px);min-width:0;padding:var(--nsmax-nav-pad,6px 12px);border-radius:var(--nsmax-control-radius,8px);font-size:var(--nsmax-nav-font,14px);line-height:var(--nsmax-nav-line,1.5);color:var(--nsmax-nav-color,var(--nsmax-muted,var(--text-color-secondary,#888)))!important;text-decoration:none!important;white-space:nowrap;transition:background-color .2s ease,color .2s ease}
.nsmax-shortcut:hover{background:transparent;color:var(--nsmax-text,var(--text-color,#333))!important}
.nsmax-shortcut svg{flex:none;width:var(--nsmax-nav-icon,16px);height:var(--nsmax-nav-icon,16px)}
.nsmax-shortcut span{min-width:0;overflow:hidden;text-overflow:ellipsis}`);
	}
	// 左侧版块栏是否可见（html[data-nsmax-sidenav]）：精简顶栏据此决定隐藏顶栏里重复的版块（可见时），还是把它们留作标签
	// （窗口较窄、站点收起左侧栏时）。不依赖「侧栏版块导航」功能是否开启：先看站点的 #nsk-left-panel-container，
	// 侧栏导航模块识别到的版块容器也算。页面解析阶段、主题模块和侧栏导航模块都调用这里，结果一致。
	var nsmaxSideNavContainer = null;
	function nsmaxSyncSidenav() {
		const root = document.documentElement;
		if (root.dataset.nsmaxNav === "header") {
			root.removeAttribute("data-nsmax-sidenav");
			return;
		}
		const panel = document.getElementById("nsk-left-panel-container");
		if (panel) root.setAttribute("data-nsmax-sidenav-page", "");
		const shown = (element) => {
			if (!element?.isConnected) return false;
			const box = element.getBoundingClientRect();
			return box.width > 0 && box.height > 0 && box.right > 0 && box.left < window.innerWidth && getComputedStyle(element).visibility !== "hidden";
		};
		root.toggleAttribute("data-nsmax-sidenav", shown(panel) || shown(nsmaxSideNavContainer));
	}
	// 侧栏版块导航的识别与标记（要隐藏的版块、顶栏与侧栏重复的版块）：只加属性、不改结构，
	// 页面解析阶段左侧栏一解析完就先标记一次（不等整页加载），侧栏导航模块启动后沿用同一套逻辑。返回识别到的侧栏导航分组。
	function markSidebarNav({ names, hidden, dedupe }, mark) {
		const knownRoots = [document.getElementById("nsk-left-panel-container"), document.querySelector("[data-nsmax-header]") || document.getElementById("nsk-head")].filter(Boolean);
		const { groups } = scanCategoryTexts(names, knownRoots.length ? knownRoots : void 0);
		// 侧栏导航只从顶栏以外的分组里选：没有左侧版块栏的页面（如通知页）不能把顶栏当成侧栏，
		// 否则快捷入口会插进顶栏，侧栏可见性判断也会跟着顶栏变化来回切换（顶栏跳动）。
		const siteHeader = document.querySelector("[data-nsmax-header]") || pickSiteHeader();
		const isHeader = (group) => group.header || !!siteHeader?.contains(group.container);
		const best = groups.filter((group) => !isHeader(group) && group.score >= 5).reduce((a, b) => !a || b.score > a.score ? b : a, null);
		// 顶栏组：位于顶栏元素内；找不到顶栏元素时，取页面最上方的那组（只在识别时读一次布局）。
		const headers = groups.filter((group) => group !== best && (isHeader(group) || group.container.getBoundingClientRect().top + window.scrollY < 120));
		for (const group of best ? [best, ...headers] : headers) for (const { item, label } of group.items) if (hidden.has(label)) mark(item, "data-nsmax-hidden");
		// DeepFlood 入口：也按链接地址识别（文字可能是图标或别的写法），帖子正文里的链接不受影响。
		if (hidden.has("deepflood")) for (const link of document.querySelectorAll("a[href*='deepflood.com']")) {
			if (link.hostname === location.hostname || !/(^|\.)deepflood\.com$/.test(link.hostname) || link.closest(navSkipSelector)) continue;
			const parent = link.parentElement;
			mark(parent && parent !== document.body && parent.childElementCount === 1 && parent.textContent.trim() === link.textContent.trim() ? parent : link, "data-nsmax-hidden");
		}
		if (!best) return null;
		const navLabels = new Set(best.items.map(({ label }) => label));
		if (dedupe !== "off") {
			const headerLabels = new Set(headers.flatMap((group) => group.items.map(({ label }) => label)));
			if (dedupe === "header") {
				for (const group of headers) for (const { item, label } of group.items) if (navLabels.has(label)) mark(item, "data-nsmax-dup", "header");
			} else for (const { item, label } of best.items) if (headerLabels.has(label)) mark(item, "data-nsmax-dup", "sidebar");
		}
		return { best, headers };
	}
	var sidebarNav = {
		id: "sidebar-nav",
		alwaysEnabled: true,
		title: "侧栏版块导航",
		description: "整理版块导航，去掉顶栏与侧栏重复项；版块统一放进 sb.sb 风格的顶栏。",
		group: "导航",
		defaults: {
			enabled: true,
			dedupe: "header",
			hidden: NSMAX_HIDDEN_DEFAULT,
			shortcuts: ""
		},
		fields: {
			dedupe: {
				label: "顶栏与侧栏重复的版块分类",
				type: "select",
				options: [
					{
						value: "header",
						label: "侧栏可见时隐藏顶栏重复项（窄屏自动恢复）"
					},
					{
						value: "sidebar",
						label: "隐藏侧栏重复项，保留顶栏"
					},
					{
						value: "off",
						label: "不处理"
					}
				]
			},
			hidden: {
				label: "隐藏的版块与入口（每行一个名称，顶栏和侧栏都生效；DeepFlood 为站点切换入口，留空则全部显示）",
				type: "textarea"
			},
			shortcuts: {
				label: "快捷入口（已按 sb.sb 风格移除）",
				hidden: true,
				type: "textarea"
			}
		},
		mount(ctx) {
			// 顶栏按 sb.sb 保持纯版块导航，旧版本保存的 NQ / 快捷入口不再注入页面。
			if (ctx.get("shortcuts")) ctx.set("shortcuts", "");
			// 之前保存的默认隐藏名单补上 DeepFlood 入口。
			if (ctx.get("hidden") === "生活\nDev\n贴图\n沙盒") ctx.set("hidden", NSMAX_HIDDEN_DEFAULT);
			const hidden = new Set(filterLines(ctx.get("hidden")).map((name) => name.toLocaleLowerCase()));
			const shortcuts = [];
			const dedupe = ctx.get("dedupe");
			if (!hidden.size && !shortcuts.length && dedupe === "off") return;
			const names = new Set([...NSMAX_CATEGORY_NAMES, ...hidden]);
			const root = document.documentElement;
			injectSidebarNavStyles();
			const marked = new Set();
			// 值一样就不写（写一样的值也算一次改动，浏览器要重算样式；每轮整理都会走到这里）
			const mark = (element, attribute, value = "") => {
				if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
				marked.add(element);
			};
			let nav;
			let shortcutGroup;
			let lastScan = 0;
			// 侧栏是否真的可见：display:none、尺寸为 0 或移出视口（手机抽屉）都算不可见，顶栏重复项随之恢复。
			const syncVisibility = () => {
				nsmaxSideNavContainer = nav?.container || null;
				nsmaxSyncSidenav();
			};
			let frame = 0;
			const scheduleVisibility = () => {
				if (frame) return;
				frame = requestAnimationFrame(() => {
					frame = 0;
					syncVisibility();
				});
			};
			const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(scheduleVisibility) : void 0;
			window.addEventListener("resize", scheduleVisibility, {
				passive: true,
				signal: ctx.signal
			});
			let scans = 0;
			const scan = () => {
				scans++;
				const found = markSidebarNav({ names, hidden, dedupe }, mark);
				if (!found) return false;
				const { best } = found;
				if (nav?.container !== best.container) {
					if (nav) resizeObserver?.unobserve(nav.container);
					resizeObserver?.observe(best.container);
				}
				nav = best;
				root.setAttribute("data-nsmax-sidenav-page", "");
				if (shortcuts.length) {
					shortcutGroup?.remove();
					const sample = nav.items.find(({ item }) => !item.hasAttribute("data-nsmax-hidden"))?.link;
					shortcutGroup = buildShortcuts(shortcuts, sample);
					// 撤掉页面解析阶段预留的空位后再插入，并量出导航卡片因此变高了多少，下次按这个高度预留。
					const host = /^(UL|OL)$/.test(nav.container.tagName) ? nav.container.parentElement : nav.container;
					releaseReserve("nav");
					// 量「插入前后高度差」要读两次布局（各触发一次整页样式重算）：只在还没有记录时量，之后五次里抽一次复核。
					const measureGrow = !ctx.get("reserve-shift") || Math.random() < .2;
					const before = measureGrow ? host?.getBoundingClientRect().height : void 0;
					if (/^(UL|OL)$/.test(nav.container.tagName)) nav.container.after(shortcutGroup);
					else nav.container.append(shortcutGroup);
					if (host && before !== void 0) {
						const grow = Math.round(host.getBoundingClientRect().height - before);
						if (grow > 0 && Math.abs((ctx.get("reserve-shift") || 0) - grow) > 1) ctx.set("reserve-shift", grow);
					}
				}
				scheduleVisibility();
				return true;
			};
			let retry = 0;
			const check = () => {
				// 已识别且仍在页面上：什么都不做（不扫描、不读布局）。
				if (nav && nav.container.isConnected && nav.items.every(({ item }) => item.isConnected) && (!shortcuts.length || shortcutGroup?.isConnected)) return;
				// 页面频繁变化时最多每 500ms 重新识别一次；被节流时安排一次补扫，避免漏掉之后才渲染出来的导航。
				// 页面上一直没有导航（例如手机布局）时最多尝试 40 次，不再持续扫描。
				if (!nav && scans >= 40) return;
				const wait = lastScan + 500 - Date.now();
				if (wait > 0) {
					if (!retry) retry = setTimeout(() => {
						retry = 0;
						check();
					}, wait);
					return;
				}
				lastScan = Date.now();
				scan();
			};
			const stop = ctx.watch(check);
			return () => {
				stop();
				clearTimeout(retry);
				cancelAnimationFrame(frame);
				resizeObserver?.disconnect();
				nsmaxSideNavContainer = null;
				root.removeAttribute("data-nsmax-sidenav");
				root.removeAttribute("data-nsmax-sidenav-page");
				nsmaxSyncSidenav();
				shortcutGroup?.remove();
				for (const element of marked) for (const attribute of ["data-nsmax-hidden", "data-nsmax-dup"]) element.removeAttribute(attribute);
			};
		}
	};
