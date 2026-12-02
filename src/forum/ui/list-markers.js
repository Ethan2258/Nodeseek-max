	// 用户卡、发帖按钮、新用户面板的标记：模块级单例，页面解析阶段右侧栏一解析完就先标记，主题模块启动后继续跟踪。
	var nsmaxCardMarker = null;
	function createCardMarker({ hideNewMembers = false } = {}) {
		let attempts = 0;
		const marked = [];
		const markCard = () => {
			// 只认右侧栏里的资料卡：关注 / 粉丝页整页都是同样结构的 .user-card，不能把第一张成员卡当成自己的资料卡
			// 两段都限在右栏里，合起来就是右栏里第一个 .user-stat：先按 id 取右栏再找，不用整页每个元素都试一遍（2026-11-29）
			const stat = document.getElementById("nsk-right-panel-container")?.querySelector(":scope .user-stat");
			if (stat && !stat.hasAttribute("data-nsmax-stat")) {
				stat.setAttribute("data-nsmax-stat", "");
				const card = stat.closest(".user-card, .nsk-panel") || stat.parentElement;
				card?.setAttribute("data-nsmax-usercard", "");
				marked.push(stat, card);
			}
			if (document.querySelector("[data-nsmax-cta]") || attempts >= 20) return;
			attempts++;
			for (const element of document.querySelectorAll("#nsk-right-panel-container a, #nsk-right-panel-container button, .user-card ~ a, .user-card ~ button, aside a, aside button")) {
				if (!/^[+＋]?\s*发帖$/.test((element.textContent || "").trim())) continue;
				element.setAttribute("data-nsmax-cta", "");
				marked.push(element);
				break;
			}
		};
		// 「欢迎新用户」：找出每个新用户条目（含头像与名字的最小元素），把它们的公共容器排成规整网格。
		let memberAttempts = 0;
		const markMembers = () => {
			if (document.querySelector("[data-nsmax-members], [data-nsmax-hidden-panel]") || memberAttempts >= 20) return;
			memberAttempts++;
			const panel = Array.from(document.querySelectorAll(".nsk-panel, #nsk-right-panel-container > *")).find((element) => element.textContent.includes("新用户") && element.querySelector("img"));
			if (!panel) return;
			// 「欢迎新用户」面板默认整块隐藏（设置里可关闭）；只加属性、不删元素，站点脚本照常工作。
			if (hideNewMembers) {
				panel.setAttribute("data-nsmax-hidden-panel", "");
				marked.push(panel);
				return;
			}
			const items = [];
			// 只取指向用户主页的头像，避免把标题里的表情图片当成新用户。
			let images = Array.from(panel.querySelectorAll("a[href*=\"/space/\"] img, img[src*=\"/avatar/\"]"));
			if (images.length < 2) images = Array.from(panel.querySelectorAll("img")).filter((image) => !image.closest("h1, h2, h3, h4, h5, h6") && image.getBoundingClientRect().width >= 24);
			for (const image of images) {
				let item = image;
				while (item.parentElement && item.parentElement !== panel && !(item.textContent || "").trim()) item = item.parentElement;
				if (item !== panel && !items.includes(item)) items.push(item);
			}
			if (items.length < 2) return;
			let container = items[0].parentElement;
			while (container && container !== panel && !items.every((item) => container.contains(item))) container = container.parentElement;
			if (!container) return;
			container.setAttribute("data-nsmax-members", "");
			marked.push(container);
			for (const item of items) {
				item.setAttribute("data-nsmax-member", "");
				marked.push(item);
				for (let row = item.parentElement; row && row !== container; row = row.parentElement) {
					row.setAttribute("data-nsmax-members-row", "");
					marked.push(row);
				}
			}
		};
		return {
			apply() {
				markCard();
				markMembers();
			},
			clear() {
				for (const element of marked) for (const attribute of ["data-nsmax-hidden-panel", "data-nsmax-stat", "data-nsmax-usercard", "data-nsmax-cta", "data-nsmax-members", "data-nsmax-members-row", "data-nsmax-member"]) element?.removeAttribute(attribute);
				marked.length = 0;
			}
		};
	}
	// 站点自带的图标（左侧版块、用户卡片的签到 / 设置 / 退出、统计区、顶栏深浅色切换与搜索）换成统一线条图标：
	// 按文字或链接地址识别，在原图标前插入新图标，原图标只加属性隐藏、不删除；主题关闭时还原。模块级单例：
	// 页面解析阶段各区域一解析完就先换（不会先闪一下旧图标），主题模块启动后继续跟踪站点后来插入的元素。
	var NSMAX_CATEGORY_ICONS = {
		日常: "coffee",
		技术: "cpu",
		情报: "news",
		测评: "flask",
		交易: "swap",
		拼车: "users",
		推广: "megaphone",
		生活: "leaf",
		dev: "terminal",
		贴图: "image",
		曝光: "alert",
		内版: "lock",
		沙盒: "box"
	};
	var NSMAX_STAT_ICONS = [
		[/^等级/, "award"],
		[/^鸡腿/, "coins"],
		[/^星辰/, "ai"],
		[/^通知/, "bell"],
		[/^收藏/, "star"],
		[/^主题帖?/, "document"],
		[/^评论/, "comment"],
		[/^回复/, "reply"],
		[/^@?我$|^@我/, "at"],
		[/^私信/, "messages"],
		[/^(?:关注|粉丝)/, "users"]
	];
	// 帖子列表的排序切换（新评论 / 新帖子）与页码：站点的真实结构（类名、包裹层次）各版本不一，这里按文字与链接识别，
	// 打上 data-nsmax-* 标记，主题样式只认这些标记：包裹层一律透明（display:contents），每个页码 / 选项各占一格。
	// 当前页：站点自己唯一标了 .pager-cur / aria-current / active 一类状态的优先；否则取唯一不带链接的页码；再否则按网址里的页码
	// （/page-N、/post-ID-N、?page=N，都没有就是第 1 页）。模块级单例：页面解析阶段先标一次，主题模块启动后继续跟踪页面变化。
	var NSMAX_SORT_LABELS = ["新评论", "新帖子"];
	var nsmaxListSkip = ".post-list-item, ul.post-list, ul.comments, .nsk-post, .post-content, .md-editor, #nspp-tools, #nspp-settings, .nsmax-hot-panel, .nspp-messages, .nspp-monitor, .nsmax-pop, [data-nsmax-header]";
	var nsmaxStateClass = /(?:^|[-_\s])(?:active|selected|current|cur|on|checked)(?:[-_\s]|$)/i;
	var nsmaxListAttributes = ["data-nsmax-pager", "data-nsmax-pg", "data-nsmax-pg-wrap", "data-nsmax-pg-cur", "data-nsmax-pg-off", "data-nsmax-sorter", "data-nsmax-sort-item", "data-nsmax-sort-on", "data-nsmax-sort-sep"];
	function nsmaxPageNumber(url) {
		const match = url.pathname.match(/\/page-(\d+)(?:\/|$)/) || url.pathname.match(/^\/post-\d+-(\d+)/);
		return Number(match?.[1] || url.searchParams.get("page") || 1);
	}
	var nsmaxListMarker = null;
	function createListControlMarker() {
		const seen = new WeakMap();
		const marked = new Set();
		let touched = null;
		const set = (element, attribute, value = "") => {
			if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
			marked.add(element);
			if (touched) {
				if (!touched.has(element)) touched.set(element, new Set());
				touched.get(element).add(attribute);
			}
		};
		// 重新标记一块（分页 / 排序）：记下这一轮打到的标记，打完再去掉块里这一轮没打到的旧标记（2026-10-23）。
		// 以前先把块里的标记全部清掉再重新打上，结果一样也让整块连同里面的元素重算一次样式
		const remark = (root) => {
			const before = [root, ...root.querySelectorAll("[data-nsmax-pg], [data-nsmax-pg-wrap], [data-nsmax-sort-item], [data-nsmax-sort-sep]")];
			const pass = new Map();
			touched = pass;
			return () => {
				if (touched === pass) touched = null;
				for (const element of before) for (const attribute of nsmaxListAttributes) if (!pass.get(element)?.has(attribute) && element.hasAttribute(attribute)) element.removeAttribute(attribute);
			};
		};
		const classes = (element) => `${element.className?.baseVal ?? element.className ?? ""}`;
		const hasState = (element) => element.matches("[aria-selected=true], [aria-pressed=true], [aria-current]:not([aria-current=false])") || [element, ...element.querySelectorAll("*")].some((node) => nsmaxStateClass.test(classes(node)));
		const clickable = "a[href], button, [role=button], [role=link], [role=tab]";
		const markPager = (pager) => {
			const signature = `${pager.textContent}|${pager.getElementsByTagName("*").length}|${location.href}`;
			if (seen.get(pager) === signature) return;
			seen.set(pager, signature);
			const finish = remark(pager);
			set(pager, "data-nsmax-pager");
			// 每一格：链接 / 按钮本身，或不含链接、有文字或图标的最小元素；其余包裹层透明。
			// 只有一页时站点的页码全是 span（上一页、下一页都禁用，没有链接），外面那层 div[role=navigation] 的文字刚好是「1」：
			// 以前这层外壳也被当成一格「当前页」，画成一个圆角框、里面的「1」又是一个圆，叠在一起（2026-10-19 内版）。
			// 里面还有站点页码零件的，一律当包裹层往里走
			const parts = ".pager-pos, .pager-cur, .pager-prev, .pager-next, [aria-current]:not([aria-current=false])";
			const items = [];
			const walk = (node) => {
				for (const child of node.children) {
					if (child.matches("script, style, template")) continue;
					const leaf = !child.querySelector(clickable) && !child.querySelector(parts);
					if (child.matches(clickable) || (leaf && ((child.textContent || "").trim() || child.matches("svg, i, img, .pager-prev, .pager-next") || child.querySelector("svg, i, img, .triangle-left, .triangle-right")))) items.push(child);
					else if (!leaf) {
						set(child, "data-nsmax-pg-wrap");
						walk(child);
					}
				}
			};
			walk(pager);
			const nums = [];
			items.forEach((item, index) => {
				const text = (item.textContent || "").replace(/\s+/g, "");
				const label = `${classes(item)} ${item.getAttribute("aria-label") || ""} ${item.getAttribute("title") || ""}`;
				let kind = "other";
				if (/prev|上一|前一/i.test(label) || /^(?:[<‹«◀◁←⟨]+|上一页)$/.test(text)) kind = "prev";
				else if (/next|下一|后一/i.test(label) || /^(?:[>›»▶▷→⟩]+|下一页)$/.test(text)) kind = "next";
				else if (/^[.…·]*\d+$/.test(text)) kind = "num";
				else if (/^[.…·]+$/.test(text)) kind = "gap";
				else if (!text) kind = index < items.length / 2 ? "prev" : "next";
				set(item, "data-nsmax-pg", kind);
				if (kind === "num") nums.push({
					item,
					page: Number(text.match(/\d+/)[0])
				});
			});
			const stated = nums.filter(({ item }) => item.matches(".pager-cur, [aria-current]:not([aria-current=false])") || hasState(item));
			const plain = nums.filter(({ item }) => !item.matches(clickable));
			const page = nsmaxPageNumber(new URL(location.href));
			const current = (stated.length === 1 ? stated[0] : null) || (plain.length === 1 && nums.length > 1 ? plain[0] : null) || nums.find((entry) => entry.page === page);
			if (current) set(current.item, "data-nsmax-pg-cur");
			const last = Math.max(0, ...nums.map((entry) => entry.page));
			for (const item of items) {
				const kind = item.getAttribute("data-nsmax-pg");
				if (kind !== "prev" && kind !== "next") continue;
				const off = !item.matches("a[href], button:not(:disabled), [role=button], [role=link]") || item.matches(".disabled, [aria-disabled=true]") || (current && (kind === "prev" ? current.page <= 1 : current.page >= last));
				if (off) set(item, "data-nsmax-pg-off");
			}
			finish();
		};
		let sorter = null;
		let sortScans = 0;
		const markSorter = () => {
			if (sorter?.isConnected && seen.get(sorter) === sorter.textContent) return;
			if (sorter && !sorter.isConnected) sorter = null;
			if (!sorter && sortScans >= 40) return;
			const scope = document.getElementById("nsk-body-left") || document.getElementById("nsk-left") || document.getElementById("nsk-body") || document.body;
			if (!scope) return;
			let box = sorter;
			let labels;
			if (!box) {
				sortScans++;
				const found = new Map();
				const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, { acceptNode: (node) => NSMAX_SORT_LABELS.includes(node.data.trim()) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP });
				while (walker.nextNode() && found.size < 2) {
					const element = walker.currentNode.parentElement;
					if (!element || element.closest(nsmaxListSkip) || found.has(walker.currentNode.data.trim())) continue;
					found.set(walker.currentNode.data.trim(), element);
				}
				if (found.size < 2) return;
				labels = NSMAX_SORT_LABELS.map((name) => found.get(name));
				box = labels[0].parentElement;
				while (box && !box.contains(labels[1])) box = box.parentElement;
				if (!box || box === scope || (box.textContent || "").replace(/\s+/g, "").length > 24) return;
			} else labels = NSMAX_SORT_LABELS.map((name) => Array.from(box.querySelectorAll("*")).find((element) => (element.textContent || "").trim() === name));
			if (labels.some((label) => !label)) return;
			const branch = (element) => {
				let node = element;
				while (node.parentElement && node.parentElement !== box) node = node.parentElement;
				return node;
			};
			const items = labels.map(branch);
			if (items[0] === items[1] || items.some((item) => item.parentElement !== box)) return;
			const finish = remark(box);
			sorter = box;
			seen.set(box, box.textContent);
			set(box, "data-nsmax-sorter");
			for (const child of box.children) if (!items.includes(child)) set(child, "data-nsmax-sort-sep");
			for (const item of items) set(item, "data-nsmax-sort-item");
			// 选中项：站点唯一标了选中状态的；否则看哪个链接指向当前网址；否则取唯一没有链接的；都判断不了时按网址里的排序参数猜。
			const link = (item) => item.closest("a[href]") || item.querySelector("a[href]");
			const here = new URL(location.href);
			let active = items.filter(hasState);
			if (active.length !== 1) active = items.filter((item) => {
				const anchor = link(item);
				if (!anchor) return false;
				const url = new URL(anchor.href, location.href);
				return url.pathname === here.pathname && url.search === here.search;
			});
			if (active.length !== 1) {
				const plain = items.filter((item) => !link(item));
				active = plain.length === 1 ? plain : [Array.from(here.searchParams).some(([key, value]) => /sort|order/i.test(key) && /post|creat|new/i.test(value)) ? items[1] : items[0]];
			}
			for (const item of items) if (item === active[0]) set(item, "data-nsmax-sort-on");
			finish();
		};
		return {
			// ready：页面解析阶段只整理已经解析完的分页（见 startEarlyPass），避免按半截内容标记。
			apply(ready = () => true) {
				if (!document.body) return;
				for (const pager of document.querySelectorAll(".nsk-pager")) if (!pager.closest(nsmaxListSkip) && ready(pager)) markPager(pager);
				if (document.documentElement.dataset.nsmaxPage === "list") markSorter();
			},
			clear() {
				for (const element of marked) for (const attribute of nsmaxListAttributes) element.removeAttribute(attribute);
				marked.clear();
				sorter = null;
			}
		};
	}
	var nsmaxIconSwapper = null;
	function createIconSwapper() {
		const swapped = new Map();
		const iconSelector = "svg, img, i, [class*=icon]";
		const make = (name, context) => {
			const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
			svg.setAttribute("viewBox", "0 0 24 24");
			svg.setAttribute("class", "nsmax-icon");
			svg.setAttribute("data-nsmax-icon-for", context);
			svg.setAttribute("aria-hidden", "true");
			const names = name === "theme" ? ["sun", "moon", "display"] : [name];
			for (const icon of names) {
				const path = document.createElementNS(svg.namespaceURI, "path");
				path.setAttribute("d", NSMAX_LINE_ICONS[icon]);
				if (name === "theme") path.setAttribute("class", `nsmax-icon-${icon}`);
				svg.append(path);
			}
			return svg;
		};
		const swap = (icon, name, context) => {
			if (!icon || !NSMAX_LINE_ICONS[name] && name !== "theme" || icon.closest(".nsmax-icon, .nsmax-shortcut, .nsmax-hot-panel, [data-nsmax-icon], .md-editor")) return;
			const current = swapped.get(icon);
			if (current?.isConnected && current.nextSibling === icon) return;
			current?.remove();
			const svg = make(name, context);
			icon.before(svg);
			icon.removeAttribute("data-nsmax-icon-kept");
			icon.setAttribute("data-nsmax-icon-orig", "");
			if (context === "card") svg.parentElement?.setAttribute("data-nsmax-icon-host", "card");
			swapped.set(icon, svg);
		};
		const keep = (icon) => {
			if (!icon || swapped.has(icon) || icon.hasAttribute("data-nsmax-icon-orig") || icon.hasAttribute("data-nsmax-icon-kept")) return;
			icon.setAttribute("data-nsmax-icon-kept", "");
		};
		// 条目里第一个图标元素（排在文字前面、本身没有文字）。
		const iconOf = (item) => Array.from(item.querySelectorAll(iconSelector)).find((element) => !element.closest(".nsmax-icon") && !(element.textContent || "").trim() && !element.parentElement.closest("svg"));
		const textOf = (item) => (item.textContent || "").replace(/\s+/g, "").trim();
		const nav = () => {
			const container = document.getElementById("nsk-left-panel-container");
			if (!container) return;
			for (const item of container.querySelectorAll("a, .nav-item, [data-to]")) {
				if (item.closest(".nsmax-shortcut") || item.matches(".nav-item") && item.querySelector("a")) continue;
				const name = NSMAX_CATEGORY_ICONS[textOf(item).toLowerCase()] || NSMAX_CATEGORY_ICONS[textOf(item)];
				if (name) swap(iconOf(item), name, "nav");
				else keep(iconOf(item));
			}
		};
		const card = () => {
			const card = document.querySelector("[data-nsmax-usercard]");
			if (!card) return;
			for (const link of card.querySelectorAll("a[href]:not([data-nsmax-stat] *)")) {
				if (textOf(link) || link.querySelector("img[src*=avatar], img.avatar-normal")) continue;
				const href = link.getAttribute("href") || "";
				const hint = `${href} ${link.title || ""} ${link.getAttribute("aria-label") || ""}`;
				const name = /board|attendance|签到/.test(hint) ? "attendance" : /setting|设置/.test(hint) ? "gear" : /logout|signout|退出/.test(hint) ? "logout" : /notification|通知/.test(hint) ? "bell" : /\/space\/|主页/.test(hint) ? "user" : "";
				if (name) swap(iconOf(link), name, "card");
			}
			const stat = card.querySelector("[data-nsmax-stat]");
			if (!stat) return;
			for (const item of stat.querySelectorAll(".stat-block > *, a")) {
				const label = textOf(item).replace(/\d+$/, "");
				const name = NSMAX_STAT_ICONS.find(([pattern]) => pattern.test(label))?.[1];
				if (name) swap(iconOf(item), name, "stat");
				else if (item.matches("a")) keep(iconOf(item));
			}
		};
		const header = () => {
			const toggle = document.querySelector("[data-nsmax-header-toggle]");
			// 站点的切换按钮本身就是一个裸图标（svg / img）时不换：换了会把按钮本身藏掉、在旁边留下一个点不了的图标。
			// 精简顶栏里它反正被脚本自己的深浅色按钮替代。
			if (toggle && !toggle.matches("svg, img, i")) swap(iconOf(toggle), "theme", "toggle");
			for (const search of document.querySelectorAll("[data-nsmax-header-search]:not(input), [data-nsmax-header-search-slot]:not(input)")) swap(Array.from(search.querySelectorAll("svg, img, i")).find((element) => !element.closest(".nsmax-icon")), "search", "search");
		};
		return {
			apply(region) {
				// 站点重新渲染时原图标被换掉：之前插入的线条图标跟着移除，再给新的原图标配上，不会重复。
				for (const [icon, svg] of swapped) if (!icon.isConnected) {
					svg.remove();
					swapped.delete(icon);
				}
				if (!region || region === "header") header();
				if (!region || region === "left") nav();
				if (!region || region === "right") card();
			},
			clear() {
				for (const [icon, svg] of swapped) {
					icon.removeAttribute("data-nsmax-icon-orig");
					svg.remove();
				}
				swapped.clear();
				document.querySelectorAll("[data-nsmax-icon-kept]").forEach((icon) => icon.removeAttribute("data-nsmax-icon-kept"));
			}
		};
	}
