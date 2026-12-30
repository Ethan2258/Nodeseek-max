	// 版块导航在顶栏（默认，像 sb.sb）时：左侧栏里有、顶栏原本没有的版块（如曝光、内版）补进顶栏那一排标签，
	// 侧栏导航的快捷入口（NQ 等）放在搜索框前面。只加脚本自己的元素（带 data-nsmax-own-header），站点原有元素不动。
	var nsmaxHeaderExtraCache = new Map();
	// 顶栏里哪个版块算「当前」（2026-11-08 照 sb.sb：帖子页把帖子所在版块标成黑色胶囊）：版块页看地址，帖子页看帖子数据里的版块链接，
	// 帖子数据没有时退回帖子头上的「in 版块」链接
	function nsmaxCurrentCategoryPath() {
		const here = location.pathname.replace(/\/$/, "");
		if (here.startsWith("/categories/")) return here;
		if (!/^\/post-\d+/.test(here)) return "";
		let link = "";
		try { link = unsafeWindow$1.__config__?.postData?.categoryLink || ""; } catch {}
		if (typeof link !== "string" || !link) link = document.querySelector("#nsk-body-left .nsk-post .content-category a[href*='/categories/']")?.getAttribute("href") || "";
		if (!link) return "";
		try { return new URL(link, location.href).pathname.replace(/\/$/, ""); } catch { return ""; }
	}
	function nsmaxIsCurrentCategory(path) {
		if (!path.startsWith("/categories/")) return false;
		const current = nsmaxCurrentCategoryPath();
		return !!current && (current === path || current.startsWith(`${path}/`));
	}
	// 站点的版块清单记在本机（2026-12-27）：__config__ 写在页面最底下，消息中心、论坛设置、个人主页这些页又没有左侧版块栏，
	// 顶栏要补的「曝光」等页面读完才知道，第一帧以后才插进去，排在它后面的 NQ 往右跳 57px。先用上一页记下的，读到这一页的再核对
	var NSMAX_HEADER_CATS_KEY = "nsmax:header-cats";
	var nsmaxHeaderCatsSaved;
	function nsmaxSavedHeaderCats() {
		if (nsmaxHeaderCatsSaved === undefined) try { nsmaxHeaderCatsSaved = localStorage.getItem(NSMAX_HEADER_CATS_KEY) || ""; } catch { nsmaxHeaderCatsSaved = ""; }
		try {
			const list = JSON.parse(nsmaxHeaderCatsSaved || "[]");
			return Array.isArray(list) ? list.filter((item) => typeof item?.label === "string" && typeof item.text === "string" && /^\/categories\/[\w-]+$/.test(item.href)) : [];
		} catch { return []; }
	}
	function nsmaxRememberHeaderCats(sources) {
		const value = JSON.stringify(sources);
		nsmaxSavedHeaderCats();
		if (!sources.length || value === nsmaxHeaderCatsSaved) return;
		nsmaxHeaderCatsSaved = value;
		try { localStorage.setItem(NSMAX_HEADER_CATS_KEY, value); } catch {}
	}
	function nsmaxHeaderExtras() {
		const searchInput = document.getElementById("search-site2");
		if (searchInput && searchInput.placeholder !== "搜索关键词") searchInput.placeholder = "搜索关键词";
		if (document.documentElement.dataset.nsmaxNav !== "header") return;
		const header = document.querySelector("[data-nsmax-header]") || pickSiteHeader();
		if (!header) return;
		const nav = sidebarNavSettings();
		const hidden = nav?.hidden || new Set(filterLines(NSMAX_HIDDEN_DEFAULT).map((name) => name.toLocaleLowerCase()));
		// 顶栏里的 DeepFlood 入口（设置里隐藏时）：所有页面都按链接地址隐藏，不依赖规划器有没有标记到
		if (hidden.has("deepflood")) for (const link of header.querySelectorAll("a[href*='deepflood.com']")) if (!link.hasAttribute("data-nsmax-own-hide")) link.setAttribute("data-nsmax-own-hide", "");
		let cats = Array.from(header.querySelectorAll("[data-nsmax-header-cat]:not([data-nsmax-own-header])"));
		// 手机版顶栏的 ul.nav-menu 是 ≡ / 标志 / 搜索 / 深浅色那一排，不是版块（个人空间等页面没有 ul.mobile-nav 时也不往里补版块）
		if (!cats.length) cats = Array.from(header.querySelectorAll("ul.nav-menu>li")).filter((li) => !li.parentElement.querySelector(":scope > #toggle-left-panel"));
		const present = new Set();
		for (const element of cats) for (const link of element.matches("a") ? [element] : element.querySelectorAll("a[href]")) present.add(navLabel(link));
		const extras = [];
		// 版块来源：站点自带的版块数据 __config__.allCategory（<head> 的内联脚本里就有，解析到顶栏时就能补齐，
		// 不用等页面后面的左侧栏解析出来、首屏之后再往顶栏里插——那样「精华」等标签会被挤着挪位置）；没有这份数据时用左侧版块栏
		const panel = document.getElementById("nsk-left-panel-container");
		const sources = [];
		{
			const all = unsafeWindow$1.__config__?.allCategory;
			if (Array.isArray(all)) for (const category of all) if (category && typeof category.key === "string" && typeof category.cn_text === "string" && !category.adminOnly) sources.push({ label: category.cn_text.replace(/\s+/g, " ").trim().toLocaleLowerCase(), href: `/categories/${category.key}`, text: category.cn_text.replace(/\s+/g, "") });
		}
		nsmaxRememberHeaderCats(sources);
		// 先按记下的清单补过、这一页的清单里却没有了（站点撤掉的版块）：拿走；地址变了就改
		if (sources.length) for (const [key, link] of nsmaxHeaderExtraCache) if (key.startsWith("cat:") && link.isConnected) {
			const now = sources.find((item) => `cat:${item.label}` === key);
			if (!now) (link.closest("li[data-nsmax-own-header-item]") || link).remove();
			else if (link.getAttribute("href") !== now.href) link.href = now.href;
		}
		if (!sources.length && panel) for (const item of panel.querySelectorAll("a[href], [data-to]")) {
			if (item.closest(".nsmax-shortcuts") || item.matches("[data-to]") && item.querySelector("a[href]")) continue;
			sources.push({ label: navLabel(item), href: item.getAttribute("href") || item.getAttribute("data-to"), text: (item.textContent || "").replace(/\s+/g, "") });
		}
		if (!sources.length) sources.push(...nsmaxSavedHeaderCats());
		if (cats.length) for (const { label, href, text } of sources) {
			if (!href || href.includes("/categories/promotion") || !NSMAX_CATEGORY_NAMES.includes(label) || hidden.has(label) || present.has(label)) continue;
			present.add(label);
			let link = nsmaxHeaderExtraCache.get(`cat:${label}`);
			if (!link) {
				link = document.createElement("a");
				link.setAttribute("data-nsmax-own-header", "cat");
				link.textContent = text;
				nsmaxHeaderExtraCache.set(`cat:${label}`, link);
			}
			link.href = href;
			const path = new URL(link.href, location.href).pathname.replace(/\/$/, "");
			link.toggleAttribute("data-nsmax-header-cat-on", nsmaxIsCurrentCategory(path));
			extras.push(link);
		}
		if (extras.length) {
			const direct = cats.filter((element) => element.matches("a") && !element.hasAttribute("data-nsmax-header-hide"));
			if (direct.length) {
				const last = direct.at(-1);
				if (!extras.every((link, index) => link.previousElementSibling === (index ? extras[index - 1] : last))) last.after(...extras);
				for (const link of extras) link.setAttribute("data-nsmax-header-cat", "");
				requestAnimationFrame(() => {
					for (const link of extras) link.style.setProperty("--nsmax-cat-gap", last.style.getPropertyValue("--nsmax-cat-gap") || "0px");
				});
			} else if (cats.some((element) => element.matches("li"))) {
				// 站点顶栏的版块是 ul.nav-menu>li>a：补上的版块各包一个 li，接在最后一个版块后面（DeepFlood 等外站入口之前）
				const items = cats.filter((element) => element.matches("li"));
				const last = items.filter((element) => !element.matches("[data-nsmax-header-hide],[data-nsmax-hidden]") && Array.from(element.querySelectorAll("a[href]")).some((link) => NSMAX_CATEGORY_NAMES.includes(navLabel(link)))).at(-1) || items.at(-1);
				const wraps = extras.map((link) => {
					if (!link.parentElement?.matches("li[data-nsmax-own-header-item]")) {
						const item = document.createElement("li");
						item.setAttribute("data-nsmax-own-header-item", "");
						item.append(link);
					}
					link.parentElement.setAttribute("data-nsmax-header-cat", "");
					return link.parentElement;
				});
				if (!wraps.every((item, index) => item.previousElementSibling === (index ? wraps[index - 1] : last))) last.after(...wraps);
			} else {
				const container = cats.at(-1);
				if (!extras.every((link) => link.parentElement === container)) container.append(...extras);
			}
		}
		// 快捷入口：放在搜索框前面
		const options = featureEnabled(sidebarNav);
		const shortcuts = options.enabled ? parseShortcuts(options.shortcuts) : [];
		const links = shortcuts.map((shortcut) => {
			let link = nsmaxHeaderExtraCache.get(`shortcut:${shortcut.href}`);
			if (!link) {
				link = document.createElement("a");
				link.setAttribute("data-nsmax-own-header", "shortcut");
				link.target = "_blank";
				link.rel = "noopener noreferrer";
				link.append(shortcutIcon(shortcut.icon), document.createTextNode(shortcut.name));
				nsmaxHeaderExtraCache.set(`shortcut:${shortcut.href}`, link);
			}
			link.href = shortcut.href;
			link.title = `${shortcut.note}（新标签页打开）`;
			return link;
		});
		for (const [key, link] of nsmaxHeaderExtraCache) if (key.startsWith("shortcut:") && !links.includes(link)) link.remove();
		const search = header.querySelector("[data-nsmax-header-search]");
		const box = search?.matches("input") ? search.parentElement : search;
		if (links.length && box) {
			if (!links.every((link, index) => link.nextElementSibling === (index === links.length - 1 ? box : links[index + 1]))) box.before(...links);
			links.forEach((link, index) => link.toggleAttribute("data-nsmax-own-lead", index === 0));
		}
		nsmaxSyncHeaderFlags(header);
	}
	// 顶栏右侧脚本自己的两个按钮（关键词屏蔽、深浅色）：模块级单例。页面解析阶段顶栏一整理完就放进去（首屏就在，
	// 不会等模块启动后再插入、把搜索框挤开），主题模块启动后接上点击行为（mountHeaderActions）。
	var nsmaxHeaderButtonCache = null;
	function nsmaxHeaderButtons() {
		if (nsmaxHeaderButtonCache?.keywords) return nsmaxHeaderButtonCache;
		const make = (kind, label, popup) => {
			const element = document.createElement("button");
			element.type = "button";
			element.className = "nsmax-header-action";
			element.setAttribute("data-nsmax-own-header", kind);
			element.title = label;
			element.setAttribute("aria-label", label);
			element.setAttribute("aria-haspopup", popup);
			element.setAttribute("aria-expanded", "false");
			return element;
		};
		const keywords = make("keywords", "关键词屏蔽", "dialog");
		keywords.append(toolIcon("filter"));
		// 深浅色按钮也由脚本自己提供，不再依赖站点的切换按钮（站点那个可能只是一个裸图标，换图标时会把它整个藏掉，
		// 顶栏就只剩屏蔽按钮）；站点原来的切换按钮在精简顶栏里隐藏。图标随当前模式显示太阳 / 月亮 / 显示器。
		const colors = make("colors", "深浅色", "menu");
		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.setAttribute("viewBox", "0 0 24 24");
		svg.setAttribute("class", "nsmax-icon");
		svg.setAttribute("data-nsmax-icon-for", "toggle");
		svg.setAttribute("aria-hidden", "true");
		for (const name of ["sun", "moon", "display"]) {
			const path = document.createElementNS(svg.namespaceURI, "path");
			path.setAttribute("d", NSMAX_LINE_ICONS[name]);
			path.setAttribute("class", `nsmax-icon-${name}`);
			svg.append(path);
		}
		colors.append(svg);
		const settings = make("settings", "NodeSeek Max 设置", "dialog");
		settings.classList.add("nsmax-settings-button");
		settings.removeAttribute("aria-expanded");
		settings.append(toolIcon("gear"));
		// ≡「所有版块」：窗口窄、顶栏放不下版块时出现（见 nsmaxPlaceMenuButton、mountSbMobileNav）
		const menu = make("menu", "所有版块", "dialog");
		menu.classList.add("nsmax-mobile-menu");
		menu.append(toolIcon("unordered"));
		return nsmaxHeaderButtonCache = {
			keywords,
			colors,
			settings,
			menu
		};
	}
	// 电脑版顶栏的 ≡（手机版顶栏自带一个，不加）。2026-12-27 起和上面几个按钮一样，页面解析到顶栏就放好：以前等主题模块启动才加，
	// 窗口窄于 1000px 时每次打开页面都先画出一排版块，约 0.3 秒后版块收走、站标往右挪 40px
	function nsmaxPlaceMenuButton() {
		const head = document.getElementById("nsk-head");
		if (!head || document.getElementById("toggle-left-panel")) return null;
		const { menu } = nsmaxHeaderButtons();
		if (!menu.isConnected) {
			head.append(menu);
			// 版块放不放得下要量，放到第一帧自己的回调里：那时反正要排版，画出来之前就定好
			requestAnimationFrame(() => nsmaxTry("nsmaxSyncNavOverflow", () => nsmaxSyncNavOverflow(head)));
		}
		nsmaxFlag(head, "data-nsmax-has-mobile-menu", true);
		return menu;
	}
	// 版块一行放不下时（窗口 1000px 上下；登录后右边按钮多，更早），放不下的整个排到看不见的第二行（design.css 第 58 节），
	// 这时在 #nsk-head 上标 data-nsmax-nav-overflow 亮出 ≡：藏起来的版块和 NQ 都在 ≡ 菜单里
	function nsmaxSyncNavOverflow(head) {
		const nav = head.querySelector(":scope > ul.nav-menu");
		const box = nav?.getClientRects()[0];
		if (!box) return;
		// display:none 的项（藏掉的推广等）没有框，不算
		const hidden = Array.from(nav.children).some((li) => { const rect = li.getClientRects()[0]; return !!rect && rect.top + rect.height / 2 > box.bottom; });
		if (head.hasAttribute("data-nsmax-nav-overflow") !== hidden) head.toggleAttribute("data-nsmax-nav-overflow", hidden);
	}
	// 放在站点切换按钮原来的位置；识别不到切换按钮时放在搜索框后面，再不行放在顶栏末尾。已经放好时不动 DOM。
	function nsmaxPlaceHeaderButtons(withKeywords) {
		const { keywords, colors, settings } = nsmaxHeaderButtons();
		if (!withKeywords && keywords.isConnected) keywords.remove();
		const filterHost = withKeywords && nsmaxTouchLayout() ? document.querySelector("#nsk-body-left > .post-list-controler") : null;
		if (keywords.classList.contains("nsmax-mobile-filter") !== !!filterHost) keywords.classList.toggle("nsmax-mobile-filter", !!filterHost);
		if (filterHost && keywords.parentElement !== filterHost) filterHost.append(keywords);
		const buttons = withKeywords && !filterHost ? [keywords, colors, settings] : [colors, settings];
		const toggle = document.querySelector("[data-nsmax-header-toggle]");
		const header = document.querySelector("[data-nsmax-header]") || pickSiteHeader();
		const search = header ? Array.from(header.querySelectorAll("[data-nsmax-header-search]")).at(-1) : null;
		const anchor = toggle || (search?.matches("input") ? search.parentElement : search);
		const placed = buttons.every((item, index) => item.isConnected && (index === buttons.length - 1 ? toggle ? item.nextElementSibling === toggle : !anchor || item.previousElementSibling === (index ? buttons[index - 1] : anchor) : item.nextElementSibling === buttons[index + 1]));
		if (!placed) {
			if (toggle) toggle.before(...buttons);
			else if (anchor) anchor.after(...buttons);
			// 抽奖页的 header 里只有一排链接（nav）和大标题：按钮放进链接那一排
			else if (header) (header.querySelector("[data-nsmax-header-row]") || (header.matches(".sample-panel > header") ? header.querySelector(":scope > nav") : null) || header).append(...buttons);
		}
		for (const item of [keywords, colors, settings]) item.toggleAttribute("data-nsmax-own-first", item === buttons[0]);
		nsmaxSyncHeaderFlags(header);
	}
	function mountHeaderActions(ctx, colors) {
		const { signal } = ctx;
		let pop = null;
		let left = null;
		const close = (focusBack) => {
			if (!pop) return;
			const { element, anchor } = pop;
			pop = null;
			left = element;
			nsmaxLeave(element, null, () => element.remove());
			anchor.setAttribute("aria-expanded", "false");
			if (focusBack) anchor.focus?.({ preventScroll: true });
		};
		const open = (anchor, kind, build) => {
			const same = pop?.anchor === anchor;
			close(false);
			if (same) return;
			// 换开另一个菜单：前一个不再慢慢淡出，马上让位
			if (left) nsmaxLeaveNow(left);
			const element = document.createElement("div");
			element.className = "nsmax-pop";
			element.setAttribute("popover", "manual");
			element.dataset.kind = kind;
			const place = () => {
				const box = anchor.getBoundingClientRect();
				element.style.top = `${Math.round(box.bottom + 8)}px`;
				element.style.right = `${Math.max(8, Math.round(document.documentElement.clientWidth - box.right))}px`;
			};
			pop = {
				element,
				anchor,
				place,
				refresh: () => build(element)
			};
			build(element);
			document.body.append(element);
			element.showPopover?.();
			place();
			anchor.setAttribute("aria-expanded", "true");
			(element.querySelector("[aria-checked=true]") || element.querySelector("input,button"))?.focus({ preventScroll: true });
		};
		document.addEventListener("pointerdown", (event) => {
			if (pop && !pop.element.contains(event.target) && !pop.anchor.contains(event.target)) close(false);
		}, {
			capture: true,
			signal
		});
		document.addEventListener("keydown", (event) => {
			if (!pop || event.isComposing || event.keyCode === 229) return;
			if (event.key === "Escape") {
				event.preventDefault();
				close(true);
				return;
			}
			if (pop.element.dataset.kind !== "colors" || ![
				"ArrowDown",
				"ArrowUp",
				"Home",
				"End"
			].includes(event.key)) return;
			const items = Array.from(pop.element.querySelectorAll("[role=menuitemradio]"));
			const at = items.indexOf(document.activeElement);
			const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
			event.preventDefault();
			items[next]?.focus();
		}, { signal });
		for (const type of ["resize", "scroll"]) window.addEventListener(type, () => pop?.place(), {
			passive: true,
			signal
		});
		const modes = [
			["system", "跟随系统", "display"],
			["light", "浅色", "sun"],
			["dark", "深色", "moon"]
		];
		const buildColors = (element) => {
			element.setAttribute("role", "menu");
			element.setAttribute("aria-label", "深浅色");
			const current = colors.get() === "site" ? document.body.classList.contains("dark-layout") ? "dark" : "light" : colors.get();
			element.replaceChildren(...modes.map(([value, label, icon]) => {
				const item = document.createElement("button");
				item.type = "button";
				item.className = "nsmax-pop-item";
				item.setAttribute("role", "menuitemradio");
				item.setAttribute("aria-checked", String(value === current));
				const text = document.createElement("span");
				text.textContent = label;
				const check = toolIcon("check");
				check.classList.add("nsmax-pop-check");
				item.append(toolIcon(icon), text, check);
				item.addEventListener("click", () => {
					colors.set(value);
					close(true);
				});
				return item;
			}));
		};
		const buildKeywords = (element) => {
			const filter = nsmaxContentFilter;
			if (!filter) {
				close(false);
				return;
			}
			element.setAttribute("role", "dialog");
			element.setAttribute("aria-label", "关键词屏蔽");
			const keywords = filter.keywords();
			const head = document.createElement("div");
			head.className = "nsmax-pop-head";
			const title = document.createElement("strong");
			title.textContent = "关键词屏蔽";
			const count = document.createElement("span");
			count.className = "nsmax-pop-count";
			count.textContent = nsmaxFilterSummary(filter);
			head.append(title, count);
			const form = document.createElement("form");
			form.className = "nsmax-pop-form";
			const input = document.createElement("input");
			input.type = "text";
			input.placeholder = "输入关键词，回车添加";
			input.maxLength = 80;
			input.setAttribute("aria-label", "要屏蔽的关键词");
			const add = document.createElement("button");
			add.type = "submit";
			add.textContent = "添加";
			add.disabled = true;
			input.addEventListener("input", () => {
				add.disabled = !input.value.trim();
			});
			// 匹配本来就不分大小写：已经有「VPS」时再加「vps」不再多出一个一样的标签；写成 /正则/ 的按原样比较。
			// 全是已有的词：清空输入框，把已有的那几个标签闪一下，让人知道已经在里面了（以前没有任何反应、字也留在框里）
			const same = (a, b) => /^\/.+\/[a-z]*$/i.test(a) || /^\/.+\/[a-z]*$/i.test(b) ? a === b : a.toLocaleLowerCase() === b.toLocaleLowerCase();
			form.addEventListener("submit", (event) => {
				event.preventDefault();
				const entered = keywordLines(input.value);
				const words = entered.filter((word, index) => !keywords.some((item) => same(item, word)) && entered.findIndex((other) => same(other, word)) === index);
				if (!words.length) {
					input.value = "";
					add.disabled = true;
					for (const chip of element.querySelectorAll(".nsmax-pop-chips > li")) {
						if (!entered.some((word) => same(chip.firstElementChild?.textContent || "", word))) continue;
						chip.removeAttribute("data-flash");
						void chip.offsetWidth;
						chip.setAttribute("data-flash", "");
					}
					return;
				}
				filter.setKeywords([...keywords, ...words]);
				buildKeywords(element);
				element.querySelector("input")?.focus();
			});
			form.append(input, add);
			let list;
			if (keywords.length) {
				list = document.createElement("ul");
				list.className = "nsmax-pop-chips";
				for (const word of keywords) {
					const chip = document.createElement("li");
					const text = document.createElement("span");
					text.textContent = word;
					text.title = word;
					const remove = document.createElement("button");
					remove.type = "button";
					remove.setAttribute("aria-label", `删除「${word}」`);
					remove.append(toolIcon("close"));
					remove.addEventListener("click", () => {
						filter.setKeywords(keywords.filter((item) => item !== word));
						buildKeywords(element);
						element.querySelector("input")?.focus();
					});
					chip.append(text, remove);
					list.append(chip);
				}
			} else {
				list = document.createElement("p");
				list.className = "nsmax-pop-empty";
				list.textContent = "匹配帖子标题与侧栏热榜，不分大小写；写成 /正则/ 按正则匹配。";
			}
			const foot = document.createElement("div");
			foot.className = "nsmax-pop-foot";
			const label = document.createElement("label");
			const comments = document.createElement("input");
			comments.type = "checkbox";
			comments.checked = filter.comments();
			comments.addEventListener("change", () => {
				filter.setComments(comments.checked);
				buildKeywords(element);
			});
			label.append(comments, document.createTextNode("也匹配评论内容"));
			foot.append(label);
			element.replaceChildren(head, form, list, foot);
		};
		// 两个按钮在页面解析阶段就已放进顶栏（见 nsmaxPlaceHeaderButtons），这里只接上点击行为。
		const { keywords: button, colors: colorButton } = nsmaxHeaderButtons();
		button.addEventListener("click", () => {
			if (nsmaxContentFilter) open(button, "keywords", buildKeywords);
		}, { signal });
		colorButton.addEventListener("click", () => open(colorButton, "colors", buildColors), { signal });
		// 拦截站点自己的深浅色切换：捕获阶段先于站点的处理函数，改成弹出菜单。
		const toggleOf = (target) => target instanceof Element ? target.closest("[data-nsmax-header-toggle]") : null;
		document.addEventListener("click", (event) => {
			const toggle = toggleOf(event.target);
			if (!toggle) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			open(toggle, "colors", buildColors);
		}, {
			capture: true,
			signal
		});
		document.addEventListener("keydown", (event) => {
			const toggle = toggleOf(event.target);
			if (!toggle || toggle.matches("button, a[href]") || ![
				"Enter",
				" "
			].includes(event.key)) return;
			event.preventDefault();
			open(toggle, "colors", buildColors);
		}, {
			capture: true,
			signal
		});
		const ensure = () => {
			const toggle = document.querySelector("[data-nsmax-header-toggle]");
			if (toggle) {
				// 页面每次变动都会跑到这里：值没变就不写，免得每次都触发属性变动、重算样式
				nsmaxSetAttr(toggle, "aria-haspopup", "menu");
				if (!toggle.hasAttribute("aria-expanded")) toggle.setAttribute("aria-expanded", "false");
				nsmaxSetAttr(toggle, "aria-label", "深浅色");
				nsmaxSetAttr(toggle, "title", "深浅色");
				if (!toggle.matches("button, a[href]")) {
					nsmaxSetAttr(toggle, "role", "button");
					if (!toggle.hasAttribute("tabindex")) toggle.tabIndex = 0;
				}
			}
			// 屏蔽按钮跟着「关键词与用户屏蔽」功能的开关走（不等它的模块先启动，否则按钮会先被拿掉再加回来）。
			const keywords = GM_getValue$1(SETTINGS_KEY, {})?.["content-filter"]?.enabled !== false;
			if (!keywords && pop?.anchor === button) close(false);
			nsmaxPlaceHeaderButtons(keywords);
		};
		document.addEventListener("nsmax:filter-change", () => {
			ensure();
			if (pop?.anchor === button) pop.refresh();
		}, { signal });
		document.addEventListener("nsmax:filter-count", () => {
			if (pop?.anchor === button && !pop.element.contains(document.activeElement)) pop.refresh();
			else if (pop?.anchor === button) {
				const filter = nsmaxContentFilter;
				const count = pop.element.querySelector(".nsmax-pop-count");
				if (filter && count) count.textContent = nsmaxFilterSummary(filter);
			}
		}, { signal });
		return {
			ensure,
			close,
			clear() {
				close(false);
				button.remove();
				colorButton.remove();
			}
		};
	}
