	var nsmax_tools_css = /* 构建生成：theme/tools.css */ "";
	_css(nsmax_tools_css, true);
	/* ---------------------------------------------------------------------
	 * 侧栏版块导航（NodeSeek Max 新增）：隐藏不常用版块、去掉顶栏与侧栏重复的版块分类、
	 * 加入站外快捷入口。按版块名称文字识别导航（不依赖链接格式或类名），
	 * 识别完成后只做轻量的连通性检查，不在每次页面变化时重复扫描或读取布局。
	 * ------------------------------------------------------------------- */
	var NSMAX_SHORTCUT_ICONS = {
		image: NSMAX_LINE_ICONS.image,
		gauge: NSMAX_LINE_ICONS.gauge,
		link: NSMAX_LINE_ICONS.link,
		chart: NSMAX_LINE_ICONS.chart,
		tool: NSMAX_LINE_ICONS.tool
	};
	// 彩色站点标志（填充，不跟随文字颜色）。nq：NodeQuality 的 N，两侧绿色竖笔，中间红、橙、黄绿、蓝四级阶梯斜笔。
	var NSMAX_BRAND_ICONS = { nq: [
		["#37975b", "M5.3 2h2.3v20H5.3z"],
		["#30b966", "M16.4 2h2.3v20h-2.3z"],
		["#bd1310", "M7.6 2h2.3v5H7.6z"],
		["#ee8a46", "M9.75 7h2.3v5h-2.3z"],
		["#a0d567", "M11.95 12h2.3v5h-2.3z"],
		["#2fbcf1", "M14.1 17h2.3v5h-2.3z"]
	] };
	// 页面最上方的站点顶栏（向上合并与它等高的包裹元素）；找不到返回 undefined。
	// 精简顶栏的样式：页面解析阶段（早期整理）和主题模块都会调用，_css 自动去重。
	var nsmax_header_css = /* 构建生成：theme/header.css */ "";
	function injectMinimalHeaderStyles() {
		_css(nsmax_header_css, true);
	}
	// 精简顶栏规划器：模块级单例。页面解析阶段顶栏一解析完就先规划一次，主题模块启动后沿用同一份标记继续跟踪顶栏变化。
	var nsmaxHeaderPlanner = null;
	function nsmaxSyncHeaderFlags(header) {
		const scope = header || document.querySelector("[data-nsmax-header]") || pickSiteHeader();
		if (!scope) return;
		const rows = scope.matches("[data-nsmax-header-row]") ? [scope] : scope.querySelectorAll("[data-nsmax-header-row]");
		for (const row of rows) {
			const hasSlot = !!row.querySelector(":scope > [data-nsmax-header-search-slot]");
			if (row.hasAttribute("data-nsmax-has-search-slot") !== hasSlot) row.toggleAttribute("data-nsmax-has-search-slot", hasSlot);
		}
		for (const el of scope.querySelectorAll("[data-nsmax-own-first]")) {
			const next = el.nextElementSibling;
			const auto = !!(next?.hasAttribute("data-nsmax-header-end") || (next?.classList.contains("nsmax-header-action") && next.nextElementSibling?.hasAttribute("data-nsmax-header-end")));
			if (el.hasAttribute("data-nsmax-own-first-auto") !== auto) el.toggleAttribute("data-nsmax-own-first-auto", auto);
		}
		for (const slot of scope.querySelectorAll("[data-nsmax-header-search-slot]")) {
			const hasShortcut = !!slot.querySelector(":scope > [data-nsmax-own-header='shortcut']");
			if (slot.hasAttribute("data-nsmax-has-shortcut") !== hasShortcut) slot.toggleAttribute("data-nsmax-has-shortcut", hasShortcut);
		}
		for (const lead of scope.querySelectorAll("[data-nsmax-own-lead]")) {
			let beforeSearch = false;
			for (let node = lead.nextElementSibling; node; node = node.nextElementSibling) {
				if (node.hasAttribute("data-nsmax-header-search-slot")) {
					beforeSearch = true;
					break;
				}
			}
			if (lead.hasAttribute("data-nsmax-before-search") !== beforeSearch) lead.toggleAttribute("data-nsmax-before-search", beforeSearch);
		}
	}
	function createHeaderPlanner() {
		const headerAttributes = ["data-nsmax-header-hide", "data-nsmax-header-row", "data-nsmax-header-end", "data-nsmax-header-toggle", "data-nsmax-header-search", "data-nsmax-header-cat", "data-nsmax-header-cat-on", "data-nsmax-header-search-slot", "data-nsmax-has-search-slot"];
		const marked = new Set();
		// 顶栏结构变化（元素数量改变）时重新规划：只在启动后 3 秒内（站点还在渲染顶栏），之后只有顶栏或保留的元素被替换时才重来，
		// 避免搜索建议等临时元素引起反复重排（顶栏「跳动」、搜索框长短不一）。结构不变时不读布局、不遍历。
		let tries = 0;
		let header = null;
		let signature = -1;
		let planned = null;
		let settledAt = performance.now() + 3e3;
		const apply = () => {
			if (planned && planned.every((element) => element.isConnected) && performance.now() > settledAt) return;
			if (!header?.isConnected) {
				if (tries >= 30) return;
				header = document.querySelector("[data-nsmax-header]") || pickSiteHeader() || null;
				signature = -1;
				if (!header) {
					tries++;
					return;
				}
			}
			const count = header.getElementsByTagName("*").length;
			if (count === signature || tries >= 30) return;
			tries++;
			signature = count;
			const plan = planMinimalHeader(header);
			if (!plan) return;
			// 先算出这次要打的标记，再按差异改（2026-10-23）：以前先把旧标记、间距全部清掉再重新打上，规划结果一样也让顶栏每个版块
			// 连同里面的元素重算一次样式——主题模块启动时顶栏多了几个按钮，就会这样整排重来一遍
			const next = new Map();
			const want = (element, attribute) => {
				if (!next.has(element)) next.set(element, new Set());
				next.get(element).add(attribute);
			};
			for (const element of plan.hide) want(element, "data-nsmax-header-hide");
			const cats = plan.cats;
			for (const element of cats) {
				want(element, "data-nsmax-header-cat");
				for (const link of element.matches("a[href]") ? [element] : element.querySelectorAll("a[href]")) {
					const path = new URL(link.href, location.href).pathname.replace(/\/$/, "");
					if (nsmaxIsCurrentCategory(path)) want(link, "data-nsmax-header-cat-on");
					// 手机版块那一排的「全部」（链到首页）：首页上首帧就标成当前（以前要等手机模块启动后才加 aria-current，晚 1 秒多才变成黑色胶囊）
					else if (path === "" && location.pathname === "/" && link.closest("ul.mobile-nav")) want(link, "data-nsmax-header-cat-on");
				}
			}
			for (const element of plan.searches) want(element, "data-nsmax-header-search");
			planned = plan.keep;
			if (plan.toggle) {
				want(plan.toggle, "data-nsmax-header-toggle");
				// 标志与切换按钮在同一行容器里时：标志靠左、切换按钮靠右；容器就是整个顶栏时不改它的布局。
				let row = plan.toggle.parentElement;
				while (row && row !== header && !plan.keep.every((kept) => row.contains(kept))) row = row.parentElement;
				if (row && row !== header) {
					want(row, "data-nsmax-header-row");
					let end = plan.toggle;
					while (end.parentElement && end.parentElement !== row) end = end.parentElement;
					want(end, "data-nsmax-header-end");
					// 站点把搜索框单独放在顶栏中间（和右侧按钮不在同一组）时：把搜索框那一组也推到右边，紧挨着按钮。
					const search = plan.searches[0];
					let slot = search;
					while (slot?.parentElement && slot.parentElement !== row) slot = slot.parentElement;
					if (slot && slot.parentElement === row && slot !== end && !slot.contains(plan.toggle)) {
						want(slot, "data-nsmax-header-search-slot");
						want(row, "data-nsmax-has-search-slot");
					}
				}
			}
			for (const element of marked) {
				const keep = next.get(element);
				for (const attribute of headerAttributes) if (!keep?.has(attribute) && element.hasAttribute(attribute)) element.removeAttribute(attribute);
				if (!keep?.has("data-nsmax-header-cat")) element.style.removeProperty("--nsmax-cat-gap");
			}
			marked.clear();
			for (const [element, attributes] of next) {
				for (const attribute of attributes) if (!element.hasAttribute(attribute)) element.setAttribute(attribute, "");
				marked.add(element);
			}
			nsmaxSyncHeaderFlags(header);
			// 站点给这一排设的间距（flex gap）：相邻两个标签用负外边距抵掉，标签之间只留 2px，悬停底色连成一排。
			// 间距等这一帧画完再读（requestAnimationFrame 里读会在浏览器自己算样式之前逼它先整页算一遍：首帧前那一轮实测 4 倍降速下 90ms，
			// 2026-11-07）；只有窗口较窄、版块显示成标签时才用得上，sb.sb 主题下这排的外边距由主题自己定，读到的数不影响排版。
			// 2026-11-23：「这一帧画完」时后面的模块往往还在挂、页面又改过了，这一读照样要整页重算样式（帖子页 4 倍降速约 20ms），
			// 改到浏览器空下来时读（那时样式是现成的）
			const later = (fn) => requestAnimationFrame(() => typeof requestIdleCallback === "function" ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 0));
			later(() => {
				const gaps = new Map();
				for (const element of cats) {
					const parent = element.parentElement;
					if (parent && element.isConnected && !gaps.has(parent)) gaps.set(parent, parseFloat(getComputedStyle(parent).columnGap) || 0);
				}
				for (const element of cats) {
					const gap = `${gaps.get(element.parentElement) || 0}px`;
					if (element.hasAttribute("data-nsmax-header-cat") && element.style.getPropertyValue("--nsmax-cat-gap") !== gap) element.style.setProperty("--nsmax-cat-gap", gap);
				}
			});
		};
		return {
			apply,
			// 主题模块启动时再给 3 秒：站点在页面加载后才渲染的顶栏元素（如深浅色切换）也能被识别。
			settleLater() {
				settledAt = performance.now() + 3e3;
			},
			clear() {
				for (const element of marked) {
					for (const attribute of headerAttributes) element.removeAttribute(attribute);
					for (const attribute of ["data-nsmax-own-first-auto", "data-nsmax-has-shortcut", "data-nsmax-before-search"]) element.removeAttribute(attribute);
					element.style.removeProperty("--nsmax-cat-gap");
				}
				if (header?.isConnected) nsmaxSyncHeaderFlags(header);
				marked.clear();
				planned = null;
				header = null;
				signature = -1;
				tries = 0;
			}
		};
	}
