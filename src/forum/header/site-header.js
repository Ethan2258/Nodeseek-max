	// 顶栏元素一旦找到就记住（找的时候要读多次布局，几个模块每次页面变化都会调用）；被站点替换掉后再重新找。
	var nsmaxSiteHeader = null;
	function pickSiteHeader() {
		if (nsmaxSiteHeader?.isConnected) return nsmaxSiteHeader;
		const found = findSiteHeader();
		if (found) nsmaxSiteHeader = found;
		return found;
	}
	function findSiteHeader() {
		const known = document.getElementById("nsk-head");
		if (known) return known.closest("header") || known;
		if (document.readyState === "loading") return;
		const width = document.documentElement.clientWidth;
		const candidates = [...document.querySelectorAll("#nsk-head, body > header, header.nsk-header, .nsk-header, body > div > header")];
		for (let element of candidates) {
			const box = element.getBoundingClientRect();
			if (box.height < 32 || box.height > 160 || box.top + window.scrollY > 24) continue;
			while (element.parentElement && element.parentElement !== document.body) {
				const parent = element.parentElement.getBoundingClientRect();
				if (Math.abs(parent.height - element.getBoundingClientRect().height) > 4 || parent.width < element.getBoundingClientRect().width) break;
				element = element.parentElement;
			}
			if (element.getBoundingClientRect().width < width * .6) continue;
			return element;
		}
	}
	var hasOwnText = (element) => !!(element.textContent || "").trim();
	var hasFormControl = (element) => element.matches("input, textarea, select") || !!element.querySelector("input, textarea, select");
	// 精简顶栏：只保留站点标志与标题、搜索框、深浅色切换。返回 { keep, toggle, hide }，识别不到标志时返回 null。
	// 规则：从保留元素到顶栏的每一层，把不在路径上的兄弟分支里「有文字或含输入框」的隐藏（版块、DeepFlood），
	// 纯图标分支（深浅色切换、可能存在的其他图标按钮）保留，避免误删识别不到的按钮。
	// 手机版顶栏（服务器按手机 UA 输出，结构见 tests/fixtures/pages.cjs 的 mobileHeader）是固定的：#nsk-head > ul.nav-menu 里是
	// ≡（#toggle-left-panel，打开站点自己的侧滑菜单）/ 标志 / 搜索图标（#mobile-search，点了才显示 form.search-box）/ 深浅色，
	// 版块单独一排 header > ul.mobile-nav。直接按结构规划，不走下面的通用识别（它会把链到首页的「全部」当成站点标志、
	// 把整排菜单当成版块导航藏掉，顶栏只剩一个搜索框）。搜索框常显、搜索图标和站点的深浅色按钮隐藏（脚本自己的按钮放在搜索框后面）；
	// 版块那一排保留，设置里隐藏的版块和推广照样隐藏
	function planMobileHeader(header) {
		const menu = header.querySelector("#toggle-left-panel");
		const head = menu?.closest("#nsk-head");
		if (!head) return null;
		const search = head.querySelector("form.search-box");
		const searches = search ? [search] : [];
		const keep = [menu, head.querySelector("a.logo-link"), ...searches, ...header.querySelectorAll("[data-nsmax-own-header]")].filter(Boolean);
		const hide = [...head.querySelectorAll("#mobile-search, ul.nav-menu > li.color-theme-switcher")];
		const hiddenNames = sidebarNavSettings()?.hidden || new Set(filterLines(NSMAX_HIDDEN_DEFAULT).map((name) => name.toLocaleLowerCase()));
		const cats = [];
		for (const item of header.querySelectorAll("ul.mobile-nav > li")) {
			const link = item.querySelector("a[href]");
			if (!link) continue;
			const href = link.getAttribute("href") || "";
			const label = item.matches(".friend-site-nav") || /deepflood\.com/.test(href) ? "deepflood" : navLabel(link);
			if (item.hasAttribute("data-nsmax-own-hide") || href.includes("/categories/promotion") || hiddenNames.has(label)) hide.push(item);
			else cats.push(item);
		}
		return { keep, toggle: null, hide, cats, searches };
	}
	function planMinimalHeader(header) {
		const mobilePlan = planMobileHeader(header);
		if (mobilePlan) return mobilePlan;
		// 抽奖页（/lucky，站点独立的 Vue 小页面 .sample-panel）：这里的 header 是「主页 / 抽奖贴 / 原理」一排链接 + 礼物图大标题 + 简介，不是站点顶栏。
		// 以前按顶栏规划：礼物图被当成深浅色按钮、三个按钮挤在标题旁边、简介被藏掉。现在只藏掉「原理」（页面上没有 #how，点了没反应），
		// 其余照原样，按钮放进链接那一排（nsmaxPlaceHeaderButtons），排版见 design.css「抽奖页」
		if (header.matches(".sample-panel > header")) return { keep: [...header.querySelectorAll("[data-nsmax-own-header]")], toggle: null, hide: [...header.querySelectorAll(":scope > nav > a[href='#how']")], cats: [], searches: [] };
		const siteName = /deepflood/.test(location.hostname) ? "deepflood" : "nodeseek";
		const keep = new Set();
		for (const link of header.querySelectorAll("a[href]")) {
			try {
				const url = new URL(link.href, location.href);
				if (url.hostname === location.hostname && url.pathname === "/" && !url.search) keep.add(link);
			} catch {}
		}
		const walker = document.createTreeWalker(header, NodeFilter.SHOW_TEXT);
		while (walker.nextNode()) if ([siteName, "beta"].includes(walker.currentNode.data.trim().toLowerCase()) && walker.currentNode.parentElement && walker.currentNode.parentElement !== header) keep.add(walker.currentNode.parentElement);
		if (!keep.size) return null;
		// 脚本自己加进顶栏的按钮（关键词屏蔽）：保留，也不会被当成深浅色切换。
		for (const own of header.querySelectorAll("[data-nsmax-own-header]")) keep.add(own);
		// 深浅色切换：优先按类名、标题、文字里的主题关键词识别；否则取最后一个不属于搜索框的纯图标元素。
		const icons = Array.from(header.querySelectorAll("button, [role=button], a, svg, i, img")).filter((element) => !hasOwnText(element) && !hasFormControl(element) && ![...keep].some((kept) => kept.contains(element)));
		const keyword = /theme|dark|light|night|mode|color-scheme|主题|深色|浅色|夜间|日间|暗色|亮色/i;
		const describe = (element) => `${element.className?.baseVal ?? element.className} ${element.id} ${element.getAttribute("title") || ""} ${element.getAttribute("aria-label") || ""}`;
		const searchIcon = (element) => {
			let box = element.parentElement;
			while (box && box !== header && !hasFormControl(box)) box = box.parentElement;
			return box && box !== header && icons.filter((icon) => box.contains(icon)).length <= 1;
		};
		const pickToggle = () => {
			for (const icon of icons) for (let node = icon; node && node !== header; node = node.parentElement) if (keyword.test(describe(node))) return node;
			return icons.filter((icon) => !searchIcon(icon)).at(-1);
		};
		let toggle = pickToggle();
		// 扩大到整个按钮：向上到仍然没有文字、没有输入框、不含标志的最高祖先。
		while (toggle && toggle.parentElement && toggle.parentElement !== header && !hasOwnText(toggle.parentElement) && !hasFormControl(toggle.parentElement) && ![...keep].some((kept) => toggle.parentElement.contains(kept))) toggle = toggle.parentElement;
		if (toggle) keep.add(toggle);
		// 搜索框：从输入框向上扩到仍然没有文字、不含标志与切换按钮的最高祖先（含放大镜图标）。
		const searches = [];
		for (const input of header.querySelectorAll("input:not([type=hidden])")) {
			let box = input;
			while (box.parentElement && box.parentElement !== header && !hasOwnText(box.parentElement) && ![...keep].some((kept) => box.parentElement.contains(kept))) box = box.parentElement;
			keep.add(box);
			searches.push(box);
		}
		const onPath = new Set([header]);
		for (const kept of keep) for (let node = kept.parentElement; node && node !== header; node = node.parentElement) onPath.add(node);
		// 站点的版块那一排（ul.nav-menu）总是逐项判断。NodeSeek 上脚本补进去的版块让它本来就在路径上；DeepFlood 上没有补的，
		// 整排被当成一个元素：NQ 加进来之前，里面有指向 NodeSeek 的外链就整排藏掉，NQ 加进来之后又整排显示、外链也跟着露出来（2026-10-19）
		for (let node = header.querySelector("ul.nav-menu"); node && node !== header; node = node.parentElement) onPath.add(node);
		const hide = [];
		for (const node of onPath) for (const child of node.children) {
			if (onPath.has(child) || keep.has(child) || [...keep].some((kept) => kept.contains(child))) continue;
			if (hasOwnText(child) || hasFormControl(child)) hide.push(child);
		}
		// 版块链接单独标出（cats）：左侧栏可见时和其他文字一起隐藏；窗口较窄、站点把左侧栏收起时，顶栏这一排就是唯一的版块导航，
		// 保留下来（样式见 injectMinimalHeaderStyles）。设置里隐藏的版块（生活、Dev、贴图、沙盒、DeepFlood 等）仍然隐藏。
		const hiddenNames = sidebarNavSettings()?.hidden || new Set(filterLines(NSMAX_HIDDEN_DEFAULT).map((name) => name.toLocaleLowerCase()));
		const categoryName = (element) => {
			const label = navLabel(element);
			if (NSMAX_CATEGORY_NAMES.includes(label) || hiddenNames.has(label) || label === "deepflood") return true;
			// DeepFlood 的版块（AI、摸鱼、情感……）不在上面这份 NodeSeek 名单里，以前整排被当成杂项藏掉，宽屏顶栏一个版块都没有（2026-10-19）。
			// 同站的 /categories/某某 链接都算版块
			try {
				const url = new URL(element.getAttribute?.("href") || "", location.href);
				return url.hostname === location.hostname && /^\/categories\/[\w-]+\/?$/.test(url.pathname);
			} catch {
				return false;
			}
		};
		const cats = [];
		const hidden = [];
		for (const element of hide) {
			if (element.hasAttribute("data-nsmax-own-hide") || (element.querySelector("a")?.getAttribute("href") || "").includes("/categories/promotion")) {
				hidden.push(element);
				continue;
			}
			if (element.matches(".nsmax-essence-tab-item, .nsmax-nq-tab-item") || element.querySelector(".nsmax-essence-tab, .nsmax-nq-tab")) {
				cats.push(element);
				continue;
			}
			const links = element.matches("a[href]") ? [element] : Array.from(element.querySelectorAll("a[href]"));
			if (!links.length || hasFormControl(element) || !links.every(categoryName) || !element.matches("a[href]") && navLabel(element).replace(/\s+/g, "").length > links.reduce((sum, link) => sum + navLabel(link).replace(/\s+/g, "").length, 0) + 2) {
				hidden.push(element);
				continue;
			}
			cats.push(element);
			for (const link of links) if (hiddenNames.has(navLabel(link))) hidden.push(link === element ? element : link.parentElement !== element && link.parentElement.children.length === 1 ? link.parentElement : link);
		}
		return { keep: [...keep], toggle, hide: hidden, cats, searches };
	}
