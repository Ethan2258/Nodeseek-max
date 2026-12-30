	// 这些整理函数在每次扫描（页面有增删节点后）都会再跑一遍：只在值真的不同时才写 DOM。
	// 无条件写（哪怕写的是同一个值）也会产生 DOM 变动 → 观察器 → 再扫描 → 再写，形成循环：元素被反复替换，
	// 悬停闪烁、点击落空（个人空间「主题 / 回帖 / 收藏」切不动就是这样来的）。
	function nsmaxSetText(el, text) {
		if (el && el.textContent !== text) el.textContent = text;
	}
	// 脚本自己建的、只装一段字的元素（状态字、计数）换字：只改那个文字节点（characterData），不替换子节点。
	// textContent 赋值会删掉旧文字节点、插一个新的，页面观察器（只看增删节点）当成页面变了，100ms 后整页整理一轮；
	// 回复框标题栏的「已写 N 字」每按一个键换一次，打 60 个字要整页整理二十多轮（2026-11-27）。
	// 只给脚本自己的元素用：站点（Vue）管着的文字节点被这样改了，站点下次更新会直接写回去
	function nsmaxSetOwnText(el, text) {
		if (!el || el.textContent === text) return;
		const node = el.firstChild;
		// 换成空字时照旧清空子节点：留一个空文字节点的话 :empty 就不成立了
		if (text && node && node === el.lastChild && node.nodeType === 3) node.data = text;
		else el.textContent = text;
	}
	function nsmaxReducedMotion() {
		return !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
	}
	// 页面类型：主题 CSS 按 html[data-nsmax-page] 分页面排版；搜索、账簿这类结构和列表页相同的页面都算 list
	function nsmaxPageKind(path = location.pathname) {
		return /^\/post-\d+/.test(path) ? "post" : /^\/notifications?(?:\/|$)/.test(path) ? "notification" : /^\/space\//.test(path) ? "space" : /^\/setting(?:\/|$)/.test(path) ? "setting" : /^\/(?:new|edit)-discussion(?:\/|$)/.test(path) ? "new" : /^\/board(?:\/|$)/.test(path) ? "board" : /^\/fans(?:\/|$)/.test(path) || nsmaxIsFindUser(path) ? "fans" : /^\/(?:signIn|emailSignIn|smsSignIn|register)\.html$/.test(path) ? "auth" : /^\/lucky(?:\/|$)/.test(path) ? "lucky" : "list";
	}
	// 主题 CSS 按页面分块注入（2026-10-22）：构建时把编译后的样式拆成有序段（base + 各页面专属段，段序 = 原规则序），
	// 这里按当前页面只拼需要的段：别的页面的规则完全不参与解析，列表页 / 帖子页 / 通知页少解析 25%–50% 的 CSS，
	// 层叠结果和整份注入完全一样（段顺序不变，规则一条不少）。页面判定之外的兜底：认不出的页面只注入 base。
	// 自测 / 排查时在页面里设 window.__NSMAX_ALL_CSS = true（或 localStorage nsmax:all-css=1）注入全部段。
	function nsmaxThemeChunkKeys(kind = nsmaxPageKind()) {
		const keys = new Set(["base", "error", kind]);
		if (kind === "post" || kind === "new") keys.add("editor");
		// 首页、版块、搜索这几种纯列表页没有帖子正文、提醒卡片这些结构（body 段）
		if (kind !== "list" || !/^\/(?:page-\d+\/?|categories\/.*|search\/?)?$/.test(location.pathname)) keys.add("body");
		// 手机布局的规则只有粗指针设备用得上；手机版网页没有右栏。判断错了也没事，真用到时 nsmaxThemeRequire 补上
		if (matchMedia("(pointer: coarse)").matches || nsmaxTouchLayout()) keys.add("touch");
		if (!nsmaxTouchLayout()) keys.add("side");
		// 抽奖页里嵌了一块排行榜预览（.board .rank-row），这两块要一起给
		if (kind === "lucky") keys.add("board");
		if (kind === "list") {
			if (location.pathname === "/search") keys.add("search");
			if (/^\/(?:credit|stardust)(?:\/|$)/.test(location.pathname)) keys.add("credit");
			if (/^\/ruling(?:\/|$)/.test(location.pathname)) keys.add("ruling");
			if (/^\/progress(?:\/|$)/.test(location.pathname)) keys.add("progress");
		}
		try {
			// 自测 / 排查：地址上带 ?nsmax-all-css（或在页面里设 window.__NSMAX_ALL_CSS）时注入全部段
			if (unsafeWindow$1.__NSMAX_ALL_CSS || new URLSearchParams(location.search).has("nsmax-all-css") || localStorage.getItem("nsmax:all-css") === "1") for (const [name] of nsmax_theme_segments) for (const part of name.split("+")) keys.add(part);
		} catch {}
		return keys;
	}
	// 缓存挂在函数上：主题 CSS 在脚本一开始（applyModernThemeEarly）就要注入，那时运行时块里的 let / var 还没执行到，
	// 用模块级变量会撞上 TDZ。函数声明整体提升，属性挂在函数上最稳。
	function nsmaxThemeCss(kind) {
		if (nsmaxThemeCss.cache) return nsmaxThemeCss.cache;
		const keys = nsmaxThemeChunkKeys(kind);
		nsmaxThemeCss.cache = nsmaxThemeUnpack(keys);
		nsmaxThemeCss.keys = keys;
		return nsmaxThemeCss.cache;
	}
	// 把需要的段拼起来，还原构建时换成单字符的高频长串（见 build-sb.mjs 的 themeTokens）
	function nsmaxThemeUnpack(keys) {
		let css = "";
		for (const [name, text] of nsmax_theme_segments) {
			const hit = name.includes("+") ? (keys.has(name) || name.split("+").every((part) => keys.has(part))) : keys.has(name);
			if (hit) css += text;
		}
		return css.replace(/[`$|&§¶¤]/g, (token) => nsmax_theme_tokens[token]);
	}
	// 运行中才发现要用到的段（手机上遇到带右栏的网页、平板切到手机布局）：按原来的段序重新拼好写回去，层叠结果和一开始就注入一样
	function nsmaxThemeRequire(name) {
		const keys = nsmaxThemeCss.keys;
		if (!keys || keys.has(name)) return;
		keys.add(name);
		const css = nsmaxThemeCss.cache = nsmaxThemeUnpack(keys);
		if (nsmaxThemeCss.element?.isConnected) nsmaxThemeCss.element.textContent = css;
		else _css(css, true);
		if (name === "touch" && nsmaxEnsureOverlayCss.done && !nsmaxEnsureOverlayCss.withTouch) {
			nsmaxEnsureOverlayCss.withTouch = true;
			const extra = nsmaxThemeUnpack(new Set(["overlay+touch"]));
			if (extra) _css(extra, true);
		}
	}
	// 浮层样式（弹窗、用户卡、搜索面板、toast、图片预览……）按需注入：首帧只注入页面本体需要的段，
	// 主内容就绪后的空闲时段再补这段；用户提前交互（移动 / 按键 / 打开弹窗）时也会先补上，不会出现没样式的浮层。
	function nsmaxEnsureOverlayCss() {
		if (nsmaxEnsureOverlayCss.done) return;
		// 排查 / 测试用：?nsmax-no-overlay-css 完全不注入浮层段（连 toast / 预览打开前的显式补注入也不做）
		try { if (new URLSearchParams(location.search).has("nsmax-no-overlay-css")) return; } catch {}
		nsmaxEnsureOverlayCss.done = true;
		const withTouch = !!nsmaxThemeCss.keys?.has("touch");
		nsmaxEnsureOverlayCss.withTouch = withTouch;
		const css = nsmaxThemeUnpack(new Set(withTouch ? ["overlay", "overlay+touch"] : ["overlay"]));
		// 构建时已经短名化 / 压缩过，按「编译后样式」注入，跳过运行时再优化一遍
		if (css) _css(css, true);
	}
	// 「查找用户🔍」（/member?q=关键词，站点的 findUser 页，2026-11-08 从真站取的结构）：和关注 / 粉丝页是同一个 memberList 组件、同一种用户卡片，
	// 按关注页排。/member?t=名字 是另一回事（服务器直接跳到那人的主页，找不到就是「不存在该用户」），不算
	function nsmaxIsFindUser(path = location.pathname) {
		return path === "/member" && !new URLSearchParams(location.search).has("t");
	}
	function nsmaxIsMemberList(path = location.pathname) {
		return /^\/fans(?:\/|$)/.test(path) || nsmaxIsFindUser(path);
	}
	function nsmaxSetAttr(el, name, value = "") {
		if (el && el.getAttribute(name) !== value) el.setAttribute(name, value);
	}
	// 阅读限制：站点写数字（几级以上能看）或「私有」。标出来由样式画成「🔒 Lv1」「🔒 私有」（「私有」前面不加 Lv）
	function nsmaxMarkLockLevel(span, level) {
		if (!level || span.getAttribute("data-nsmax-lock-level") === level) return;
		const ranked = /^\d+$/.test(level);
		span.setAttribute("data-nsmax-lock-level", level);
		span.toggleAttribute("data-nsmax-lock-word", !ranked);
		span.title = ranked ? `等级 Lv${level} 及以上才能看` : level;
	}
	function nsmaxDropAttr(el, name) {
		if (el && el.hasAttribute(name)) el.removeAttribute(name);
	}
	function nsmaxHideEl(el) {
		if (el && !(el.style.getPropertyValue("display") === "none" && el.style.getPropertyPriority("display") === "important")) el.style.setProperty("display", "none", "important");
	}
	function nsmaxShowEl(el) {
		if (el && el.style.getPropertyValue("display")) el.style.removeProperty("display");
	}
	// 个人空间：这个人有没有写个人介绍（uid → true / false；接口没回来时没有这一项）；已经给某个 uid 露过「介绍」标签时记住，避免切到「主题」时标签先闪没再弹出
	const nsmaxSpaceIntro = new Map();
	const nsmaxSpaceIntroShown = new Set();
	// 个人空间资料卡的九格统计（uid → 接口读到的数字，见 nsmaxPrepareSpace）；已经在等接口的 uid
	const nsmaxSpaceStats = new Map();
	const nsmaxSpaceStatsWaiting = new Set();
	function nsmaxSpaceReadmeState(readme, hasIntro) {
		const text = (readme.textContent || "").trim();
		const hasWatermark = !!readme.querySelector("img[src*='logo'], img[src*='nodeseek'], svg");
		const hasMedia = !!readme.querySelector("img:not([src*='logo']):not([src*='nodeseek']), video, iframe, table, pre, hr");
		// 站点没写介绍时的占位：「没有找到readme」这类开头；只剩一个「NodeSeek」字样（水印）也算，但必须是整段——
		// 「NodeSeek 老用户……」是真写了介绍；接口已经说写了介绍时也不当占位（2026-11-28：以前这种介绍整个藏掉、跳到「主题」）
		const placeholder = /^(没有找到readme|暂无简介|暂无介绍)/i.test(text) || hasIntro !== true && /^NodeSeek$/i.test(text);
		const hasContent = !placeholder && (hasMedia || text.length > 0 && !(hasIntro !== true && hasWatermark && text.length < 20));
		return { text, placeholder, hasContent, hasMedia };
	}
	// 是不是自己的个人空间（没登录、或者站点配置还没出来时按「别人的」处理）
	function nsmaxIsOwnSpace() {
		const id = location.pathname.match(/^\/space\/(\d+)/)?.[1];
		const me = unsafeWindow$1.__config__?.user?.member_id;
		return !!id && me !== undefined && String(me) === id;
	}
	// 个人主页的资料：带上 readme=1（站点自己也这样请求），顺便知道这个人有没有写介绍，决定「介绍」标签显示与否；同一个人只请求一次。
	// 页面一开始解析就先发出去（见 nsmaxWatchSpace）：站点画出资料卡时多半已经回来了，「介绍」标签第一帧就是对的
	// （2026-10-23：以前等资料卡画出来才请求，回来后「介绍」标签藏起来，标签栏左移一截、下面换成「主题」，整块跳一下）
	function nsmaxSpaceInfo(uid) {
		if (!window.__nsmax_space_api_cache) window.__nsmax_space_api_cache = new Map();
		let reqPromise = window.__nsmax_space_api_cache.get(uid);
		if (reqPromise) return reqPromise;
		// 没取到（被拦、断网、接口报错）时给 null、不留缓存：以前当成「没写介绍」记下来，「介绍」标签就被藏掉了，同一页也不会再取
		reqPromise = nsmaxFetch("/api/account/getInfo/" + uid + "?readme=1", { headers: { "Accept": "application/json" } })
			.then(res => {
				if (!res.ok) throw new Error(String(res.status));
				return res.json();
			})
			.then(data => {
				if (!data || data.success === false) throw new Error("getInfo");
				return data.detail || data.data || {};
			})
			.catch(() => {
				if (window.__nsmax_space_api_cache.get(uid) === reqPromise) window.__nsmax_space_api_cache.delete(uid);
				return null;
			});
		window.__nsmax_space_api_cache.set(uid, reqPromise);
		reqPromise.then(info => {
			if (!info) return;
			nsmaxSpaceIntro.set(uid, typeof info?.readme === "string" ? info.readme.trim().length > 0 : false);
			nsmaxPrepareSpace();
			// 资料卡里的 Telegram 联系方式：接口返回的签名 / 简介里有就补一个和「私信」一样的按钮（放在它后面）
			try {
				const addTelegram = (contacts) => {
					const topRow = document.querySelector(".head-container > .nsmax-space-top");
					if (!topRow || !contacts?.length || topRow.querySelector(".nsmax-space-tg-btn")) return;
					const link = document.createElement("a");
					link.className = "btn nsmax-space-tg-btn";
					link.href = contacts[0].href;
					link.target = "_blank";
					link.rel = "noopener noreferrer";
					// 按钮上只写「TG」（2026-10-24：写全「Telegram」，和「私信」「关注」排在一排太挤），全名在悬停提示和读屏标签里
					link.textContent = "TG";
					link.setAttribute("aria-label", "Telegram");
					link.title = contacts[0].handle ? "Telegram：@" + contacts[0].handle : "在 Telegram 里打开";
					const pm = topRow.querySelector(":scope > a.btn");
					if (pm) pm.after(link); else topRow.append(link);
				};
				const contacts = nsmaxTelegramContacts(info?.signature || info?.sign || info?.signature_html || info?.bio || info?.readme || info?.intro || "");
				if (contacts.length) {
					nsmaxTelegramCache.set(uid, contacts);
					addTelegram(contacts);
				} else nsmaxLookupTelegram(uid).then(addTelegram);
			} catch (error) { nsmaxRecordError("space-telegram", error); }
		});
		return reqPromise;
	}
	// 整页里找某种标签中符合选择器的元素：先拿浏览器缓存着的同名标签集合，处理过的（skip 返回 true）直接跳过，剩下的才用 matches 判断。
	// 2026-10-23：页面一有变动，各模块就用一长串带层级的选择器在整页四千来个元素里查一遍（列表页一轮整理六成时间花在查找上）；
	// 结果一样，绝大多数元素只做一次「处理过没有」的判断
	// 整页查询一段一段查（2026-10-23）：好几段用逗号拼成一条的选择器，浏览器要拿页面上每个元素把每一段都试一遍（列表页四千个元素，
	// 十段的一条要 3.5ms，CPU 4 倍降速下）；拆开以后单个类名走浏览器的快路径。同一个元素命中好几段会被访问几次——用到的地方都可以重复执行
	function nsmaxQueryEach(selectors, visit, root = document) {
		for (const selector of selectors) for (const el of root.querySelectorAll(selector)) visit(el);
	}
	// 不影响页面显示的活放到浏览器空闲时做（最多等 2 秒）；同一件事已经排着的不重复排，几次扫描合成一次
	var nsmaxIdleJobs = new Set();
	function nsmaxWhenIdle(key, job) {
		if (nsmaxIdleJobs.has(key)) return;
		nsmaxIdleJobs.add(key);
		const run = () => {
			nsmaxIdleJobs.delete(key);
			try { job(); } catch (error) { nsmaxRecordError(key, error); }
		};
		if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 2000 });
		else setTimeout(run, 200);
	}
	function nsmaxEachTag(tag, selector, skip, visit) {
		for (const el of Array.from(document.getElementsByTagName(tag))) {
			if (skip && skip(el)) continue;
			if (selector && !el.matches(selector)) continue;
			visit(el);
		}
	}
	// 个人空间标签区局部整理（切换「介绍 / 主题 / 回帖 / 收藏」或翻页时只扫 .selector，不重跑整页 30 多个模块与资料卡头部）
	function nsmaxSyncSpaceSelector(selectorNav, targetHash) {
		if (!selectorNav) return;
		const uid = location.pathname.match(/\/space\/(\d+)/)?.[1] || "";
		const hasIntro = nsmaxSpaceIntro.get(uid);
		const switching = document.documentElement.hasAttribute("data-nsmax-space-switching");
		for (const readme of selectorNav.querySelectorAll(".readme")) {
			const { text, placeholder, hasContent, hasMedia } = nsmaxSpaceReadmeState(readme, hasIntro);
			// 明确写过介绍或正在切换标签加载介绍时，不把刚挂上的空 .readme 隐藏成 display:none，免得标签条底边敞口、内容到达后还要等下一轮才露出来
			const loadingEmpty = !hasContent && !placeholder && (hasIntro === true || switching);
			const isEmpty = !hasContent && !loadingEmpty;
			if (readme.hasAttribute("data-nsmax-empty-readme") !== isEmpty) readme.toggleAttribute("data-nsmax-empty-readme", isEmpty);
			// 加载中（还没有正文）的介绍：切换时只给这种卡片和清空的列表撑高度（见 design.css data-nsmax-space-switching）
			if (readme.hasAttribute("data-nsmax-readme-loading") !== loadingEmpty) readme.toggleAttribute("data-nsmax-readme-loading", loadingEmpty);
			if (isEmpty) nsmaxHideEl(readme);
			else nsmaxShowEl(readme);
			// 站点画出来的介绍就能说明写没写（写着「没有找到readme」= 没写；有正文或图片 = 写了），不用等接口：「介绍」标签第一帧就对
			if (uid && hasIntro === undefined && (placeholder || hasContent && (text.length >= 4 || hasMedia))) nsmaxSpaceIntro.set(uid, !placeholder);
		}
		for (const extraCard of selectorNav.querySelectorAll(".card-block")) nsmaxHideEl(extraCard);

		const hash = typeof targetHash === "string" ? targetHash : location.hash;
		const emptyLabel = /^#\/?comments/.test(hash) ? "还没有回帖" : /^#\/?collection/.test(hash) ? "还没有收藏" : "还没有发过主题";
		for (const list of selectorNav.querySelectorAll(".discussion-wrapper, .comments-list")) {
			if (list.getAttribute("data-nsmax-empty-label") !== emptyLabel) list.setAttribute("data-nsmax-empty-label", emptyLabel);
		}

		const settingBtn = selectorNav.querySelector(".nsmax-space-setting-btn");
		if (settingBtn) settingBtn.remove();

		const onGeneral = !hash || hash === "#" || /^#\/(?:general|info|profile)/.test(hash);
		const intro = nsmaxSpaceIntro.get(uid);
		// 写了介绍：显示；接口还没回来时在概况页（或这一页已经露过「介绍」标签）先留着，防止点「主题」瞬间把「介绍」闪掉导致标签左移；确定没写：不显示
		const showIntro = intro === true || intro === undefined && (onGeneral || !!uid && nsmaxSpaceIntroShown.has(uid));
		if (showIntro && uid) nsmaxSpaceIntroShown.add(uid);
		if (intro === false && uid) nsmaxSpaceIntroShown.delete(uid);

		const tabDefs = [
			{ key: "general", text: "介绍", href: "#/general", match: /概况|资料|介绍|general|info|profile/i, hidden: !showIntro },
			{ key: "discussions", text: "主题", href: "#/discussions", match: /主题|讨论|帖子|discussions/i },
			{ key: "comments", text: "回帖", href: "#/comments", match: /评论|回帖|回复|comments/i },
			// 收藏只有自己看得到：看别人的主页不放这个标签（点进去也是空的）
			{ key: "collections", text: "收藏", href: "#/collections", match: /收藏|collections|fav/i, hidden: !nsmaxIsOwnSpace() }
		];

		const existingTabs = Array.from(selectorNav.querySelectorAll(":scope > a.select-item"));
		const orderedTabs = [];
		for (const def of tabDefs) {
			let tab = existingTabs.find(t =>
				t.getAttribute("data-nsmax-tab") === def.key ||
				def.match.test(t.textContent.trim()) ||
				(t.getAttribute("href") || "").includes(def.key)
			);
			if (!tab) {
				if (def.hidden) continue;
				tab = document.createElement("a");
				tab.className = "select-item";
				selectorNav.append(tab);
				existingTabs.push(tab);
			}
			nsmaxSetText(tab, def.text);
			// 概况标签保留站点原来的地址（真站是 #/general，个别页面是 #/info）
			if (def.key !== "general" || !/^#\/(?:general|info|profile)/.test(tab.getAttribute("href") || "")) nsmaxSetAttr(tab, "href", def.href);
			nsmaxSetAttr(tab, "data-nsmax-tab", def.key);
			if (def.hidden) {
				nsmaxHideEl(tab);
				nsmaxSetAttr(tab, "hidden");
				for (const name of ["active", "router-link-active", "router-link-exact-active"]) if (tab.classList.contains(name)) tab.classList.remove(name);
				continue;
			}
			nsmaxDropAttr(tab, "hidden");
			nsmaxShowEl(tab);
			orderedTabs.push(tab);
		}

		// 将可见 Tab 固定排在 selector 最前部，绝不混入列表项之中（顺序已经对了就不动，移动节点也算 DOM 变动）
		const firstNonTab = Array.from(selectorNav.children).find(c => !c.matches("a.select-item"));
		const inOrder = orderedTabs.every((tab, i) => tab.parentElement === selectorNav && (i === 0 || orderedTabs[i - 1].nextElementSibling === tab))
			&& (!firstNonTab || !orderedTabs.length || orderedTabs[orderedTabs.length - 1].nextElementSibling === firstNonTab || !!(orderedTabs[orderedTabs.length - 1].compareDocumentPosition(firstNonTab) & Node.DOCUMENT_POSITION_FOLLOWING));
		if (!inOrder) for (const tab of orderedTabs) {
			if (firstNonTab) selectorNav.insertBefore(tab, firstNonTab);
			else selectorNav.append(tab);
		}

		const syncActiveTabs = (activeHash) => {
			const h = typeof activeHash === "string" ? activeHash : location.hash;
			const general = !h || h === "#" || /^#\/(?:general|info|profile)/.test(h);
			const introShown = orderedTabs.some((tab) => tab.getAttribute("data-nsmax-tab") === "general");
			for (const tab of orderedTabs) {
				const key = tab.getAttribute("data-nsmax-tab");
				let isActive = false;
				if (key === "general" && general) isActive = true;
				else if (key === "discussions" && (/discussions|posts/.test(h) || general && !introShown)) isActive = true;
				else if (key === "comments" && /comments/.test(h)) isActive = true;
				else if (key === "collections" && /collections|fav/.test(h)) isActive = true;
				if (tab.classList.contains("active") !== isActive) tab.classList.toggle("active", isActive);
				if (tab.classList.contains("router-link-active") !== isActive) tab.classList.toggle("router-link-active", isActive);
			}
		};

		for (const tab of orderedTabs) {
			if (!tab.hasAttribute("data-nsmax-bound")) {
				tab.setAttribute("data-nsmax-bound", "true");
				tab.addEventListener("click", (event) => {
					const h = tab.getAttribute("href");
					if (!h || !h.startsWith("#")) return;
					// 不强改 location.hash 也不在 click 里同步重跑整页整理：原生 <a> 和 Vue Router 自己切路由，这里只立刻更新高亮态（<1ms）
					if (!event.defaultPrevented) syncActiveTabs(h);
				});
			}
		}

		// 停在概况页、但确定这个人没写介绍：换到「主题」（替换当前历史记录，返回键不会又回到空的概况页）
		if (onGeneral && intro === false) location.replace("#/discussions");
		syncActiveTabs(hash);

		// 只更新 .selector 里的等级锁、回帖摘要标记和页码，不扫整页（页头、侧栏、页脚、编辑器等都不碰）
		for (const use of selectorNav.querySelectorAll('.discussion-wrapper .discussion-item span > svg > use[href="#lock"]')) {
			const span = use.parentElement?.parentElement, link = span?.parentElement;
			if (!link || link.tagName !== "A" || span.className) continue;
			nsmaxFlag(span, "data-nsmax-lock", true);
			const level = (span.textContent || "").trim();
			nsmaxMarkLockLevel(span, level);
			if (link.firstElementChild !== span) link.prepend(span);
		}
		for (const a of selectorNav.querySelectorAll(".discussion-wrapper > a")) nsmaxFlag(a, "data-nsmax-excerpt", !!a.querySelector(":scope > p"));
		nsmaxTagUntitled(selectorNav);
		for (const item of selectorNav.querySelectorAll(".discussion-wrapper .discussion-item")) {
			const next = item.nextElementSibling;
			nsmaxFlag(item, "data-nsmax-has-excerpt", !!next && next.matches("a") && !!next.querySelector(":scope > p"));
		}
		for (const pager of selectorNav.querySelectorAll(".nsk-pager")) {
			const box = pager.parentElement;
			if (box && !box.matches("body, #nsk-body, #nsk-body-left, .post-list-controler, .comment-container, .selector, .nsk-post-wrapper, .credit-table > div")) {
				nsmaxFlag(box, "data-nsmax-pagerbox", true, pager.matches(".pager-top, .post-top-pager") ? "top" : "bottom");
			}
		}
		for (const box of selectorNav.querySelectorAll("[data-nsmax-pagerbox]")) if (!box.querySelector(":scope > .nsk-pager")) nsmaxDropAttr(box, "data-nsmax-pagerbox");
		nsmaxTidyPagers(selectorNav);
		nsmaxApplyChineseTimes();
		nsmaxWrapCodeBlocks(null, selectorNav);
	}
	function nsmaxPrepareSpace() {
		if (!/^\/space\/\d+/.test(location.pathname)) return;
		nsmaxSpaceSkeleton();
		// 资料卡里那一组统计由下面的 renderStatsAndProgress 管，这里只标记原站其余位置的过时统计
		if (document.getElementsByClassName("card-item").length) {
			for (const item of document.querySelectorAll(".card-block > .card-item")) {
				if (item.closest(".head-container")) continue;
				const obsolete = !item.textContent.trim() || /加入天数|注册天数|信用分|信任分/.test(item.textContent);
				if (item.hasAttribute("data-nsmax-obsolete-stat") !== obsolete) item.toggleAttribute("data-nsmax-obsolete-stat", obsolete);
			}
		}
		const head = document.querySelector(".head-container"), stats = document.querySelector(".card-block");
		if (!head) {
			const selectorNav = document.querySelector(".selector");
			if (selectorNav) nsmaxSyncSpaceSelector(selectorNav);
			return;
		}

		// 彻底清除任何在线或最后在线状态元素
		for (const bad of head.querySelectorAll(".nsmax-space-online, .nsmax-space-last, .nsmax-online-dot")) bad.remove();

		const uid = location.pathname.match(/\/space\/(\d+)/)?.[1] || "";
		let topRow = head.querySelector(":scope > .nsmax-space-top");
		if (!topRow) {
			topRow = document.createElement("div");
			topRow.className = "nsmax-space-top";
			const avatar = head.querySelector("img");
			const nameEl = head.querySelector("h1, .username");
			const descEl = head.querySelector("p");
			const pmBtn = head.querySelector("a.btn, button.btn");

			const identity = document.createElement("div");
			identity.className = "nsmax-space-identity";

			const titleRow = document.createElement("div");
			titleRow.className = "nsmax-space-title-row";
			if (nameEl) titleRow.append(nameEl);

			const meta = document.createElement("div");
			meta.className = "nsmax-space-meta";
			const uidSpan = document.createElement("span");
			uidSpan.className = "nsmax-space-uid";
			uidSpan.textContent = `UID ${uid}`;
			const joinSpan = document.createElement("span");
			joinSpan.className = "nsmax-space-join";

			let daysMatch;
			if (stats) {
				for (const item of stats.querySelectorAll(".card-item")) {
					if (/加入|注册/.test(item.textContent)) {
						const num = item.textContent.match(/\d+/)?.[0];
						if (num) daysMatch = Number(num);
					}
				}
			}
			if (daysMatch) {
				const date = new Date(Date.now() - daysMatch * 864e5);
				joinSpan.textContent = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")} 加入`;
			} else {
				// 站点这一页没写加入天数：先不写，下面接口的注册时间到了再补上（以前写「近期加入」，
				// 而补日期时又只认「不含『加入』」的空格子，论坛最早的那批账号也一直显示「近期加入」）
				joinSpan.hidden = true;
			}

			// 严格仅展示 UID 与加入时间，绝不显示在线或最后在线状态
			meta.append(uidSpan, joinSpan);
			identity.append(titleRow, meta);

			const rawDesc = descEl?.textContent.trim() || "";
			if (rawDesc && rawDesc !== "一句话介绍自己" && !/最后在线/.test(rawDesc)) {
				const bio = document.createElement("div");
				bio.className = "nsmax-space-bio";
				bio.textContent = rawDesc;
				identity.append(bio);
			}

			if (avatar) topRow.append(avatar);
			topRow.append(identity);
			if (pmBtn) topRow.append(pmBtn);
			if (descEl) descEl.remove();
			head.prepend(topRow);
		}

		// 确保顶栏中拥有固定的 card-block 统计容器
		let headStats = head.querySelector(":scope > .card-block");
		const origStats = document.querySelector(".selector .card-block, .selector-right-side .card-block");
		if (origStats && !headStats) {
			headStats = origStats.cloneNode(true);
			head.append(headStats);
		}
		if (!headStats) {
			headStats = document.createElement("div");
			headStats.className = "card-block";
			head.append(headStats);
		}
		for (const extraCard of document.querySelectorAll(".selector .card-block, .selector-right-side .card-block")) nsmaxHideEl(extraCard);

		// 统计照 sb.sb 个人页 .user-stats（三列、标签在上数字在下，上面一条细线，2026-10-24）：
		// 关注 粉丝 鸡腿 / 星辰 主题 回帖 / 收藏 等级 注册天数。站点页面上有的四个（等级、鸡腿、主题、回帖）第一帧就写上，
		// 别的先「—」、接口回来补齐（九格一开始就排好，不跳）。主题、回帖点了进下面的标签；自己的主页里关注 / 粉丝进站点的关注页，
		// 鸡腿进账簿，星辰进星辰明细，等级进等级进度（这几页站点只给看自己的）。以前只有等级、鸡腿、主题、回帖四格居中排
		const self = nsmaxIsOwnSpace();
		const renderStatsAndProgress = (info) => {
			if (!headStats) return;
			const levelVal = info.rank !== undefined && Number.isFinite(Number(info.rank)) ? Number(info.rank) : 1;
			const value = (v) => v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? "—" : String(Number(v));
			const created = Date.parse(info.created_at || "");
			const days = info.days ?? (Number.isFinite(created) ? Math.max(0, Math.floor((Date.now() - created) / 864e5)) : undefined);
			const activityOn = nsmaxActivityOn();
			// 主题、回帖下面一行小字写日均（按注册天数折算，不满 1 天按 1 天），功能关了不写
			const span = Number.isFinite(Number(days)) ? Math.max(1, Number(days)) : NaN;
			const daily = (total, unit) => activityOn && Number.isFinite(span) && value(total) !== "—" ? `日均 ${nsmaxRateText(Number(total) / span)} ${unit}` : "";
			const cells = [
				["关注", value(info.follows), self ? "/fans?type=follow" : ""],
				["粉丝", value(info.fans), self ? "/fans?type=fans" : ""],
				["鸡腿", value(info.coin), self ? "/credit" : ""],
				["星辰", value(info.stardust), self ? "/stardust/list" : ""],
				["主题", value(info.nPost), "#/discussions", daily(info.nPost, "帖")],
				["回帖", value(info.nComment), "#/comments", daily(info.nComment, "条")],
				["收藏", value(info.collectionCount), self ? "#/collections" : ""],
				["等级", info.rank !== undefined ? `Lv.${value(info.rank)}` : "—", self ? "/progress" : ""],
				["注册天数", value(days), ""]
			];
			const signature = cells.map((cell) => cell.join("|")).join("\n");
			const headSig = `${signature}\n#${levelVal}|${info.coin ?? ""}|${days ?? ""}|${activityOn ? 1 : 0}`;
			if (head.dataset.nsmaxHeadSig === headSig && head.querySelector(":scope > .nsmax-space-progress")) return;
			head.dataset.nsmaxHeadSig = headSig;
			nsmaxDropAttr(headStats, "style");
			nsmaxSetAttr(headStats, "data-nsmax-user-stats");
			if (headStats.getAttribute("data-nsmax-sig") !== signature) {
				headStats.setAttribute("data-nsmax-sig", signature);
				headStats.replaceChildren(...cells.map(([label, text, href, rate]) => {
					const cell = document.createElement(href ? "a" : "div");
					cell.className = "nsmax-user-stat";
					if (href) cell.href = href;
					const name = document.createElement("span");
					name.className = "nsmax-user-stat-label";
					name.textContent = label;
					const number = document.createElement("span");
					number.className = "nsmax-user-stat-value";
					number.textContent = text;
					cell.append(name, number);
					if (rate) {
						const line = document.createElement("span");
						line.className = "nsmax-user-stat-rate";
						line.textContent = rate;
						cell.append(line);
					}
					return cell;
				}));
			}

			// 渲染等级进度条
			let progress = head.querySelector(":scope > .nsmax-space-progress");
			if (!progress) {
				progress = document.createElement("div");
				progress.className = "nsmax-space-progress";
				progress.innerHTML = '<span class="nsmax-space-progress-level"></span><strong class="nsmax-space-progress-percent"></strong><span class="nsmax-space-progress-next"></span><i><b></b></i>';
				head.append(progress);
			}
			const titles = {
				0: ["初来乍到", "初露锋芒"],
				1: ["初露锋芒", "小有收获"],
				2: ["小有收获", "渐入佳境"],
				3: ["渐入佳境", "小有成就"],
				4: ["小有成就", "经常露面"],
				5: ["经常露面", "登峰造极"],
				6: ["登峰造极", "已达最高等级"]
			};
			// sb.sb .points-progress-end：等宽的「Lv.N」+ 加粗称号
			const setLevelLabel = (n, title) => {
				const levelEl = progress.querySelector(".nsmax-space-progress-level");
				if (levelEl.querySelector(".nsmax-level-n") && levelEl.textContent === `Lv.${n} ${title}`) return;
				const num = document.createElement("span");
				num.className = "nsmax-level-n";
				num.textContent = `Lv.${n}`;
				const name = document.createElement("b");
				name.textContent = title;
				levelEl.replaceChildren(num, " ", name);
			};
			// 名字后面的等级徽章（sb.sb 个人页名字后面的身份标签位置）
			const titleRow = head.querySelector(".nsmax-space-title-row");
			if (titleRow) {
				let badge = titleRow.querySelector(".nsmax-space-vip");
				if (!badge) {
					badge = document.createElement("span");
					badge.className = "nsmax-space-vip";
					titleRow.append(badge);
				}
				nsmaxApplyLevel(badge, levelVal);
				// 等级徽章后面是活跃度标签（悬停看日均和档位说明）
				nsmaxRenderActivity(titleRow, { ...info, days });
			}
			const setBar = (width) => {
				const bar = progress.querySelector(":scope > i > b");
				if (bar && bar.style.width !== width) bar.style.width = width;
			};
			if (levelVal >= 6) {
				nsmaxSetAttr(progress, "data-nsmax-level-max");
				if (!progress.classList.contains("nsmax-space-progress-max")) progress.classList.add("nsmax-space-progress-max");
				setLevelLabel(6, "登峰造极");
				nsmaxSetText(progress.querySelector(".nsmax-space-progress-percent"), "MAX");
				nsmaxSetText(progress.querySelector(".nsmax-space-progress-next"), "已达最高等级");
				setBar("100%");

			} else {
				nsmaxDropAttr(progress, "data-nsmax-level-max");
				if (progress.classList.contains("nsmax-space-progress-max")) progress.classList.remove("nsmax-space-progress-max");
				const cur = titles[levelVal]?.[0] || "当前等级";
				const nxt = titles[levelVal]?.[1] || "下一等级";
				// 真实进度（2026-10-24，以前按等级凑的 等级 × 10%）：站点的等级按鸡腿算，Lv.n 要 n² × 100 个（站点 /progress 同一个算法）；
				// 右边照 sb.sb 写「Lv.N+1 称号 还差 X」
				const coin = Number(info.coin);
				const min = levelVal * levelVal * 100, max = (levelVal + 1) * (levelVal + 1) * 100;
				const known = info.coin !== undefined && Number.isFinite(coin);
				const percent = known ? Math.max(0, Math.min(100, Math.floor((coin - min) / (max - min) * 100))) : 0;
				setLevelLabel(levelVal, cur);
				nsmaxSetText(progress.querySelector(".nsmax-space-progress-percent"), known ? `${percent}%` : "—");
				nsmaxSetText(progress.querySelector(".nsmax-space-progress-next"), `Lv.${levelVal + 1} ${nxt}${known ? ` 还差 ${Math.max(0, max - coin)}` : ""}`);
				setBar(`${percent}%`);
			}
		};

		// 1. 从已有 DOM 中读取统计数字（站点的概况页有加入天数、等级、鸡腿、主题帖、评论数；资料卡里的已经换成九格，从站点原来那组读）
		let parsedLevel, parsedCoin, parsedPost, parsedComment, parsedDays;
		const parseSource = origStats || headStats || stats;
		if (parseSource) {
			for (const item of parseSource.querySelectorAll(".card-item")) {
				const t = item.textContent.trim();
				if (/加入|注册/.test(t)) {
					const m = t.match(/\d+/);
					if (m) parsedDays = Number(m[0]);
				} else if (/等级/.test(t)) {
					const m = t.match(/\d+/);
					if (m) parsedLevel = Number(m[0]);
				} else if (/鸡腿/.test(t)) {
					const m = t.match(/\d+/);
					if (m) parsedCoin = Number(m[0]);
				} else if (/主题/.test(t)) {
					const m = t.match(/\d+/);
					if (m) parsedPost = Number(m[0]);
				} else if (/评论|回帖/.test(t)) {
					const m = t.match(/\d+/);
					if (m) parsedComment = Number(m[0]);
				}
			}
		}
		// 页面上的数字和接口的数字记在一处（这个人的九格）：页面上有的（等级、鸡腿、主题、回帖、注册天数）用页面上的，
		// 接口补页面上没有的（关注、粉丝、星辰、收藏）。站点换标签时会把概况那组统计拿掉，记下来的照样能画
		const known = nsmaxSpaceStats.get(uid) || {};
		for (const [key, value] of [["rank", parsedLevel], ["coin", parsedCoin], ["nPost", parsedPost], ["nComment", parsedComment], ["days", parsedDays]]) {
			if (value !== undefined) known[key] = value;
		}
		if (uid && Object.keys(known).length) nsmaxSpaceStats.set(uid, known);
		if (Object.keys(known).length) renderStatsAndProgress(known);

		// 2. 通过 API 保证异步获取完整数据（支持直达非概况页面），见 nsmaxSpaceInfo
		const reqPromise = uid ? nsmaxSpaceInfo(uid) : null;
		if (uid && !nsmaxSpaceStatsWaiting.has(uid)) {
			nsmaxSpaceStatsWaiting.add(uid);
			reqPromise.then(info => {
				if (!info || typeof info !== "object" || Array.isArray(info)) return;
				const entry = nsmaxSpaceStats.get(uid) || {};
				for (const key of ["rank", "coin", "stardust", "nPost", "nComment", "follows", "fans", "collectionCount", "created_at"]) {
					if (entry[key] === undefined && info[key] !== undefined && info[key] !== null && info[key] !== "") entry[key] = info[key];
				}
				nsmaxSpaceStats.set(uid, entry);
				nsmaxPrepareSpace();
			});
		}
		// 加入日期：站点页面上没有时（上面先藏着），用接口的注册时间补上
		const joinEl = head.querySelector(".nsmax-space-join");
		if (uid && reqPromise && joinEl?.hidden && !joinEl.hasAttribute("data-nsmax-waiting")) {
			joinEl.setAttribute("data-nsmax-waiting", "");
			reqPromise.then(info => {
				const created = Date.parse(info?.created_at || "");
				if (!joinEl.isConnected || !Number.isFinite(created)) return;
				const d = new Date(created);
				joinEl.textContent = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} 加入`;
				joinEl.hidden = false;
			});
		}

		// 空间页标签（sb.sb .profile-toolbar）：【介绍】【主题】【回帖】【收藏】，置于列表卡片顶部
		const selectorNav = document.querySelector(".selector");
		if (selectorNav) nsmaxSyncSpaceSelector(selectorNav);
	}
	// 整理过、内容（按钮和上面的数字）没变的菜单不再动（2026-10-25）：以前解析阶段每一步、之后每轮整理都把每一层的每个按钮
	// 重写一遍属性和行内样式，写的值一样也算一次改动，浏览器每次都要重算这些按钮的样式。点赞数变了文字跟着变，照样会重新整理
	var nsmaxCleanedMenus = new WeakMap();
	// 每个按钮上次认出来的名字。「引用」「回复」「编辑」站点不写 title，是脚本补的；菜单换了数据，站点接着用同一个按钮、只换图标和字，
	// 补上的 title 还是旧的，不能当真：以前自己的楼层因此写着「回复」、别人的写着「编辑」，刷新也不恢复（2026-12-28）
	var nsmaxActionLabels = new WeakMap();
	var nsmaxPinMenus = new WeakMap();
	var nsmaxPinKeys = new WeakSet();
	function nsmaxCleanPostActions(onlyMenu) {
		const names = { "good-one": ["点赞","thumbup"], "chicken-leg": ["加鸡腿","drumstick"], "bad-one": ["反对","thumbdown"], "quote": ["引用","quote"], "back": ["回复","reply"], "edit": ["编辑","edit"], "pin": ["置顶","pin"], "unpin": ["取消置顶","unpin"] };
		const signatureOf = menu => menu.childElementCount + "|" + menu.textContent + "|" + Array.from(menu.querySelectorAll("svg[title]"), svg => svg.getAttribute("title")).join("|");
		const menus = onlyMenu?.nodeType === 1 && onlyMenu.matches(".comment-menu") ? [onlyMenu] : document.querySelectorAll(".comment-menu");
		for (const menu of menus) {
			if (nsmaxCleanedMenus.get(menu) === signatureOf(menu)) continue;
			const seen = new Set();
			for (const action of Array.from(menu.querySelectorAll(":scope > .menu-item"))) {
				const href = action.querySelector("svg use")?.getAttribute("href")?.slice(1);
				const texts = Array.from(action.querySelectorAll("span"), span => span.textContent.trim());
				// 原站把置顶标题放在 SVG 上，外层没有 title；状态更新优先读原生 SVG 标题，避免补出的旧文字卡住取消状态。
				const pinText = [...Array.from(action.querySelectorAll("svg[title]"), svg => svg.getAttribute("title").trim()), ...texts].find(text => /^(?:取消)?置顶(?:评论)?$/.test(text));
				const known = nsmaxActionLabels.get(action), title = action.title === known ? "" : action.title;
				const rawLabel = pinText || title || texts.find(text => /^(点赞|加鸡腿|反对|收藏|引用|回复|编辑)$/.test(text)) || names[href]?.[0] || known;
				const label = /^(?:取消)?置顶评论$/.test(rawLabel || "") ? rawLabel.replace(/评论$/, "") : rawLabel;
				const icon = ({ "点赞":"thumbup","加鸡腿":"drumstick","反对":"thumbdown","收藏":"star","引用":"quote","回复":"reply","编辑":"edit","置顶":"pin","取消置顶":"unpin" })[label];
				if (!icon) continue;
				if (seen.has(icon)) { action.remove(); continue; }
				seen.add(icon);
				nsmaxSetAttr(action, "data-nsmax-action", icon);
				if (icon === "pin" || icon === "unpin") {
					nsmaxSetAttr(action, "title", label);
					nsmaxSetAttr(action, "aria-label", label + "评论");
					if (!action.matches("button,a[href],input")) {
						if (!action.hasAttribute("role")) action.setAttribute("role", "button");
						if (!action.hasAttribute("tabindex")) action.tabIndex = 0;
						if (!nsmaxPinKeys.has(action)) {
							nsmaxPinKeys.add(action);
							action.addEventListener("keydown", event => { if (!event.defaultPrevented && !event.repeat && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); action.click(); } });
						}
					}
					if (!nsmaxPinMenus.has(menu)) {
						const observer = new MutationObserver(() => { if (!menu.isConnected) { observer.disconnect(); return; } nsmaxCleanPostActions(menu); nsmaxMarkPinnedReplies(); });
						observer.observe(menu, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["title"] });
						nsmaxPinMenus.set(menu, observer);
					}
				} else {
					if (!title) nsmaxSetAttr(action, "title", label);
					if (!action.hasAttribute("aria-label") || action.getAttribute("aria-label") === known) nsmaxSetAttr(action, "aria-label", label);
					nsmaxActionLabels.set(action, label);
				}
				for (const svg of action.querySelectorAll(":scope > svg")) { nsmaxSetAttr(svg, "data-nsmax-action-original"); nsmaxHideEl(svg); }
				for (const span of action.querySelectorAll(":scope > span")) {
					const text = span.textContent.trim();
					if (/^[\d.,]+(?:[kKwW万千])?$/.test(text)) { nsmaxSetAttr(span, "data-nsmax-action-count"); span.toggleAttribute("hidden", /^0+(?:\.0+)?$/.test(text.replace(/[kKwW万千]/gi, ""))); }
					else nsmaxSetAttr(span, "data-nsmax-action-label");
				}
				// 有数字（点赞 1）的按钮：楼中楼里平时操作字调淡，带数字的照常显示（见主题「楼中楼样式细调」）
				nsmaxFlag(action, "data-nsmax-counted", !!action.querySelector(":scope > span[data-nsmax-action-count]:not([hidden])"));
			}
			nsmaxCleanedMenus.set(menu, signatureOf(menu));
		}
	}
	// 投票 / 抽奖帖（2026-10-17，照 sb.sb .topic-badge.poll-badge / .lottery-badge、.poll-widget、.lottery-widget）。
	// 站点列表里不标哪些帖子有投票、抽奖：按标题里的字认；打开过的帖子里确认有投票（.vote-panel）或开奖链接（/lucky?post=…）的
	// 记在本机（最多 2000 篇；2026-11-28 以前 400 篇、和投票共用，挤掉的抽奖帖在「抽奖」页里就成了「不是」），列表里也带上小标
	var NSMAX_SPECIAL_KEY = "nsmax:special-posts";
	var nsmaxSpecialPosts;
	function nsmaxSpecialPostMap() {
		if (nsmaxSpecialPosts) return nsmaxSpecialPosts;
		nsmaxSpecialPosts = new Map();
		try {
			for (const [id, kinds] of Object.entries(JSON.parse(localStorage.getItem(NSMAX_SPECIAL_KEY) || "{}"))) if (typeof kinds === "string") nsmaxSpecialPosts.set(id, kinds);
		} catch {}
		return nsmaxSpecialPosts;
	}
	function nsmaxRememberSpecialPost(id, kinds) {
		if (!kinds.length) return;
		const map = nsmaxSpecialPostMap();
		const value = [...new Set([...(map.get(id) || "").split(",").filter(Boolean), ...kinds])].sort().join(",");
		if (map.get(id) === value) return;
		map.delete(id);
		map.set(id, value);
		nsmaxTrimSpecialPosts(map);
		try { localStorage.setItem(NSMAX_SPECIAL_KEY, JSON.stringify(Object.fromEntries(map))); } catch {}
	}
	// 按文字认的抽奖帖（"lottery,text"，见 nsmaxIsTextLottery）这次再看已经不算了：撤掉。keepLottery：这次是按开奖链接认的，只去掉 "text"
	function nsmaxDropTextLottery(id, keepLottery = false) {
		const map = nsmaxSpecialPostMap();
		const kinds = (map.get(id) || "").split(",").filter(Boolean);
		if (!kinds.includes("text")) return;
		const value = kinds.filter((kind) => kind !== "text" && (keepLottery || kind !== "lottery")).join(",");
		if (value) map.set(id, value);
		else map.delete(id);
		try { localStorage.setItem(NSMAX_SPECIAL_KEY, JSON.stringify(Object.fromEntries(map))); } catch {}
	}
	// 超过上限时先挤掉只有投票的，再挤掉已经结束的抽奖，最后才是还在进行的抽奖（各自从最早记下的开始）
	function nsmaxTrimSpecialPosts(map, limit = 2000) {
		if (map.size <= limit) return;
		const ended = nsmaxLotteryEnded(), times = nsmaxLotteryTimes(), now = Date.now();
		const rank = (id, kinds) => !kinds.split(",").includes("lottery") ? 0 : ended.has(id) || (times.get(id) || Infinity) <= now ? 1 : 2;
		for (const level of [0, 1, 2]) {
			for (const [id, kinds] of map) {
				if (map.size <= limit) return;
				if (rank(id, kinds) === level) map.delete(id);
			}
		}
	}
	function nsmaxTopicBadge(title, link, className, text, on) {
		// 标题下面只有几个子元素，直接翻一遍（列表一页 95 个标题、每次扫描都要找，以前每个都走一遍选择器）
		let badge = null;
		for (const child of title.children) if (child.classList.contains(className)) { badge = child; break; }
		if (on && !badge) {
			badge = document.createElement("span");
			badge.className = className;
			badge.textContent = text;
			link.before(badge);
		} else if (!on && badge) badge.remove();
		return on ? badge : null;
	}
	// 抽奖帖怎么认（只要帖子主帖或指向本帖的评论里有 /lucky?… 开奖链接，就是抽奖帖，不看标题是否含「抽奖」）：
	// 1. 打开过的帖子 / 悬停预览：主帖或本帖评论里有开奖链接（/lucky?…，含纯文字与 /jump 包装）就算；
	// 2. 普通列表页：页面加载完、不滚动时在后台低优先级依次检查未查过的帖子（标题带抽奖/送东西特征的优先），单次请求同时读取主帖与首屏评论；
	//    查过的记在本机（nsmax:special-checked，是、不是都记）。被限流（429/503）时后台先停 30 秒（接连碰到再加长），停完接着查；
	// 3. 已结束：到了开奖时间，或者楼主自己标了结束——标题里写了「已结束 / 已开奖 / 【结束】」这类，或者主帖正文里写了
	//    「已结束 / 已开奖 / 恭喜……中奖」这类（查帖、打开帖子时看；还没结束的抽奖帖过 30 分钟以上再查一次，楼主后来改的也能跟上）。
	//    楼主提前开了奖、正文里写了的，不用等到开奖时间；正文里说的是上一期（「上期已开奖，本期继续」）、
	//    「名额已抽完会补抽」、标题里的「抽奖结束时间周五」这类不算（2026-11-28）
	var NSMAX_SPECIAL_CHECKED_KEY = "nsmax:special-checked";
	// 「抽奖结束时间周五」「活动结束后统一发货」是在说规则，不算
	// 「报名已截止，周五开奖」也不算
	var NSMAX_LOTTERY_ENDED_TITLE = /已结束|已开奖|已抽奖|已抽完|(?:^|[^名])已截止|已完结|已兑奖|已发奖|(?:开奖|抽奖|活动)结束(?!时间|后|前|日期|于|在|再|为止|[:：])|[【\[（(]\s*(?:结束|完结|已结|结)\s*[】\]）)]/;
	// 「恭喜……中奖」中间要有人（恭喜 @a @b 中奖）；开奖前写在规则里的「恭喜中奖的朋友请私信」「恭喜你中奖」不算
	var NSMAX_LOTTERY_ENDED_TEXT = /(?:^|[^果若])已结束|已开奖|已抽奖|已抽完(?![^，。！？!?；;]{0,6}补)|(?:^|[^名])已截止|已兑奖|已发奖|恭喜(?![你您]?中奖)[^。！？!?；;]{1,30}?中奖(?![的者])/;
	// 说的是上一期、上一轮的（「上期已开奖，恭喜 @abc 中奖。本期……」「恭喜上一期 @abc 中奖，本期继续」）：这一句去掉再看——
	// 到句号、或者说到「本期 / 这期 / 本次」为止。「提前一波」「当前一批」「目前」「之前」里的「前」不算（不用后行断言：前一个字一起匹配进第 1 组，替换时放回去）
	var NSMAX_LOTTERY_PAST_ROUND = /(^|[^提当目之眼])(?:上|前)(?:一|几|两)?(?:期|轮|次|波|弹|批|场)[^。！？!?；;\n]{0,40}?(?=本期|这期|这一期|本轮|这轮|这次|本次|[。！？!?；;\n]|$)/g;
	function nsmaxLotteryTitleEnded(title) {
		return NSMAX_LOTTERY_ENDED_TITLE.test(String(title || "").replace(NSMAX_LOTTERY_PAST_ROUND, "$1"));
	}
	var NSMAX_LOTTERY_ENDED_KEY = "nsmax:lottery-ended";
	var nsmaxLotteryEndedMap;
	function nsmaxLotteryEnded() {
		if (nsmaxLotteryEndedMap) return nsmaxLotteryEndedMap;
		nsmaxLotteryEndedMap = new Set();
		try {
			for (const id of JSON.parse(localStorage.getItem(NSMAX_LOTTERY_ENDED_KEY) || "[]")) if (typeof id === "string") nsmaxLotteryEndedMap.add(id);
		} catch {}
		return nsmaxLotteryEndedMap;
	}
	function nsmaxRememberLotteryEnded(id, ended) {
		const set = nsmaxLotteryEnded();
		if (!id || set.has(id) === ended) return;
		// 先并上别的标签页刚写进去的（整份同步，不并的话两边同时写会互相盖掉）
		try { for (const other of JSON.parse(localStorage.getItem(NSMAX_LOTTERY_ENDED_KEY) || "[]")) if (typeof other === "string" && other !== id) set.add(other); } catch {}
		if (ended) set.add(id);
		else set.delete(id);
		while (set.size > 2000) set.delete(set.values().next().value);
		try { localStorage.setItem(NSMAX_LOTTERY_ENDED_KEY, JSON.stringify([...set])); } catch {}
	}
	// 主帖正文里楼主写的结束（不算脚本自己画的抽奖卡片里的「进行中 / 已结束」）
	function nsmaxLotteryEndedIn(op) {
		let text = "";
		const walker = document.createTreeWalker(op, NodeFilter.SHOW_TEXT, { acceptNode: (node) => node.parentElement?.closest(".nsmax-lottery") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
		while (walker.nextNode()) text += walker.currentNode.data;
		return NSMAX_LOTTERY_ENDED_TEXT.test(text.replace(/\s+/g, "").replace(NSMAX_LOTTERY_PAST_ROUND, "$1"));
	}
	// 记下一篇抽奖帖结束了没有（标题或主帖正文里楼主写了结束）
	function nsmaxNoteLotteryEnded(id, title, op) {
		nsmaxRememberLotteryEnded(id, nsmaxLotteryTitleEnded(title) || nsmaxLotteryEndedIn(op));
	}
	// 仅用于后台检查排队优先级：标题像抽奖 / T楼 / 送福利的先查，其余帖子随后逐篇检查，绝不用标题排除非「抽奖」标题的帖子
	var NSMAX_LOTTERY_HINT = /抽奖|抽獎|开奖|中奖|速抽|闪抽|抽送|抽个|[Tt]\s*楼|踩楼|\broll\b|福利|回馈|白送|免费送|(?:抽|送|送出)\s*[一二两三四五六七八九十百千万\d]+\s*(?:个|份|位|名|台|只|张|人|枚|鸡腿|码|刀|[Uu]|元)|lucky\s*draw|giveaway/i;
	// 主帖写得像在送东西、抽东西
	var NSMAX_GIVEAWAY_HINT = /抽奖|抽獎|开奖|中奖|速抽|闪抽|(?:抽|送|送出)\s*[一二两三四五六七八九十\d]+\s*(?:个|份|位|名|台|只|张|人|枚|块|月|年)|随机(?:抽|送)|幸运(?:儿|观众|楼|用户)|按楼层|楼层抽|抽楼|白送|免费送|giveaway|lucky\s*draw/i;
	// 没用站内开奖链接、只在帖子里写怎么抽的抽奖帖（2026-11-28 用户选了「也算」）：标题明说在抽 / 送，又不是在聊抽奖、做买卖
	// （问问题、汇总、抽奖器、晒中奖、兑奖、出 / 收 / 转让……），主帖里写了开奖、中奖、参与方式、口令、按楼层这类；标题写着抽奖、正文只有图片的也算。
	// 标题只是「送 3 台」「抽个」「开奖」这种不够明确的，正文要对上两样。记成 "lottery,text"：以后规则改了、再查不对时能撤掉。
	// 这类没有开奖时间，不画倒计时卡片，结束不结束只看楼主写的字
	var NSMAX_TEXT_LOTTERY_TITLE = /抽奖|抽獎|速抽|闪抽|抽送|(?:^|[^A-Za-z])[Tt]\s*楼/;
	// 「送一个月」「送 2 个月」「抽 1 个月合租」是买卖里的附赠、合租，不算
	var NSMAX_TEXT_LOTTERY_WEAK_TITLE = /开奖|(?:抽|送)\s*[一二两三四五六七八九十百\d]+\s*(?:个(?![月年季天周]|小时)|份|位|名|台|只|张|枚|刀|元|[Uu]|鸡腿)|抽个|抽一(?:个|份|台|波)/;
	var NSMAX_LOTTERY_META_TITLE = /[？?]|[吗呢么嘛]\s*$|汇总|合集|整理|中了|中奖了|抽中|抽到|抽来|没中|教程|攻略|代码|脚本|源码|插件|机器人|\bbot\b|抽奖\s*(?:器|机|程序|系统|网站|平台|功能|工具|助手|页面|页)|有没有|求助|求推荐|推荐一下|请教|反馈|吐槽|骗|假抽|\bbug\b|怎么|如何|为什么|谁能|参与了|(?:^|[^已])兑奖|领奖|晒(?:单|一下|奖品|中奖)|结果公示|开奖结果|^\s*[【\[（(]?\s*(?:出|收|转|售|卖)|合租|拼车|转让|出售|收购|求购/i;
	var NSMAX_TEXT_LOTTERY_SIGNS = [/开奖/, /中奖/, /参与(?:方式|规则|条件|要求)|(?:怎么|如何)参与/, /(?:回复|留言|评论).{0,8}(?:参与|抽)/, /口令/, /按楼|楼层抽|抽楼|楼层号|随机楼层|第\s*[\d一二三四五六七八九十百千]+\s*楼|(?:^|[^A-Za-z])[Tt]\s*楼/, /随机抽|抽取|抽出|抽选/, /名额/, /截止|截至/, /奖品/];
	function nsmaxTextLotteryTitle(title) {
		const text = String(title || "").replace(/\s+/g, " ").trim();
		return (NSMAX_TEXT_LOTTERY_TITLE.test(text) || NSMAX_TEXT_LOTTERY_WEAK_TITLE.test(text)) && !NSMAX_LOTTERY_META_TITLE.test(text);
	}
	var nsmaxTextLotteryCache = new WeakMap();
	function nsmaxIsTextLottery(title, op) {
		if (!op || !nsmaxTextLotteryTitle(title)) return false;
		const key = String(title);
		const hit = nsmaxTextLotteryCache.get(op);
		if (hit && hit.key === key && hit.size === op.childElementCount) return hit.value;
		let text = "";
		const walker = (op.ownerDocument || document).createTreeWalker(op, NodeFilter.SHOW_TEXT, { acceptNode: (node) => node.parentElement?.closest(".nsmax-lottery, blockquote") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
		while (walker.nextNode()) text += walker.currentNode.data + " ";
		text = text.replace(/\s+/g, " ").trim();
		const signs = NSMAX_TEXT_LOTTERY_SIGNS.reduce((count, re) => count + (re.test(text) ? 1 : 0), 0);
		const strong = NSMAX_TEXT_LOTTERY_TITLE.test(key.replace(/\s+/g, " "));
		const value = signs >= (strong ? 1 : 2) || strong && /抽奖|抽獎/.test(key) && text.replace(/\s+/g, "").length < 20 && !!op.querySelector("img:not(.sticker)");
		nsmaxTextLotteryCache.set(op, { key, size: op.childElementCount, value });
		return value;
	}
	var nsmaxSpecialCheckedMap;
	var nsmaxSpecialCheckedDirty = new Map();
	var nsmaxSpecialCheckedTimer = 0;
	var nsmaxLastCheckedFlushAt = 0;
	var nsmaxSpecialStorageBound = false;
	function nsmaxSpecialChecked() {
		if (nsmaxSpecialCheckedMap) return nsmaxSpecialCheckedMap;
		nsmaxSpecialCheckedMap = new Map();
		try {
			for (const [id, at] of Object.entries(JSON.parse(localStorage.getItem(NSMAX_SPECIAL_CHECKED_KEY) || "{}"))) if (Number.isFinite(at)) nsmaxSpecialCheckedMap.set(id, at);
		} catch {}
		return nsmaxSpecialCheckedMap;
	}
	function nsmaxFlushSpecialChecked() {
		clearTimeout(nsmaxSpecialCheckedTimer);
		nsmaxSpecialCheckedTimer = 0;
		if (!nsmaxSpecialCheckedDirty.size) return;
		const dirty = new Map(nsmaxSpecialCheckedDirty);
		nsmaxSpecialCheckedDirty.clear();
		nsmaxLastCheckedFlushAt = Date.now();
		const map = nsmaxSpecialChecked();
		try {
			const stored = JSON.parse(localStorage.getItem(NSMAX_SPECIAL_CHECKED_KEY) || "{}");
			for (const [id, at] of Object.entries(stored)) {
				if (Number.isFinite(at) && (!map.has(id) || at > map.get(id))) map.set(id, at);
			}
		} catch {}
		for (const [id, at] of dirty) {
			map.delete(id);
			map.set(id, at);
		}
		while (map.size > 5000) map.delete(map.keys().next().value);
		try { localStorage.setItem(NSMAX_SPECIAL_CHECKED_KEY, JSON.stringify(Object.fromEntries(map))); } catch {}
	}
	function nsmaxMarkSpecialChecked(id) {
		const map = nsmaxSpecialChecked();
		const now = Date.now();
		if (map.has(id) && now - map.get(id) < 60e3) return;
		map.delete(id);
		map.set(id, now);
		while (map.size > 5000) map.delete(map.keys().next().value);
		nsmaxSpecialCheckedDirty.set(id, now);
		// 整张表有一两百 KB：查得快时攒一秒写一次（切走、关页面时马上写，见 nsmaxBindSpecialStorageSync）
		if (now - nsmaxLastCheckedFlushAt >= 2000 && !nsmaxSpecialCheckedTimer) {
			nsmaxFlushSpecialChecked();
			return;
		}
		if (!nsmaxSpecialCheckedTimer) nsmaxSpecialCheckedTimer = setTimeout(nsmaxFlushSpecialChecked, 1000);
	}
	// 跨标签页同步：在另一个标签页点开或扫出的抽奖帖、已查记录、开奖结果实时并入当前页，避免重复请求并立刻挂标
	function nsmaxBindSpecialStorageSync() {
		if (nsmaxSpecialStorageBound) return;
		nsmaxSpecialStorageBound = true;
		addEventListener("pagehide", nsmaxFlushSpecialChecked);
		document.addEventListener("visibilitychange", () => { if (document.hidden) nsmaxFlushSpecialChecked(); });
		addEventListener("storage", (event) => {
			if (!event.key || !event.newValue) return;
			try {
				if (event.key === NSMAX_SPECIAL_KEY) {
					const map = nsmaxSpecialPostMap();
					for (const [id, kinds] of Object.entries(JSON.parse(event.newValue))) if (typeof kinds === "string") map.set(id, kinds);
					nsmaxLotteryRefresh();
				} else if (event.key === NSMAX_SPECIAL_CHECKED_KEY) {
					const map = nsmaxSpecialChecked();
					for (const [id, at] of Object.entries(JSON.parse(event.newValue))) if (Number.isFinite(at) && (!map.has(id) || at > map.get(id))) map.set(id, at);
					if (nsmaxIsLotteryView()) nsmaxLotteryRefresh();
				} else if (event.key === NSMAX_LOTTERY_ROWS_KEY) {
					const map = nsmaxLotteryRows();
					for (const [id, row] of Object.entries(JSON.parse(event.newValue))) if (/^\d+$/.test(id) && row && typeof row.t === "string") map.set(id, row);
					if (nsmaxIsLotteryView() && nsmaxMergeLotteryRows()) {
						nsmaxProcessPostListRows();
						nsmaxApplyChineseTimes();
						nsmaxLotteryRefresh();
					}
				} else if (event.key === NSMAX_LOTTERY_TIMES_KEY) {
					const map = nsmaxLotteryTimes();
					for (const [id, time] of Object.entries(JSON.parse(event.newValue))) if (Number.isFinite(time)) map.set(id, time);
					nsmaxLotteryRefresh();
				} else if (event.key === NSMAX_LOTTERY_ENDED_KEY) {
					// 整份照抄（别的标签页改回「没结束」的也跟上，以前只加不减）
					const set = nsmaxLotteryEnded();
					set.clear();
					for (const id of JSON.parse(event.newValue)) if (typeof id === "string") set.add(id);
					nsmaxLotteryRefresh();
				} else if (event.key === NSMAX_LOTTERY_RESULTS_KEY) {
					const map = nsmaxLotteryResults();
					for (const [key, value] of Object.entries(JSON.parse(event.newValue))) {
						if (Array.isArray(value?.w) && value.w.every((row) => Number.isFinite(row?.floor))) map.set(key, value);
					}
				}
			} catch {}
		});
	}
	// 开奖链接怎么认（只要里面有开奖链接，就判定为抽奖帖子）：本站的 /lucky?…（含 /lucky/?…、/Lucky?…、/jump?to= 跳转包装）——
	// 站点渲染出来的链接、写成 nodeseek.com / www.nodeseek.com 完整网址的（带不带 https:// 都行）、没被渲染成链接的纯文字网址都算；
	// 纯文字网址读到中文标点为止（「time=123，」以前把逗号也算进开奖时间）；参数不全（没写开奖时间）的也算抽奖帖，只是画不出倒计时卡片
	// 不用后行断言 (?<!…)：Safari 16.4 以前不认，整个脚本会因为这一行解析失败、什么都不运行（2026-11-07）。
	// 改成把前面那个字符一起匹配进第 1 组，用的时候切掉
	// 网址前面那个字符也要看（第 1、2 组）：「notnodeseek.com/lucky?…」「evil-nodeseek.com/…」不算本站
	var NSMAX_LUCKY_TEXT = /(?:(^|[^\w.-])(?:https?:\/\/)?(?:www\.)?(?:nodeseek|deepflood)\.com|(^|[^\w.:\/-]))\/lucky\/?\?[^\s<>"'`）)\]\u0080-\uffff]+/gi;
	var NSMAX_LUCKY_BARE_HOST = /^(?:www\.)?(?:nodeseek|deepflood)\.com\//i;
	function nsmaxLuckySameSite(url) {
		if (url.origin === location.origin) return true;
		const family = location.hostname.replace(/^www\./, "");
		return /^(?:nodeseek|deepflood)\.com$/.test(family) && /^https?:$/.test(url.protocol) && url.hostname.replace(/^www\./, "") === family;
	}
	function nsmaxLuckyUrl(href) {
		let url;
		const raw = String(href || "");
		try { url = new URL(NSMAX_LUCKY_BARE_HOST.test(raw) ? "https://" + raw : raw, location.href); } catch { return null; }
		if (url.pathname.toLowerCase() === "/jump" && nsmaxLuckySameSite(url)) {
			const to = url.searchParams.get("to");
			if (!to) return null;
			try { url = new URL(NSMAX_LUCKY_BARE_HOST.test(to) ? "https://" + to : to, location.href); } catch { return null; }
		}
		if (!/^https?:$/.test(url.protocol)) return null;
		if (url.pathname.replace(/\/+$/, "").toLowerCase() !== "/lucky" || !url.search) return null;
		if (!nsmaxLuckySameSite(url)) return null;
		return new URL("/lucky" + url.search + url.hash, location.origin);
	}
	// 一段内容里所有开奖链接（链接 + 纯文字网址，含 /jump?to= 包装），卡片自己的「查看开奖」不算
	function nsmaxLuckyUrlsIn(root, { noQuote = false } = {}) {
		const urls = [];
		for (const link of root.querySelectorAll("a[href]")) {
			if (link.closest(".nsmax-lottery") || noQuote && link.closest("blockquote")) continue;
			const raw = link.getAttribute("href") || "";
			if (!/lucky/i.test(raw)) continue;
			const url = nsmaxLuckyUrl(raw);
			if (url) urls.push(url);
		}
		const text = root.textContent || "";
		if (/\/lucky\/?\?/i.test(text)) {
			// textContent 会把相邻段落拼起来，令 time=123 后面粘上下一段正文。
			// 逐个文本节点读取，不触发布局，也不把生成卡片里的文字当作新链接。
			const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
				acceptNode: node => node.parentElement?.closest(noQuote ? ".nsmax-lottery, blockquote, a[href]" : ".nsmax-lottery, a[href]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
			});
			while (walker.nextNode()) for (const match of walker.currentNode.data.matchAll(NSMAX_LUCKY_TEXT)) {
				const url = nsmaxLuckyUrl(match[0].slice((match[1] || match[2] || "").length));
				if (url) urls.push(url);
			}
		}
		return urls;
	}
	// 主帖正文里有什么：投票、开奖链接
	function nsmaxSpecialKindsOf(op, id = "") {
		const kinds = [];
		if (op.querySelector('.vote-panel, a[data-href^="nsapp://vote"], a[href^="nsapp://vote"]') || /nsapp:\/\/vote\?id=\d+/.test(op.textContent || "")) kinds.push("poll");
		// 只有别的帖子的开奖链接（引用、推荐别人的抽奖）不算；没写 post 的照算
		if (nsmaxLuckyUrlsIn(op).some((url) => { const post = url.searchParams.get("post"); return !id || !post || post === String(id); })) kinds.push("lottery");
		return kinds;
	}
	// 评论里指向这一篇的开奖链接（/lucky?post=这一篇&…）：有的楼主把开奖链接贴在评论里，标题里也不写「抽奖」（2026-10-23）。
	// 认 post 参数是这一篇的、或者没写 post 的（别人贴的别的帖子的开奖链接不算）；没被渲染成链接的纯文字网址也认。
	// 返回 { time }（time 没写就是 0）
	function nsmaxCommentLuckyParams(root, id) {
		let fallback = null;
		for (const body of root.querySelectorAll("ul.comments article.post-content")) {
			for (const url of nsmaxLuckyUrlsIn(body)) {
				const post = url.searchParams.get("post");
				if (post && post !== String(id)) continue;
				const result = { url, time: nsmaxLuckyParams(url.href)?.time || 0 };
				if (result.time) return result;
				fallback ||= result;
			}
		}
		return fallback;
	}
	// 当前页面列表里这一篇的那一行（认出来是抽奖帖时记下它在列表上的样子，见 nsmaxRememberLotteryRow）
	function nsmaxListRowOf(id) {
		for (const link of document.querySelectorAll(`ul.post-list > li.post-list-item .post-title a[href^="/post-${id}-"]`)) return link.closest("li.post-list-item");
		return null;
	}
	// 读取列表行里显示的评论数（0 回复的帖子不用再读主帖之后的评论区）
	function nsmaxRowCommentCount(row) {
		const el = row?.querySelector?.(".info-comments-count");
		if (!el) return -1;
		const match = (el.textContent || "").trim().match(/^\d+$/);
		return match ? Number(match[0]) : -1;
	}
	// 快速检查一段 HTML（主帖或整页）是否可能含投票或开奖链接，用于零 DOMParser 跳过普通帖及两阶段提前中止流式读取
	var NSMAX_SPECIAL_HTML_HINT = /(?:\/lucky\/?\?|jump\?to=[^"'<>\s]*lucky|vote-panel|nsapp:\/\/vote)/i;
	var NSMAX_LUCKY_HTML_HINT = /(?:\/lucky\/?\?|jump\?to=[^"'<>\s]*lucky)/i;
	var NSMAX_COMMENTS_END_RE = /post-bottom-pager|id="editor"|class="[^"]*\bmd-editor\b|id="nsk-right-panel-container"|<\/section>|<footer\b/;
	var NSMAX_POST_VALID_RE = /\bnsk-post\b[\s\S]*?\bpost-content\b/;
	var NSMAX_POST_TAIL_RE = /class="[^"]*\b(?:comments|comment-container|md-editor|post-bottom-pager)\b|id="(?:editor|nsk-right-panel-container)"|<\/section>|<footer\b/;
	function nsmaxHasSelfLuckyHtml(slice, id) {
		if (!NSMAX_LUCKY_HTML_HINT.test(slice)) return false;
		const re = /(?:href=["']([^"']*lucky[^"']*)["']|(\/lucky\/?\?[^\s<>"'`）)\]\u0080-\uffff]+))/gi;
		for (const m of slice.matchAll(re)) {
			const raw = (m[1] || m[2] || "").replace(/&amp;/gi, "&");
			const url = nsmaxLuckyUrl(raw);
			if (!url) continue;
			const post = url.searchParams.get("post");
			if (!post || post === String(id)) return true;
		}
		return false;
	}
	// 刚发出来就查过「不是」的帖子（发帖不到一天）：楼主常常先发帖、过一会儿才编辑补上开奖链接，过 10 分钟、1 小时、6 小时各再查一次
	// （2026-11-28；以前只有标题像抽奖的才会再查）。记在本机 nsmax:special-young：帖子编号 → [发帖时间, 已经再查了几次]
	var NSMAX_SPECIAL_YOUNG_KEY = "nsmax:special-young";
	var NSMAX_YOUNG_RECHECKS = [10 * 60e3, 60 * 60e3, 6 * 36e5];
	var NSMAX_POST_CREATED_RE = /class="date-created"[^>]*>\s*<time\b[^>]*\bdatetime="([^"]+)"/;
	var nsmaxSpecialYoungMap;
	function nsmaxSpecialYoung() {
		if (nsmaxSpecialYoungMap) return nsmaxSpecialYoungMap;
		nsmaxSpecialYoungMap = new Map();
		try {
			for (const [id, entry] of Object.entries(JSON.parse(localStorage.getItem(NSMAX_SPECIAL_YOUNG_KEY) || "{}"))) if (Array.isArray(entry) && Number.isFinite(entry[0]) && Number.isFinite(entry[1])) nsmaxSpecialYoungMap.set(id, entry);
		} catch {}
		return nsmaxSpecialYoungMap;
	}
	function nsmaxNoteYoungPost(id, html) {
		const map = nsmaxSpecialYoung();
		const prev = map.get(id);
		const postAt = prev?.[0] || Date.parse(String(html || "").match(NSMAX_POST_CREATED_RE)?.[1] || "");
		const n = prev ? prev[1] + 1 : 0;
		if (!Number.isFinite(postAt) || Date.now() - postAt > 864e5 || n >= NSMAX_YOUNG_RECHECKS.length) {
			if (!prev) return;
			map.delete(id);
		} else {
			map.delete(id);
			map.set(id, [postAt, n]);
			while (map.size > 600) map.delete(map.keys().next().value);
		}
		try { localStorage.setItem(NSMAX_SPECIAL_YOUNG_KEY, JSON.stringify(Object.fromEntries(map))); } catch {}
	}
	function nsmaxYoungRecheckDue(id, checkedAt) {
		const entry = nsmaxSpecialYoung().get(id);
		return !!entry && Date.now() - entry[0] < 864e5 + NSMAX_YOUNG_RECHECKS[NSMAX_YOUNG_RECHECKS.length - 1] && Date.now() - checkedAt >= NSMAX_YOUNG_RECHECKS[entry[1]];
	}
	// 站点限流、后台停着的时候：到点了接着做（同一件事只排一个定时器；别的标签页又延长了暂停就再等）
	var nsmaxBgResumeTimers = new Map();
	function nsmaxAfterBackgroundPause(key, ctx, fn) {
		const until = nsmaxBackgroundPauseUntil();
		if (until <= Date.now() || ctx?.signal?.aborted) return false;
		clearTimeout(nsmaxBgResumeTimers.get(key));
		nsmaxBgResumeTimers.set(key, setTimeout(() => {
			nsmaxBgResumeTimers.delete(key);
			if (ctx?.signal?.aborted) return;
			if (nsmaxBackgroundPaused()) nsmaxAfterBackgroundPause(key, ctx, fn);
			else fn();
		}, until - Date.now() + 500));
		return true;
	}
	var nsmaxSpecialQueue = [];
	var nsmaxSpecialBusy = false;
	var nsmaxSpecialCtx = null;
	var nsmaxSpecialVisible = new Set();
	var nsmaxSpecialIo = null;
	// 2026-11-25：普通列表页每页最多查 50 篇（自动翻页加载新页时自动补充预算）；疑似抽奖标题优先、同优先级内当前视口可见行优先；
	// 走探针慢启动的后台队列（首篇探针确认未限流后再按档位并行，所有标签页共用一个贴着限流的配额），滚动或切后台暂停，
	// 429/503 先停 30 秒（接连碰到再加长），停完自己接着查。
	var nsmaxSpecialBudget = 50;
	var nsmaxSpecialRecheckBudget = 4;
	var nsmaxSpecialStaleBudget = 4;
	var nsmaxSpecialYoungBudget = 6;
	var nsmaxSpecialQueued = new Set();
	function nsmaxOnListAppended() {
		// 看过的帖子变灰不用在这里标：每一行整理时已经按记录标好了（nsmaxProcessPostListRows）
		nsmaxSpecialBudget = Math.max(nsmaxSpecialBudget, 50);
		if (nsmaxSpecialCtx && !nsmaxSpecialCtx.signal.aborted) {
			nsmaxWhenIdle("special-posts", () => {
				if (nsmaxSpecialCtx && !nsmaxSpecialCtx.signal.aborted) nsmaxVerifySpecialPosts(nsmaxSpecialCtx);
			});
		}
	}
	function nsmaxObserveSpecialVisible(ctx) {
		if (typeof IntersectionObserver !== "function") return;
		if (!nsmaxSpecialIo) {
			nsmaxSpecialIo = new IntersectionObserver((entries) => {
				for (const entry of entries) {
					const id = entry.target.dataset.nsmaxSpecialId;
					if (!id) continue;
					if (entry.isIntersecting) nsmaxSpecialVisible.add(id);
					else nsmaxSpecialVisible.delete(id);
				}
			}, { rootMargin: "120px 0px" });
			ctx.signal.addEventListener("abort", () => {
				nsmaxSpecialIo?.disconnect();
				nsmaxSpecialIo = null;
				nsmaxSpecialVisible.clear();
			}, { once: true });
		}
		for (const item of document.querySelectorAll("ul.post-list > li.post-list-item")) {
			if (item.dataset.nsmaxSpecialId) continue;
			const id = item.querySelector(".post-title > a[href*='/post-']")?.getAttribute("href")?.match(/\/post-(\d+)/)?.[1];
			if (!id) continue;
			item.dataset.nsmaxSpecialId = id;
			nsmaxSpecialIo.observe(item);
		}
	}
	function nsmaxVerifySpecialPosts(ctx) {
		nsmaxBindSpecialStorageSync();
		nsmaxSpecialCtx = ctx;
		// 「抽奖」分类页有自己的识别（见 nsmaxLotteryView），这里不再重复查；站点限流过、后台暂停中先不查，停完接着来
		if (nsmaxIsLotteryView()) return;
		if (nsmaxBackgroundPaused()) {
			nsmaxAfterBackgroundPause("special-verify", ctx, () => nsmaxVerifySpecialPosts(ctx));
			return;
		}
		// 触屏普通列表先服务阅读和图片；点进帖子或主动打开「抽奖」分类时再按内容识别。
		if (matchMedia("(hover: none) and (pointer: coarse)").matches) return;
		const links = document.querySelectorAll(".post-list-item .post-title > a[href*='/post-']");
		if (!links.length) return;
		const known = nsmaxSpecialPostMap(), checked = nsmaxSpecialChecked(), times = nsmaxLotteryTimes(), ended = nsmaxLotteryEnded(), rows = nsmaxLotteryRows();
		const likelyNew = [], recheckActive = [], recheckStale = [], restNew = [];
		for (const link of links) {
			const id = (link.getAttribute("href") || "").match(/\/post-(\d+)/)?.[1];
			if (!id || nsmaxSpecialQueued.has(id)) continue;
			const titleText = link.textContent || "";
			const lottery = (known.get(id) || "").split(",").includes("lottery");
			if (lottery) {
				// 早就认出来、但还没记下列表上样子的抽奖帖：顺手记下（「抽奖」分类里没有它时并进去）
				if (!rows.has(id)) nsmaxRememberLotteryRow(link.closest("li.post-list-item"));
				// 认出来、还没结束、标题里也没写结束的抽奖帖：30 分钟以上没查过就再查一次（楼主可能在正文里改成了已结束）
				const time = times.get(id) || 0;
				const over = ended.has(id) || (time && time <= Date.now()) || nsmaxLotteryTitleEnded(titleText);
				if (over || nsmaxSpecialRecheckBudget <= 0 || Date.now() - (checked.get(id) || 0) < 30 * 60e3) continue;
				nsmaxSpecialRecheckBudget--;
				recheckActive.push({ id, tier: 1, recheck: true });
			} else {
				// 这次打开页面已经查过没查成的（网络出错……）不再反复查，下次打开页面再说；只知道有投票的（悬停预览记下的）照样查一次
				if (known.has(id) && checked.has(id) || nsmaxSpecialFailed.has(id)) continue;
				const hint = NSMAX_LOTTERY_HINT.test(titleText) || NSMAX_GIVEAWAY_HINT.test(titleText);
				if (checked.has(id)) {
					// 查过不是、但标题像抽奖/福利的：30 分钟以上没查过就再查一次（楼主常先发帖、过几分钟再编辑补上开奖链接）。一页最多 4 篇；
					// 标题不像的、刚发出来就查过的：过 10 分钟、1 小时、6 小时各再查一次（见 nsmaxYoungRecheckDue），一页最多 6 篇
					if (hint) {
						if (nsmaxSpecialStaleBudget <= 0 || Date.now() - checked.get(id) < 30 * 60e3) continue;
						nsmaxSpecialStaleBudget--;
					} else {
						if (nsmaxSpecialYoungBudget <= 0 || !nsmaxYoungRecheckDue(id, checked.get(id))) continue;
						nsmaxSpecialYoungBudget--;
					}
					recheckStale.push({ id, tier: 2, recheck: true });
				} else if (hint) {
					if (nsmaxSpecialBudget <= 0) continue;
					nsmaxSpecialBudget--;
					likelyNew.push({ id, tier: 0, recheck: false });
				} else {
					restNew.push({ id, tier: 3, recheck: false });
				}
			}
		}
		const queued = [...likelyNew, ...recheckActive, ...recheckStale];
		for (const entry of restNew) {
			if (nsmaxSpecialBudget <= 0) break;
			nsmaxSpecialBudget--;
			queued.push(entry);
		}
		for (const entry of queued) {
			nsmaxSpecialQueued.add(entry.id);
			nsmaxSpecialQueue.push(entry);
		}
		// 队列已经在跑（视口观察已建好）时，自动翻页新接上来的行也挂上观察，照样屏幕里的先查
		if (queued.length && nsmaxSpecialIo) nsmaxObserveSpecialVisible(ctx);
		nsmaxRunSpecialQueue(ctx);
	}
	// 查一篇：打开它的第一页。打不开（站点验证、网络出错）：这次当作不是，不记下来，下次再查；站点限流（后台先停一会儿）：
	// 不算没查成，返回 "limited"，停完接着查；站点正常回了页面、但没有主帖（删帖、没权限看）：记成查过，不再每次都查。
	// 两阶段流式截断：0 回复帖或主帖已出现本帖 /lucky? 链接时读到 </article> 立刻停流；否则读到评论区末尾（翻页/编辑器/右栏）即停；
	// 正文和评论完全不含开奖/投票关键词的有效帖子零 DOMParser 直接记为已查，需解析时只切 #nsk-body-left 之后的 HTML。
	var nsmaxSpecialFailed = new Set();
	async function nsmaxCheckSpecialPost(ctx, id, row = null, priority = "low") {
		const url = `${location.origin}/post-${id}-1`;
		const listRow = row || nsmaxListRowOf(id);
		const commentCount = nsmaxRowCommentCount(listRow);
		const opOnly = commentCount === 0;
		let html = "";
		let earlyOp = false;
		try {
			// 如果悬停预览刚取过主帖且主帖已有本帖开奖链接，直接复用这份半页缓存，不再二次请求
			const cachedOp = !opOnly ? nsmaxPostHtmlCache.get(url) : null;
			if (cachedOp && Date.now() - cachedOp.at < 3e5 && cachedOp.scope === "op") {
				const peek = await cachedOp.promise.catch(() => "");
				if (peek && nsmaxHasSelfLuckyHtml(peek, id)) {
					html = peek;
					earlyOp = true;
				}
			}
			if (!html) {
				if (opOnly) {
					html = await nsmaxPostHtml(ctx.request, url, priority, { until: "</article>", scope: "op", signal: ctx.signal });
				} else {
					let opChecked = false;
					const twoPhase = (text, prevLen) => {
						if (!opChecked) {
							const end = text.indexOf("</article>", Math.max(0, prevLen - 16));
							if (end !== -1) {
								opChecked = true;
								if (nsmaxHasSelfLuckyHtml(text.slice(0, end + 10), id)) {
									earlyOp = true;
									return true;
								}
							}
						}
						return NSMAX_COMMENTS_END_RE.test(text.slice(Math.max(0, prevLen - 64)));
					};
					html = await nsmaxPostHtml(ctx.request, url, priority, { until: twoPhase, scope: "comments", signal: ctx.signal });
					if (earlyOp) {
						const cached = nsmaxPostHtmlCache.get(url);
						if (cached && cached.scope === "comments") cached.scope = "op";
					}
				}
			}
		} catch (error) {
			if (error?.rateLimited) return "limited";
			if (!ctx.signal.aborted) nsmaxSpecialFailed.add(id);
			return;
		}
		if (!html) {
			nsmaxSpecialFailed.add(id);
			return;
		}
		const known = nsmaxSpecialPostMap();
		// 零 DOMParser 快速阴性通道：未登记为特殊帖、HTML 完全不含 /lucky?、vote-panel、nsapp://vote，标题也不像在抽奖（见 nsmaxIsTextLottery）
		if (!known.has(id) && !NSMAX_SPECIAL_HTML_HINT.test(html)) {
			const titleGuess = listRow?.querySelector(".post-title a")?.textContent || html.match(/<title>([^<]*)<\/title>/)?.[1] || "";
			if (NSMAX_POST_VALID_RE.test(html) && (opOnly || NSMAX_POST_TAIL_RE.test(html)) && !nsmaxTextLotteryTitle(titleGuess)) {
				nsmaxMarkSpecialChecked(id);
				nsmaxNoteYoungPost(id, html);
				return;
			}
		}
		const bodyIdx = html.indexOf('id="nsk-body-left"');
		const cut = bodyIdx > 0 ? html.lastIndexOf("<div", bodyIdx) : -1;
		let doc = new DOMParser().parseFromString(cut > 0 ? html.slice(cut) : html, "text/html");
		const op = doc.querySelector(".nsk-post article.post-content, .nsk-post .post-content");
		const title = doc.querySelector(".nsk-post .post-title")?.textContent || "";
		if (!op) {
			if (bodyIdx > 0 && !doc.querySelector(".nsk-post")) nsmaxMarkSpecialChecked(id);
			else nsmaxSpecialFailed.add(id);
			return;
		}
		let comments = null;
		if (!opOnly && !nsmaxSpecialKindsOf(op, id).includes("lottery")) {
			if (doc.querySelector("ul.comments, .comment-container, .md-editor, footer") || NSMAX_POST_TAIL_RE.test(html)) {
				comments = nsmaxCommentLuckyParams(doc, id);
			} else {
				try {
					const fullHtml = await nsmaxPostHtml(ctx.request, url, priority, { scope: "full", signal: ctx.signal });
					const fullBodyIdx = fullHtml.indexOf('id="nsk-body-left"');
					const fullCut = fullBodyIdx > 0 ? fullHtml.lastIndexOf("<div", fullBodyIdx) : -1;
					const page = new DOMParser().parseFromString(fullCut > 0 ? fullHtml.slice(fullCut) : fullHtml, "text/html");
					doc = page;
					comments = nsmaxCommentLuckyParams(page, id);
				} catch (error) {
					if (error?.rateLimited) return "limited";
					if (!ctx.signal.aborted) nsmaxSpecialFailed.add(id);
					return;
				}
			}
		}
		if (!nsmaxLearnSpecialPost(id, op, title, comments, listRow, doc)) nsmaxNoteYoungPost(id, html);
	}
	// 读到一篇帖子第一页的主帖以后记下它是不是抽奖帖（后台查帖、悬停预览都走这里）。comments：评论里指向这一篇的开奖链接
	function nsmaxLearnSpecialPost(id, op, title, comments = null, row = null, doc = null) {
		const kinds = nsmaxSpecialKindsOf(op, id);
		let time = nsmaxLotteryTimeOf(op, id);
		if (!kinds.includes("lottery") && comments) {
			kinds.push("lottery");
			time = comments.time;
		}
		const linked = kinds.includes("lottery");
		const text = !linked && nsmaxIsTextLottery(title, op);
		if (text) kinds.push("lottery", "text");
		nsmaxRememberSpecialPost(id, kinds);
		if (!text) nsmaxDropTextLottery(id, linked);
		nsmaxRememberLotteryTime(id, time);
		if (kinds.includes("lottery")) {
			nsmaxNoteLotteryEnded(id, title, op);
			const listRow = row || nsmaxListRowOf(id);
			if (listRow) nsmaxRememberLotteryRow(listRow);
			else if (doc) nsmaxRememberLotteryFromPost(id, doc);
		}
		nsmaxMarkSpecialChecked(id);
		return kinds.includes("lottery");
	}
	// 悬停预览 / 签名查询读到的帖子（第一页主帖已完整）：顺手认一下投票和抽奖，列表里马上挂上「抽奖」；
	// 0 回复帖或响应已含评论区且确认无开奖链接时也顺手标为已查，省掉后台重复请求
	function nsmaxLearnSpecialFromPreview(href, doc) {
		const id = String(href).match(/\/post-(\d+)-1(?:[?#]|$)/)?.[1];
		const op = id && doc.querySelector(".nsk-post article.post-content, .nsk-post .post-content");
		if (!op) return;
		const kinds = nsmaxSpecialKindsOf(op, id);
		const hasCommentsDom = !!doc.querySelector("ul.comments, .comment-container");
		const comments = !kinds.includes("lottery") && hasCommentsDom ? nsmaxCommentLuckyParams(doc, id) : null;
		const title = doc.querySelector(".nsk-post .post-title")?.textContent || "";
		if (kinds.includes("lottery") || comments || nsmaxIsTextLottery(title, op)) {
			nsmaxLearnSpecialPost(id, op, title, comments, null, doc);
			nsmaxLotteryRefresh();
			return;
		}
		if (kinds.includes("poll")) nsmaxRememberSpecialPost(id, kinds);
		if (hasCommentsDom || nsmaxRowCommentCount(nsmaxListRowOf(id)) === 0) nsmaxMarkSpecialChecked(id);
	}
	// 页面在滚动（最近 550ms 内滚过）时先不发后台请求：滚动时新露出来的头像、图片正在下，停下来立刻恢复
	var nsmaxLastScrollAt = 0;
	function nsmaxTrackScrollTime() {
		if (nsmaxTrackScrollTime.bound) return;
		nsmaxTrackScrollTime.bound = true;
		addEventListener("scroll", () => { nsmaxLastScrollAt = performance.now(); }, { passive: true, capture: true });
	}
	function nsmaxScrollQuiet(ms = 550) {
		nsmaxTrackScrollTime();
		return new Promise((resolve) => {
			const check = () => {
				const wait = nsmaxLastScrollAt + ms - performance.now();
				if (wait <= 0) resolve();
				else setTimeout(check, wait);
			};
			check();
		});
	}
	function nsmaxPopNextSpecial() {
		if (!nsmaxSpecialQueue.length) return null;
		// 先按 tier（疑似抽奖 > 复核 > 普通帖）取最高优先级档位，同档位内当前视口可见行优先
		let bestIdx = 0;
		let best = nsmaxSpecialQueue[0];
		let bestVis = nsmaxSpecialVisible.has(best.id);
		for (let i = 1; i < nsmaxSpecialQueue.length; i++) {
			const cur = nsmaxSpecialQueue[i];
			if (cur.tier < best.tier) {
				bestIdx = i;
				best = cur;
				bestVis = nsmaxSpecialVisible.has(cur.id);
			} else if (cur.tier === best.tier && !bestVis && nsmaxSpecialVisible.has(cur.id)) {
				bestIdx = i;
				best = cur;
				bestVis = true;
			}
		}
		return nsmaxSpecialQueue.splice(bestIdx, 1)[0];
	}
	async function nsmaxRunSpecialQueue(ctx) {
		if (nsmaxSpecialBusy || !nsmaxSpecialQueue.length) return;
		nsmaxSpecialBusy = true;
		const quiet = !nsmaxIsLotteryView();
		if (quiet) {
			// 等页面加载完（外链图床慢时最多 1.5 秒放行）再留 1.2 秒静默窗口让首屏头像和图片先下，不拖慢阅读体验。
			// 没等到 load（图片还在下）时同样留满 1.2 秒（2026-11-28：以前这时只留 0.2 秒，图越慢反而越早开始查、和图片抢网速）
			await nsmaxPageReady(1500);
			await new Promise((resolve) => setTimeout(resolve, 1200));
			if (ctx.signal.aborted || nsmaxBackgroundPaused()) {
				nsmaxSpecialBusy = false;
				nsmaxAfterBackgroundPause("special-run", ctx, () => nsmaxRunSpecialQueue(ctx));
				return;
			}
			nsmaxObserveSpecialVisible(ctx);
		} else {
			await nsmaxPageReady(1000);
		}
		try {
			const worker = async () => {
				while (nsmaxSpecialQueue.length && !ctx.signal.aborted && !nsmaxBackgroundPaused()) {
					if (document.hidden) {
						await new Promise((resolve) => document.addEventListener("visibilitychange", resolve, { once: true }));
						continue;
					}
					if (quiet) await nsmaxScrollQuiet();
					if (ctx.signal.aborted || nsmaxBackgroundPaused()) break;
					const next = nsmaxPopNextSpecial();
					if (!next) break;
					// 别的标签页刚查完且非复核任务：直接跳过
					if (!next.recheck && nsmaxSpecialChecked().has(next.id)) continue;
					// 被限流：放回队里，停完接着查
					if (await nsmaxCheckSpecialPost(ctx, next.id, null, "low") === "limited") {
						nsmaxSpecialQueue.push(next);
						break;
					}
					nsmaxLotteryRefresh();
				}
			};
			await Promise.all([worker(), worker()]);
		} finally {
			nsmaxSpecialBusy = false;
			nsmaxFlushSpecialChecked();
			if (nsmaxSpecialQueue.length) nsmaxAfterBackgroundPause("special-run", ctx, () => nsmaxRunSpecialQueue(ctx));
		}
	}
	// 列表工具条「精华」「抽奖」（照 sb.sb 首页工具条的 精华 / 抽奖 标签，2026-10-18：「投票」去掉，顶栏的「精华」挪到这里）。
	// 精华是站点的 /award；抽奖见 nsmaxLotteryView。在这两页时对应标签是选中样子，「新评论 / 新帖子」回到首页列表（sb.sb 同款）
	var NSMAX_LOTTERY_QUERY = "抽奖";
	var nsmaxKindSorterBound = false;
	function nsmaxKindTabs(parsed) {
		const controller = document.querySelector("#nsk-body-left > .post-list-controler");
		const sorter = controller?.querySelector(":scope > .sorter");
		if (!sorter || parsed && !parsed(sorter)) return;
		// 普通搜索结果里不放「精华」「抽奖」：它们是首页列表的筛选，点了就离开搜索结果（「抽奖」那一页本身是一个搜索，照放）
		if (location.pathname === "/search" && !nsmaxIsLotteryView()) {
			controller.querySelector(":scope > .nsmax-kind-tabs")?.remove();
			return;
		}
		let tabs = controller.querySelector(":scope > .nsmax-kind-tabs");
		if (!tabs) {
			tabs = document.createElement("div");
			tabs.className = "nsmax-kind-tabs";
			for (const [kind, label, href] of [["award", "精华", "/award"], ["lottery", "抽奖", "/search?q=" + encodeURIComponent(NSMAX_LOTTERY_QUERY)]]) {
				const link = document.createElement("a");
				link.className = "nsmax-kind-tab";
				link.dataset.kind = kind;
				link.href = href;
				link.textContent = label;
				tabs.append(link);
			}
		}
		if (sorter.nextElementSibling !== tabs) sorter.after(tabs);
		const active = location.pathname === "/award" ? "award" : nsmaxIsLotteryView() ? "lottery" : "";
		for (const link of tabs.children) nsmaxFlag(link, "data-nsmax-on", link.dataset.kind === active);
		nsmaxFlag(controller, "data-nsmax-kind-on", !!active);
		// 「抽奖」分类页：提供「只看进行中」快速筛选，屏蔽已开奖/已结束的旧贴
		const existingFilter = controller.querySelector(":scope > .nsmax-lottery-active-only");
		if (active === "lottery") {
			let filter = existingFilter;
			if (!filter) {
				filter = document.createElement("button");
				filter.type = "button";
				filter.className = "nsmax-lottery-active-only";
				filter.textContent = "只看进行中";
				filter.addEventListener("click", () => {
					const next = !nsmaxLotteryActiveOnly();
					try { sessionStorage.setItem("nsmax:lottery-active-only", next ? "1" : "0"); } catch {}
					nsmaxSyncLotteryActiveFilter();
					nsmaxFilterLotteryRows();
				});
				tabs.after(filter);
			}
			nsmaxSyncLotteryActiveFilter(filter);
		} else {
			existingFilter?.remove();
			nsmaxFlag(document.documentElement, "data-nsmax-lottery-active", false);
		}
		if (!nsmaxKindSorterBound) {
			nsmaxKindSorterBound = true;
			// 站点的排序链接在当前地址上加 sortBy（精华、抽奖里点「新帖子」还停在原页）：这两页里改成回首页列表
			document.addEventListener("click", (event) => {
				const link = event.target instanceof Element ? event.target.closest("#nsk-body-left > .post-list-controler[data-nsmax-kind-on] > .sorter > a[data-sort]") : null;
				if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
				event.preventDefault();
				event.stopImmediatePropagation();
				const nextHref = "/?sortBy=" + encodeURIComponent(link.dataset.sort);
				try { nsmaxNavStart?.(new URL(nextHref, location.href), link); } catch {}
				location.href = nextHref;
			}, true);
		}
	}
	// 「抽奖」页（照 sb.sb /prize/）：NodeSeek 没有抽奖分类，拿站内搜索「抽奖」（标题里带这两个字的帖子，新的在前，每页 50 篇）当来源，
	// 只留主帖正文里真有开奖链接的。没查过的按列表顺序在后台查（三篇一起），从上往下依次显示——上面的都有结论了才显示下面的，
	// 已经显示的行不会被后来的挤动；查过的记在本机，下次直接显示。页面看起来就是普通列表，工具条「抽奖」是选中的样子
	function nsmaxIsLotteryView() {
		if (location.pathname !== "/search") return false;
		try { return (new URLSearchParams(location.search).get("q") || "").trim() === NSMAX_LOTTERY_QUERY; } catch { return false; }
	}
	function nsmaxLotteryActiveOnly() {
		if (!nsmaxIsLotteryView()) return false;
		try { return sessionStorage.getItem("nsmax:lottery-active-only") === "1"; } catch { return false; }
	}
	function nsmaxSyncLotteryActiveFilter(button = document.querySelector("#nsk-body-left > .post-list-controler > .nsmax-lottery-active-only")) {
		const on = nsmaxLotteryActiveOnly();
		nsmaxFlag(document.documentElement, "data-nsmax-lottery-active", on);
		if (button) {
			nsmaxFlag(button, "data-nsmax-on", on);
			button.setAttribute("aria-pressed", String(on));
		}
	}
	var nsmaxLotteryFailedIds = [];
	var nsmaxLotteryCtx = null;
	var nsmaxLotteryCrawling = false;
	var nsmaxLotteryInitialHref = "";
	var nsmaxLotteryInitialKnown = new Set();
	// 上一轮锚住的行和它该在的位置：连着几轮锚同一行时按这个位置算，滚动位置取整的零头不一轮轮攒成往下爬
	var nsmaxLotteryAnchorPin = null;
	function nsmaxFilterLotteryRows() {
		const known = nsmaxSpecialPostMap(), checked = nsmaxSpecialChecked(), activeOnly = nsmaxLotteryActiveOnly();
		if (nsmaxLotteryInitialHref !== location.href) {
			nsmaxLotteryInitialHref = location.href;
			nsmaxLotteryInitialKnown = new Set();
			for (const [id, kinds] of known) if (kinds.split(",").includes("lottery")) nsmaxLotteryInitialKnown.add(id);
		}
		const items = Array.from(document.querySelectorAll("#nsk-body-left ul.post-list:not(.topic-carousel-panel) > li.post-list-item"));
		let blocked = false, shown = 0, visibleActive = 0, pending = 0, total = 0;
		const failed = [];
		const plan = [];
		for (const item of items) {
			total++;
			const id = item.querySelector(".post-title a[href*='/post-']")?.getAttribute("href")?.match(/\/post-(\d+)/)?.[1];
			const state = id && (known.get(id) || "").split(",").includes("lottery") ? "yes" : !id || checked.has(id) || nsmaxSpecialFailed.has(id) ? "no" : "pending";
			if (state === "pending") { pending++; blocked = true; }
			else if (state === "no" && id && !checked.has(id)) failed.push(id);
			// 进入前本机已缓存或并入的抽奖帖 0ms 立刻展示，不被顶部新帖队头阻塞；冷启动新扫描行仍按从上到下顺序依次露出
			const preKnown = !!id && (nsmaxLotteryInitialKnown.has(id) || item.hasAttribute("data-nsmax-lottery-merged"));
			const show = state === "yes" && (!blocked || preKnown);
			plan.push(show ? "yes" : state === "no" ? "no" : "wait");
			if (show) {
				shown++;
				if (!item.hasAttribute("data-nsmax-lottery-ended")) visibleActive++;
			}
		}
		// 屏幕里已经显示的行不让上面新冒出来（或藏起来）的行顶动：先量住屏幕里第一条一直显示着的行，改完把页面挪回去。
		// 页面在最顶上（scrollY = 0）也照样锚定（2026-11-28）：缓存的抽奖行先露出来以后，上面新查出的行一条条插进来，
		// 以前在顶部时不锚定，正在看的行被一路往下顶（Chrome 自带的滚动锚定在顶部不起作用，Safari 没有）。
		// 只有这一轮真的要在某条已显示行的上面改动时才量尺寸，平常（行接在下面、首帧还没有已显示的行）不提前排版
		let anchor = null, anchorTop = 0, firstChange = -1;
		for (let i = 0; i < items.length; i++) {
			if ((items[i].getAttribute("data-nsmax-lottery") === "yes") !== (plan[i] === "yes")) { firstChange = i; break; }
		}
		if (firstChange >= 0) {
			// 锚住改动位置下面、屏幕里第一条一直显示着的行（新露出来的行总是接在已查完的那一截末尾、缓存行的上面：
			// 让缓存行停在原处，刚露出来的那几行往上让）
			for (let i = firstChange + 1; i < items.length; i++) {
				if (plan[i] !== "yes" || items[i].getAttribute("data-nsmax-lottery") !== "yes") continue;
				const rect = items[i].getBoundingClientRect();
				if (rect.bottom <= 0) continue;
				if (rect.top < innerHeight) {
					anchor = items[i];
					anchorTop = nsmaxLotteryAnchorPin?.el === anchor && Math.abs(nsmaxLotteryAnchorPin.top - rect.top) < 3 ? nsmaxLotteryAnchorPin.top : rect.top;
				}
				break;
			}
		}
		for (let i = 0; i < items.length; i++) nsmaxSetAttr(items[i], "data-nsmax-lottery", plan[i]);
		if (anchor) {
			const moved = anchor.getBoundingClientRect().top - anchorTop;
			if (Math.abs(moved) >= 0.5) window.scrollBy({ top: moved, behavior: "instant" });
			nsmaxLotteryAnchorPin = { el: anchor, top: anchorTop };
		}
		nsmaxLotteryFailedIds = failed;
		// 识别中先不显示页码：不夹在一行行冒出来的帖子中间跟着往下跳（见 design.css）
		nsmaxFlag(document.documentElement, "data-nsmax-lottery-pending", pending > 0);
		const list = document.querySelector("#nsk-body-left ul.post-list:not(.topic-carousel-panel)");
		if (list) {
			let status = list.parentElement.querySelector(":scope > .nsmax-lottery-status");
			if (!status) {
				status = document.createElement("div");
				status.className = "nsmax-lottery-status";
				status.setAttribute("role", "status");
				list.after(status);
			}
			// 没查成的（网络出错）：说一声，给一个「重试」，不再一声不响地当成「不是」。
			// 站点限流过（后台先停 30 秒起，见 nsmaxPauseBackground）：还没查的先停着，说一声大概多久以后自己接着查，「重试」马上接着查
			const pauseLeft = nsmaxBackgroundPauseUntil() - Date.now();
			const paused = (pending > 0 || failed.length > 0) && pauseLeft > 0;
			const crawling = nsmaxLotteryCrawling && !paused && !pending && !failed.length && !shown;
			const filteredEmpty = activeOnly && !pending && !failed.length && shown > 0 && visibleActive === 0;
			const pauseText = pauseLeft >= 6e4 ? `约 ${Math.ceil(pauseLeft / 6e4)} 分钟` : `约 ${Math.max(10, Math.ceil(pauseLeft / 1e4) * 10)} 秒`;
			const text = paused ? `站点限流，${pauseText}后自动接着识别` : pending ? `正在识别抽奖帖 ${total - pending} / ${total}` : failed.length ? `有 ${failed.length} 篇没能识别（网络出错）` : crawling ? "正在从最新帖子中识别抽奖帖…" : filteredEmpty ? "这一页没有进行中的抽奖帖" : shown ? "" : "这一页没有抽奖帖";
			if (status.dataset.nsmaxText !== text) {
				status.dataset.nsmaxText = text;
				const parts = [text];
				if (paused || !pending && failed.length) {
					const retry = document.createElement("button");
					retry.type = "button";
					retry.className = "nsmax-lottery-retry";
					retry.textContent = "重试";
					retry.addEventListener("click", () => {
						nsmaxResumeBackground();
						for (const id of nsmaxLotteryFailedIds) nsmaxSpecialFailed.delete(id);
						if (nsmaxLotteryCtx) nsmaxLotteryView(nsmaxLotteryCtx);
					});
					parts.push(retry);
				} else if (filteredEmpty) {
					const showAll = document.createElement("button");
					showAll.type = "button";
					showAll.className = "nsmax-lottery-retry";
					showAll.textContent = "查看全部";
					showAll.addEventListener("click", () => {
						try { sessionStorage.setItem("nsmax:lottery-active-only", "0"); } catch {}
						nsmaxSyncLotteryActiveFilter();
						nsmaxFilterLotteryRows();
					});
					parts.push(showAll);
				}
				status.replaceChildren(...parts);
			}
			nsmaxFlag(status, "data-nsmax-busy", (pending > 0 || crawling) && !paused);
			// 这一页一条都不显示（识别中、没识别成、没有抽奖帖）：列表收成一条线，状态行接上去当卡片的下半截（见 design.css 第十四轮）
			nsmaxFlag(list, "data-nsmax-lottery-empty", (activeOnly ? visibleActive : shown) === 0);
			nsmaxFlag(status, "hidden", !pending && !failed.length && !crawling && !filteredEmpty && shown > 0);
		}
		return pending;
	}
	// 页码最后那个「… 100」是搜索结果的总页数，不是抽奖帖有几页：抽奖页里不显示（见 design.css）
	function nsmaxMarkLotteryPager() {
		for (const pager of document.querySelectorAll("#nsk-body-left .nsk-pager")) {
			const numbers = pager.querySelectorAll(".pager-pos");
			const last = numbers[numbers.length - 1];
			const gap = last?.previousElementSibling;
			const far = !!gap?.classList.contains("nsmax-pager-ellipsis");
			nsmaxFlag(last, "data-nsmax-lottery-far", far);
			nsmaxFlag(gap, "data-nsmax-lottery-far", far);
		}
	}
	// 查完一篇就刷新显示（列表标题前的「抽奖」标签；抽奖页里哪些行显示），但一帧最多刷一次（以前每查完一篇都把整页的行、标题各翻一遍）
	var nsmaxLotteryRefreshQueued = 0;
	function nsmaxLotteryRefresh() {
		if (nsmaxLotteryRefreshQueued) return;
		nsmaxLotteryRefreshQueued = requestAnimationFrame(() => {
			nsmaxLotteryRefreshQueued = 0;
			nsmaxPrizeBadges();
			if (nsmaxIsLotteryView()) nsmaxFilterLotteryRows();
		});
	}
	var nsmaxLotteryViewBusy = false;
	var nsmaxLotteryViewAgain = false;
	async function nsmaxLotteryView(ctx) {
		if (!nsmaxIsLotteryView()) return;
		nsmaxBindSpecialStorageSync();
		nsmaxLotteryCtx = ctx;
		document.documentElement.setAttribute("data-nsmax-lottery-view", "");
		nsmaxSyncLotteryActiveFilter();
		if (document.title !== "抽奖 - NodeSeek") document.title = "抽奖 - NodeSeek";
		// 顶栏搜索框不填「抽奖」：这一页是分类，不是搜索结果
		for (const input of document.querySelectorAll("header input[name=q], #search-site2")) if (input.value.trim() === NSMAX_LOTTERY_QUERY) input.value = "";
		// 本机按内容认出来、但搜索（只搜标题）没搜到的抽奖帖并进来
		// 并进来的行马上挂上「抽奖」（这一轮整理里挂标签在这之前，不等下一轮）
		if (nsmaxMergeLotteryRows()) nsmaxPrizeBadges();
		nsmaxMarkLotteryPager();
		const pending = nsmaxFilterLotteryRows();
		// 正在查：新冒出来的行（并进来的、自动翻页接上的）等这一轮查完接着查（以前会一直停在「正在识别」）
		if (nsmaxLotteryViewBusy) {
			nsmaxLotteryViewAgain = true;
			return;
		}
		if (nsmaxBackgroundPaused() && nsmaxAfterBackgroundPause("lottery-view", ctx, () => nsmaxLotteryView(ctx))) return;
		if (!pending) {
			nsmaxLotteryRecheckStale(ctx);
			nsmaxLotteryCrawlLater(ctx);
			return;
		}
		nsmaxLotteryViewBusy = true;
		nsmaxLotteryViewAgain = false;
		try {
			const checked = nsmaxSpecialChecked();
			const tried = new Set();
			const collect = () => Array.from(document.querySelectorAll("#nsk-body-left ul.post-list > li.post-list-item[data-nsmax-lottery='wait'] .post-title a[href*='/post-']"), (link) => link.getAttribute("href").match(/\/post-(\d+)/)?.[1]).filter((id, index, all) => id && !tried.has(id) && !checked.has(id) && !nsmaxSpecialFailed.has(id) && all.indexOf(id) === index);
			const ids = collect();
			// 前景「抽奖」分类走独立 scan 通道：首篇先单独探针确认未限流，通过后自动提速到最多 3 路有界并发（标准 3/150ms），
			// 所有标签页共用一个贴着限流的配额（每 10 秒 15 篇起，均匀发，见 nsmaxBgRate）；遇 429/503 先停 30 秒，停完自己接着查，也可以点「重试」
			let resolved = 0;
			let crawlKicked = false;
			const worker = async () => {
				while (!ctx.signal.aborted && !nsmaxBackgroundPaused()) {
					if (document.hidden) {
						await new Promise((resolve) => document.addEventListener("visibilitychange", resolve, { once: true }));
						continue;
					}
					if (!ids.length) ids.push(...collect());
					const id = ids.shift();
					if (!id) break;
					if (tried.has(id) || nsmaxSpecialChecked().has(id)) continue;
					tried.add(id);
					if (await nsmaxCheckSpecialPost(ctx, id, null, "scan") === "limited") break;
					resolved++;
					nsmaxLotteryRefresh();
					// 首屏 ~10 篇有结论后即可并行发现标题不含「抽奖」的新帖，不必干等整页 50 篇扫完
					if (!crawlKicked && resolved >= 10 && !ctx.signal.aborted && !nsmaxBackgroundPaused()) {
						crawlKicked = true;
						nsmaxLotteryCrawlLater(ctx);
					}
				}
			};
			await Promise.all(Array.from({ length: Math.min(3, Math.max(1, ids.length)) }, () => worker()));
		} finally {
			nsmaxLotteryViewBusy = false;
			nsmaxFlushSpecialChecked();
			cancelAnimationFrame(nsmaxLotteryRefreshQueued);
			nsmaxLotteryRefreshQueued = 0;
			nsmaxPrizeBadges();
			nsmaxFilterLotteryRows();
		}
		if (ctx.signal.aborted) return;
		// 被限流停下了：停完接着查；这一轮里又有新行冒出来：再来一轮
		if (nsmaxAfterBackgroundPause("lottery-view", ctx, () => nsmaxLotteryView(ctx))) return;
		if (nsmaxLotteryViewAgain) {
			nsmaxLotteryViewAgain = false;
			// 只有真冒出了新的待查行才再来一轮；否则接着往下（预取下一页、复查、读新帖子）
			if (nsmaxFilterLotteryRows() > 0) {
				nsmaxLotteryView(ctx);
				return;
			}
		}
		// 这一页查完了：下一页在后台先查掉，点「下一页」时直接显示
		const next = document.querySelector("#nsk-body-left .nsk-pager a.pager-next[href]");
		if (next && !ctx.signal.aborted && !nsmaxBackgroundPaused()) nsmaxWhenIdle("lottery-next", () => nsmaxPrefetchLotteryPage(ctx, next.getAttribute("href")));
		nsmaxLotteryRecheckStale(ctx);
		nsmaxLotteryCrawlLater(ctx);
	}
	// 「抽奖」页上查过不是、但 30 分钟以上没再查过的（2026-11-01：楼主常常先发帖、过几分钟才编辑补上开奖链接，刚发出来时查过一次「不是」
	// 就一直藏着）：在后台再查一遍，一次打开页面最多 6 篇、从上往下。已经显示的行不等它们；认出来就按顺序接上
	var nsmaxLotteryStaleAt = "";
	async function nsmaxLotteryRecheckStale(ctx) {
		if (nsmaxLotteryStaleAt === location.href || ctx.signal.aborted || nsmaxBackgroundPaused()) return;
		nsmaxLotteryStaleAt = location.href;
		const checked = nsmaxSpecialChecked(), known = nsmaxSpecialPostMap();
		const ids = [...new Set(Array.from(document.querySelectorAll("#nsk-body-left ul.post-list > li.post-list-item[data-nsmax-lottery='no'] .post-title a[href*='/post-']"), (link) => link.getAttribute("href").match(/\/post-(\d+)/)?.[1]))]
			.filter((id) => id && checked.has(id) && !known.has(id) && Date.now() - checked.get(id) >= 30 * 60e3 && !nsmaxSpecialFailed.has(id)).slice(0, 6);
		if (!ids.length) return;
		await nsmaxPageReady(1500);
		while (ids.length && !ctx.signal.aborted && !document.hidden && !nsmaxBackgroundPaused()) {
			if (await nsmaxCheckSpecialPost(ctx, ids.shift(), null, "low") === "limited") {
				// 被限流：这一页下次（停完以后重新进来时）再复查
				nsmaxLotteryStaleAt = "";
				break;
			}
			nsmaxLotteryRefresh();
		}
		nsmaxFlushSpecialChecked();
	}
	// 抽奖页查完当前页后，把下一页里没查过的帖子在后台低优先级查掉，翻到下一页时大多已经有结论，直接显示。一次最多查 25 篇。
	// 站内搜索要登录，没登录不查；省流量模式、2G 网络下不查；页面切到后台、站点限流过（后台暂停中）就停。
	// 2026-10-24：别的页面上不再每 30 分钟在后台查一遍「抽奖」搜索第一页和「新帖子」列表（一次几十篇，站点开始限流）
	var NSMAX_LOTTERY_INDEX_KEY = "nsmax:lottery-index-at";
	function nsmaxLotteryIndexReady(commit = false) {
		if (!unsafeWindow$1.__config__?.user) return false;
		try {
			if (Date.now() - (Number(localStorage.getItem(NSMAX_LOTTERY_INDEX_KEY)) || 0) < 10 * 60e3) return false;
			if (commit) localStorage.setItem(NSMAX_LOTTERY_INDEX_KEY, String(Date.now()));
			return true;
		} catch {
			return false;
		}
	}
	function nsmaxLotteryIndexReset(value) {
		try {
			if (value) localStorage.setItem(NSMAX_LOTTERY_INDEX_KEY, String(value));
			else localStorage.removeItem(NSMAX_LOTTERY_INDEX_KEY);
		} catch {}
	}
	function nsmaxLotteryCrawlLater(ctx) {
		if (document.readyState === "loading" || nsmaxLotteryCrawling || ctx.signal.aborted || document.hidden || nsmaxBackgroundPaused()) return;
		if (navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType || "")) return;
		const current = document.querySelector("#nsk-body-left .nsk-pager :is(.pager-cur, [data-nsmax-pg-cur])");
		if (current && current.textContent.trim() !== "1") return;
		if (!nsmaxLotteryIndexReady(false)) return;
		nsmaxWhenIdle("lottery-crawl", () => nsmaxCrawlNewPosts(ctx));
	}
	async function nsmaxPrefetchLotteryPage(ctx, url) {
		if (!unsafeWindow$1.__config__?.user || navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType || "") || ctx.signal.aborted || document.hidden || nsmaxBackgroundPaused()) return;
		let html = "";
		try {
			html = await ctx.request(url, { responseType: "text", signal: ctx.signal, priority: "low" });
		} catch {
			return;
		}
		const doc = new DOMParser().parseFromString(html, "text/html");
		const checked = nsmaxSpecialChecked(), known = nsmaxSpecialPostMap();
		const seen = new Set();
		const todo = [];
		for (const item of doc.querySelectorAll("ul.post-list > li.post-list-item")) {
			const id = item.querySelector(".post-title a[href*='/post-']")?.getAttribute("href")?.match(/\/post-(\d+)/)?.[1];
			if (!id || seen.has(id) || checked.has(id) || known.has(id)) continue;
			seen.add(id);
			todo.push([id, item]);
			if (todo.length >= 25) break;
		}
		while (todo.length && !ctx.signal.aborted && !document.hidden && !nsmaxBackgroundPaused()) {
			const [id, item] = todo.shift();
			if (nsmaxSpecialChecked().has(id)) continue;
			await nsmaxCheckSpecialPost(ctx, id, item, "low");
		}
		nsmaxFlushSpecialChecked();
	}
	// 2026-11-24：站内搜索只搜标题，标题不含「抽奖」但含 /lucky?… 开奖链接的抽奖帖搜不到。
	// 停留在「抽奖」分类第一页时（每 10 分钟最多一次），读一眼「新帖子」列表，走 scan 通道快速核对未查过的帖子并实时并入「抽奖」分类。
	// 2026-11-28：「新帖子」一直往后翻到上次读过的地方（最多 3 页，第一次只读第 1 页）；再搜一下标题里写「开奖」的
	// （「速抽」「黑五第三弹：开奖…」这类标题没有「抽奖」两个字），只要不比这一页最旧的还旧的。一次最多核对 40 篇，标题像抽奖的先查；
	// 列表一页都没读到（被限流、断网）就不算读过，停完或者下次打开马上再来
	var NSMAX_LOTTERY_CRAWL_KEY = "nsmax:lottery-crawl-upto";
	var NSMAX_LOTTERY_EXTRA_QUERIES = ["开奖"];
	async function nsmaxCrawlNewPosts(ctx) {
		if (nsmaxLotteryCrawling || !nsmaxIsLotteryView() || ctx.signal.aborted || document.hidden || nsmaxBackgroundPaused()) return;
		if (navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType || "")) return;
		const current = document.querySelector("#nsk-body-left .nsk-pager :is(.pager-cur, [data-nsmax-pg-cur])");
		if (current && current.textContent.trim() !== "1") return;
		let previousGate = 0;
		try { previousGate = Number(localStorage.getItem(NSMAX_LOTTERY_INDEX_KEY)) || 0; } catch {}
		if (!nsmaxLotteryIndexReady(true)) return;
		nsmaxLotteryCrawling = true;
		nsmaxFilterLotteryRows();
		let fetched = false, finished = false;
		try {
			const checked = nsmaxSpecialChecked(), known = nsmaxSpecialPostMap(), rows = nsmaxLotteryRows();
			const priority = [], rest = [], seen = new Set();
			const idOf = (item) => item.querySelector(".post-title a[href*='/post-']")?.getAttribute("href")?.match(/\/post-(\d+)/)?.[1];
			const pinned = (item) => !!item.querySelector(".post-title :is(svg.pined, use[href='#pin'])");
			let remembered = 0;
			const take = (doc, floor = 0) => {
				for (const item of doc.querySelectorAll("ul.post-list > li.post-list-item")) {
					const id = idOf(item);
					if (!id || seen.has(id)) continue;
					seen.add(id);
					if (floor && Number(id) < floor) continue;
					if ((known.get(id) || "").split(",").includes("lottery")) {
						if (!rows.has(id)) {
							nsmaxRememberLotteryRow(item);
							remembered++;
						}
					} else if (!checked.has(id) && !nsmaxSpecialFailed.has(id)) {
						const titleText = item.querySelector(".post-title a[href*='/post-']")?.textContent || "";
						if (NSMAX_LOTTERY_HINT.test(titleText) || NSMAX_GIVEAWAY_HINT.test(titleText)) priority.push([id, item]);
						else rest.push([id, item]);
					}
				}
			};
			const read = async (url) => {
				try {
					const html = await ctx.request(url, { responseType: "text", signal: ctx.signal, priority: "scan" });
					fetched = true;
					return new DOMParser().parseFromString(html, "text/html");
				} catch {
					return null;
				}
			};
			// 1. 「新帖子」：从第 1 页往后翻，翻到上次读过的最新那篇为止
			let upto = 0;
			try { upto = Number(localStorage.getItem(NSMAX_LOTTERY_CRAWL_KEY)) || 0; } catch {}
			let url = "/?sortBy=postTime", newest = 0, reached = false;
			for (let page = 0; page < 3 && url && !reached && !ctx.signal.aborted && !nsmaxBackgroundPaused(); page++) {
				const doc = await read(url);
				if (!doc) break;
				const ids = Array.from(doc.querySelectorAll("ul.post-list > li.post-list-item"), (item) => pinned(item) ? 0 : Number(idOf(item)) || 0).filter(Boolean);
				if (!ids.length) break;
				if (!page) newest = Math.max(...ids);
				take(doc);
				reached = !upto || Math.min(...ids) <= upto;
				url = doc.querySelector(".nsk-pager a.pager-next[href]")?.getAttribute("href") || "";
			}
			// 2. 标题里写「开奖」的：只要这一页时间范围里的（更早的属于后面几页）
			const pageIds = Array.from(document.querySelectorAll("#nsk-body-left ul.post-list:not(.topic-carousel-panel) > li.post-list-item:not([data-nsmax-lottery-merged])"), (item) => pinned(item) ? 0 : Number(idOf(item)) || 0).filter(Boolean);
			const floor = pageIds.length ? Math.min(...pageIds) : 0;
			for (const query of NSMAX_LOTTERY_EXTRA_QUERIES) {
				if (ctx.signal.aborted || nsmaxBackgroundPaused()) break;
				const doc = await read("/search?q=" + encodeURIComponent(query));
				if (doc) take(doc, floor);
			}
			const applyMerged = () => {
				if (!nsmaxIsLotteryView() || !nsmaxMergeLotteryRows()) return;
				nsmaxProcessPostListRows();
				nsmaxApplyChineseTimes();
				nsmaxPrizeBadges();
				const list = document.querySelector("#nsk-body-left ul.post-list:not(.topic-carousel-panel)");
				if (list) nsmaxBindPreviewScope?.(list);
				nsmaxFilterLotteryRows();
			};
			if (remembered) applyMerged();
			const all = [...priority, ...rest];
			const todo = all.slice(0, 40);
			let limited = false;
			const worker = async () => {
				while (todo.length && !ctx.signal.aborted && !document.hidden && !nsmaxBackgroundPaused()) {
					const [id, item] = todo.shift();
					if (nsmaxSpecialChecked().has(id)) continue;
					if (await nsmaxCheckSpecialPost(ctx, id, item, "scan") === "limited") {
						limited = true;
						break;
					}
					applyMerged();
				}
			};
			await Promise.all(Array.from({ length: Math.min(2, todo.length) }, () => worker()));
			finished = fetched && !limited && !todo.length && !ctx.signal.aborted;
			// 这一轮都查完了就记下读到了哪儿，下次从这里往后翻（隔得太久、3 页没翻到上次的地方，中间那段就不补了）
			if (finished && newest) {
				try { localStorage.setItem(NSMAX_LOTTERY_CRAWL_KEY, String(newest)); } catch {}
			}
		} finally {
			nsmaxLotteryCrawling = false;
			// 被限流打断：不算读过，停完自己接着来；一页列表都没读到（断网、站点出错）：2 分钟后再试，不是每次整理页面都读一遍
			if (!finished && nsmaxBackgroundPaused()) {
				nsmaxLotteryIndexReset(previousGate);
				nsmaxAfterBackgroundPause("lottery-view", ctx, () => nsmaxLotteryView(ctx));
			} else if (!fetched) nsmaxLotteryIndexReset(Date.now() - 8 * 60e3);
			nsmaxFlushSpecialChecked();
			if (nsmaxIsLotteryView()) nsmaxFilterLotteryRows();
		}
	}
	// 认出来的抽奖帖在列表上的样子（标题、作者、版块、浏览 / 回复数、最后回复、时间），记在本机，最多 400 篇（编号最大的那些）
	var NSMAX_LOTTERY_ROWS_KEY = "nsmax:lottery-rows";
	var nsmaxLotteryRowsMap;
	function nsmaxLotteryRows() {
		if (nsmaxLotteryRowsMap) return nsmaxLotteryRowsMap;
		nsmaxLotteryRowsMap = new Map();
		try {
			for (const [id, row] of Object.entries(JSON.parse(localStorage.getItem(NSMAX_LOTTERY_ROWS_KEY) || "{}"))) if (/^\d+$/.test(id) && row && typeof row.t === "string") nsmaxLotteryRowsMap.set(id, row);
		} catch {}
		return nsmaxLotteryRowsMap;
	}
	function nsmaxRememberLotteryRow(item) {
		const link = item?.querySelector(".post-title a[href*='/post-']");
		const id = link?.getAttribute("href")?.match(/\/post-(\d+)/)?.[1];
		if (!id) return;
		const info = item.querySelector(".post-info");
		const uid = (el) => el?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1] || "";
		const digits = (el) => (el?.textContent || "").replace(/\D/g, "");
		const author = info?.querySelector(".info-author a[href*='/space/']");
		const last = info?.querySelector(".info-last-commenter a[href*='/space/']");
		const time = info?.querySelector("a.info-last-comment-time");
		const stamp = time?.querySelector("time");
		const category = info?.querySelector("a.post-category") || info?.querySelector("a.info-item[href*='/categories/']");
		const row = {
			t: link.textContent.trim(), u: uid(author) || uid(item.querySelector(":scope > a[href*='/space/']")), n: author?.textContent.trim() || "",
			v: digits(info?.querySelector(".info-views")), r: digits(info?.querySelector(".info-comments-count")),
			lu: uid(last), ln: last?.textContent.trim() || "",
			th: time?.getAttribute("href") || "", td: stamp?.getAttribute("datetime") || "", tt: stamp?.getAttribute("title") || "",
			c: category?.getAttribute("href") || "", cn: category?.textContent.trim() || ""
		};
		const map = nsmaxLotteryRows();
		if (JSON.stringify(map.get(id)) === JSON.stringify(row)) return;
		map.set(id, row);
		if (map.size > 400) map.delete([...map.keys()].reduce((a, b) => Number(a) < Number(b) ? a : b));
		try { localStorage.setItem(NSMAX_LOTTERY_ROWS_KEY, JSON.stringify(Object.fromEntries(map))); } catch {}
	}
	// 直接点开帖子或悬停预览时，若列表尚未记录过该帖，则从帖子详情页补记列表行，确保无「抽奖」标题的帖子也能并入「抽奖」分类
	function nsmaxRememberLotteryFromPost(id, root = document) {
		const key = String(id || "");
		const post = root?.querySelector?.(".nsk-post");
		if (!key || !post) return;
		const titleEl = post.querySelector(".post-title a[href*='/post-']");
		let titleText = (titleEl?.textContent || "").trim();
		if (!titleText) {
			const rawTitle = post.querySelector(".post-title h1, .post-title")?.cloneNode(true);
			rawTitle?.querySelectorAll(".nsmax-prize-badge, .nsmax-ended-badge, .nsmax-joined-badge, .nsmax-replied-badge, .nsmax-poll-badge, [data-nsmax-lock], .nsmax-topic-pages").forEach((el) => el.remove());
			titleText = (rawTitle?.textContent || "").replace(/\s+/g, " ").trim();
		}
		if (!titleText) return;
		const prev = nsmaxLotteryRows().get(key) || {};
		// 列表上记过的行（回复数、最后回复时间来自列表）不拿帖子页这一页的楼层数、发帖时间覆盖
		if (prev.th) return;
		const uid = (el) => el?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1] || "";
		const author = post.querySelector(".nsk-content-meta-info .author-info a.author-name, .author-info a[href*='/space/'], a[href*='/space/']");
		const stamp = post.querySelector(".date-created time, .nsk-content-meta-info time");
		const category = post.querySelector(".content-category a[href*='/categories/'], a[href*='/categories/']");
		const configData = root === document ? unsafeWindow$1.__config__?.postData : null;
		const floors = Array.from(root.querySelectorAll("ul.comments > li.content-item[id]"), (li) => Number(li.id)).filter((n) => Number.isFinite(n) && n > 0);
		const replyCount = Number.isFinite(Number(configData?.commentCount)) ? String(configData.commentCount) : floors.length ? String(Math.max(...floors)) : (prev.r || "");
		const row = {
			t: titleText,
			u: uid(author) || prev.u || "",
			n: author?.textContent.trim() || prev.n || "",
			v: Number.isFinite(Number(configData?.views)) ? String(configData.views) : (prev.v || ""),
			r: replyCount,
			lu: prev.lu || "",
			ln: prev.ln || "",
			th: prev.th || "",
			td: stamp?.getAttribute("datetime") || prev.td || "",
			tt: stamp?.getAttribute("title") || stamp?.textContent.trim() || prev.tt || "",
			c: category?.getAttribute("href") || prev.c || "",
			cn: category?.textContent.trim() || prev.cn || ""
		};
		const map = nsmaxLotteryRows();
		if (JSON.stringify(map.get(key)) === JSON.stringify(row)) return;
		map.set(key, row);
		if (map.size > 400) map.delete([...map.keys()].reduce((a, b) => Number(a) < Number(b) ? a : b));
		try { localStorage.setItem(NSMAX_LOTTERY_ROWS_KEY, JSON.stringify(Object.fromEntries(map))); } catch {}
	}
	// 按记下的样子拼一行站点原样的列表行（和站点输出的结构一样，之后换图标、排顺序、中文时间都照常）
	function nsmaxLotteryRowElement(id, row) {
		const make = (tag, attrs = {}, ...children) => {
			const el = document.createElement(tag);
			for (const [key, value] of Object.entries(attrs)) if (value !== "") el.setAttribute(key, value);
			el.append(...children);
			return el;
		};
		const item = make("li", { class: "post-list-item" });
		item.setAttribute("data-nsmax-lottery-merged", "");
		if (row.u) item.append(make("a", { href: `/space/${row.u}` }, make("img", { src: `/avatar/${row.u}.png`, alt: row.n, "data-uid": row.u, class: "avatar-normal" })));
		const info = make("div", { class: "post-info" });
		if (row.u) info.append(make("span", { class: "info-item info-author" }, make("a", { href: `/space/${row.u}` }, row.n)));
		if (row.v) info.append(make("span", { class: "info-item info-views" }, make("span", { title: `${row.v} views` }, row.v)));
		if (row.r) info.append(make("span", { class: "info-item info-comments-count", title: `${row.r} comments` }, make("span", { title: `${row.r} comments` }, row.r)));
		if (row.lu) info.append(make("span", { class: "info-item info-last-commenter" }, make("a", { href: `/space/${row.lu}` }, row.ln)));
		if (row.td) info.append(make("a", { href: row.th || `/post-${id}-1`, class: "info-item info-last-comment-time" }, make("time", { title: row.tt, datetime: row.td }, row.tt || row.td)));
		if (row.c) info.append(make("a", { href: row.c, class: "info-item post-category" }, row.cn));
		item.append(make("div", { class: "post-list-content" }, make("div", { role: "heading", "aria-level": "3", class: "post-title" }, make("a", { href: `/post-${id}-1` }, row.t)), info));
		return item;
	}
	// 「抽奖」分类：本机认出来、但站内搜索「抽奖」没搜到的抽奖帖（标题里没写「抽奖」的）按编号插进列表——
	// 第一页插不比这一页最旧的那篇还旧的，外加还没到开奖时间的（不管多早发的，2026-11-28）；
	// 后面几页插编号落在这一页范围里的（上界是前一页最旧的那篇，翻过来时记下的；直接打开的就用这一页最新的那篇）。插进来的行和别的行一样按顺序显示
	function nsmaxMergeLotteryRows(parsed) {
		const list = document.querySelector("#nsk-body-left ul.post-list:not(.topic-carousel-panel)");
		if (!list || (parsed ? !parsed(list) : document.readyState === "loading")) return 0;
		const current = document.querySelector("#nsk-body-left .nsk-pager :is(.pager-cur, [data-nsmax-pg-cur])");
		const page = Number(current?.textContent.trim()) || 1;
		const idOf = (item) => Number(item.querySelector(".post-title a[href*='/post-']")?.getAttribute("href")?.match(/\/post-(\d+)/)?.[1] || 0);
		// 置顶帖（编号小，不按时间排在最前面）、自己并进来的行不参与比较
		const pinned = (item) => !!item.querySelector(".post-title :is(svg.pined, use[href='#pin'])");
		const items = Array.from(list.querySelectorAll(":scope > li.post-list-item"));
		const present = new Set(items.map(idOf));
		const own = items.filter((item) => !pinned(item) && !item.hasAttribute("data-nsmax-lottery-merged")).map(idOf).filter(Boolean);
		if (page > 1 && !own.length) return 0;
		const oldest = own.length ? Math.min(...own) : Infinity;
		let floors = {};
		try { floors = JSON.parse(sessionStorage.getItem("nsmax:lottery-page-floors") || "{}") || {}; } catch {}
		if (own.length && floors[page] !== oldest) {
			floors[page] = oldest;
			try { sessionStorage.setItem("nsmax:lottery-page-floors", JSON.stringify(floors)); } catch {}
		}
		const upper = page === 1 ? Infinity : Number(floors[page - 1]) || Math.max(...own) + 1;
		const known = nsmaxSpecialPostMap(), times = nsmaxLotteryTimes(), now = Date.now();
		const ended = nsmaxLotteryEnded();
		const active = (id, row) => (times.get(id) || 0) > now && !ended.has(id) && !nsmaxLotteryTitleEnded(row.t);
		const adding = [...nsmaxLotteryRows()].filter(([id, row]) => {
			const n = Number(id);
			if (present.has(n) || !(known.get(id) || "").split(",").includes("lottery")) return false;
			// 第一页已经放了的「还在进行」就不在后面几页再放一次
			if (page === 1) return oldest === Infinity || n >= oldest || active(id, row);
			return n >= oldest && n < upper && !active(id, row);
		}).sort((a, b) => Number(b[0]) - Number(a[0]));
		if (!adding.length) return 0;
		// 插在屏幕上方会把正在看的内容往下推：记下屏幕里第一行的位置，插完把页面滚回去（Safari 没有浏览器自带的滚动锚定；顶部首帧不量尺寸以免提前排版）
		const anchor = scrollY > 0 ? items.find((item) => item.getBoundingClientRect().bottom > 0) : null;
		const top = anchor?.getBoundingClientRect().top;
		for (const [id, row] of adding) {
			let before = null;
			for (const item of list.children) {
				if (!item.matches("li.post-list-item") || pinned(item)) continue;
				if (idOf(item) < Number(id)) { before = item; break; }
			}
			list.insertBefore(nsmaxLotteryRowElement(id, row), before);
		}
		if (anchor && top !== undefined && scrollY > 0) {
			const moved = anchor.getBoundingClientRect().top - top;
			// 一步到位（html 上有 scroll-behavior: smooth，不写 behavior 就成了慢慢滑回去，插进来的行先把内容顶下去一截才回来）
			if (moved) window.scrollBy({ top: moved, behavior: "instant" });
		}
		return adding.length;
	}
	// NQ（NodeQuality 测机）入口：顶栏「精华」后面（以前在列表工具条右边）
	function nsmaxNqLink(className) {
		const link = document.createElement("a");
		link.className = className;
		link.href = "https://nodequality.com";
		link.target = "_blank";
		link.rel = "noopener noreferrer";
		link.title = "NodeQuality 测机";
		// 2026-10-18 第八批：照 sb.sb 顶栏「论坛应用」按钮做成黄底深色字，图标换成单色的阶梯「N」（NodeQuality 标志的形状，跟字一个颜色）；
		// 原来那张彩色小图是白底的，放在黄底上会露出一块白方块，深色模式下又看不清
		const ns = "http://www.w3.org/2000/svg";
		const icon = document.createElementNS(ns, "svg");
		icon.setAttribute("class", "nsmax-nq-icon");
		icon.setAttribute("viewBox", "0 0 16 16");
		icon.setAttribute("fill", "currentColor");
		icon.setAttribute("aria-hidden", "true");
		for (const [x, y, w, h] of [[1.5, 1, 3, 14], [11.5, 1, 3, 14], [4.5, 1, 2, 3.8], [6.2, 4.8, 2, 3.2], [7.8, 8, 2, 3.4], [9.5, 11.2, 2, 3.8]]) {
			const rect = document.createElementNS(ns, "rect");
			rect.setAttribute("x", String(x));
			rect.setAttribute("y", String(y));
			rect.setAttribute("width", String(w));
			rect.setAttribute("height", String(h));
			icon.append(rect);
		}
		const text = document.createElement("span");
		text.textContent = "NQ";
		link.append(icon, text);
		return link;
	}
	var nsmaxCommentLuckyPage = "";
	var nsmaxCommentLucky = "";
	var nsmaxCommentLuckyTime = 0;
	function nsmaxPrizeBadges(parsed) {
		const postId = location.pathname.match(/^\/post-(\d+)/)?.[1];
		const op = postId && document.querySelector(".nsk-post article.post-content");
		if (op && (!parsed || parsed(op))) {
			const kinds = nsmaxSpecialKindsOf(op, postId);
			if (!kinds.includes("poll") && document.querySelector("#nsk-body-left .vote-panel[data-nsmax-detached]")) kinds.push("poll");
			let time = nsmaxLotteryTimeOf(op, postId);
			// 主帖里只引用、推荐别的帖子的开奖链接不算本帖是抽奖帖（那张卡片照样画，写「见原帖」）；时间也只认本帖的；完整评论每页只读一次。
			const comments = document.querySelector(".comment-container");
			const commentsReady = !parsed || document.readyState !== "loading" || !!(comments && parsed(comments));
			if (!time && commentsReady && nsmaxCommentLuckyPage !== location.pathname) {
				nsmaxCommentLuckyPage = location.pathname;
				nsmaxCommentLucky = "";
				nsmaxCommentLuckyTime = 0;
				const params = nsmaxCommentLuckyParams(document, postId);
				if (params) {
					nsmaxCommentLucky = postId;
					nsmaxCommentLuckyTime = params.time;
				}
			}
			if (nsmaxCommentLucky === postId) {
				if (!kinds.includes("lottery")) kinds.push("lottery");
				time ||= nsmaxCommentLuckyTime;
			}
			const opTitle = document.querySelector(".nsk-post .post-title a[href*='/post-']")?.textContent || "";
			const linked = kinds.includes("lottery");
			const text = !linked && nsmaxIsTextLottery(opTitle, op);
			if (text) kinds.push("lottery", "text");
			nsmaxRememberSpecialPost(postId, kinds);
			if (!text && document.readyState !== "loading") nsmaxDropTextLottery(postId, linked);
			nsmaxRememberLotteryTime(postId, time);
			// 整页解析完才算「查过」：解析到一半时正文还不全，记成「不是」以后就不会再认
			if (document.readyState !== "loading") {
				nsmaxMarkSpecialChecked(postId);
				// 只纠正与正文外帖链接时间吻合的旧污染。第一页未见链接不能证明缓存无效，链接可能在后续评论页。
				if (!time && nsmaxCommentLuckyPage === location.pathname && /^\/post-\d+(?:-1)?$/.test(location.pathname)) {
					nsmaxForgetForeignLotteryTime(postId, op);
					if (!kinds.includes("lottery")) nsmaxForgetForeignLottery(postId, op);
				}
				if (kinds.includes("lottery")) {
					nsmaxNoteLotteryEnded(postId, opTitle, op);
					const row = nsmaxListRowOf(postId);
					if (row) nsmaxRememberLotteryRow(row);
					else nsmaxRememberLotteryFromPost(postId, document);
				}
			}
		}
		nsmaxQueryEach([".post-list-item .post-title", ".nsk-post>.post-title h1"], nsmaxPrizeBadgeTitle);
	}
	// 一个标题（列表的一行、帖子页的大标题）前面的「抽奖 / 已结束」小标
	function nsmaxPrizeBadgeTitle(title) {
		const link = title.querySelector("a");
		if (!link || nsmaxLateRows && title.closest(nsmaxLateRows)) return;
		// 交易 / 拼车小标（【出】【收】【车找人】……）2026-11-09 按用户要求整类去掉，标题原样显示
		const id = (link.getAttribute("href") || "").match(/\/post-(\d+)/)?.[1] || location.pathname.match(/^\/post-(\d+)/)?.[1];
		// 列表与帖子详情页均不再在标题前挂「投票」小标，只保留「抽奖 / 已结束」。
		const lottery = (id && nsmaxSpecialPostMap().get(id) || "").split(",").includes("lottery");
		nsmaxTopicBadge(title, link, "nsmax-poll-badge", "投票", false);
		// 到了开奖时间（sb.sb .lottery-badge-done + .special-ended）：「抽奖」变成细线框灰字，后面多一个「已结束」
		const time = lottery ? nsmaxLotteryTimes().get(id) : 0;
		const ended = lottery && ((!!time && time <= Date.now()) || nsmaxLotteryEnded().has(id) || nsmaxLotteryTitleEnded(link.textContent));
		const rowItem = title.closest("li.post-list-item");
		if (rowItem) nsmaxFlag(rowItem, "data-nsmax-lottery-ended", ended);
		const badge = nsmaxTopicBadge(title, link, "nsmax-prize-badge", "抽奖", lottery);
		if (badge) {
			nsmaxFlag(badge, "data-ended", ended);
			const tip = time > 0 ? nsmaxLotteryBadgeTip(time) : ended ? "抽奖已结束" : "";
			if (tip) nsmaxSetAttr(badge, "title", tip);
			else nsmaxDropAttr(badge, "title");
		}
		nsmaxTopicBadge(title, link, "nsmax-ended-badge", "已结束", lottery && ended);
	}
	// 投票保留原生表单与事件，只整理为主楼下方的独立卡片。
	var nsmaxPollSequence = 0;
	var nsmaxPollObservers = new WeakMap();
	var nsmaxPollArticleObservers = new WeakMap();
	var nsmaxPollArticleAborts = new WeakSet();
	function nsmaxWatchPollMount(signal) {
		const contentItem = document.querySelector("#nsk-body-left .nsk-post > .content-item");
		if (!contentItem) return;
		let observer = nsmaxPollArticleObservers.get(contentItem);
		if (!observer) {
			observer = new MutationObserver((records) => {
				let hasVote = false;
				let hasMenu = false;
				for (const record of records) {
					for (const node of record.addedNodes) {
						if (node.nodeType !== 1) continue;
						if (!hasVote && (node.matches(".vote-panel") || node.querySelector(".vote-panel"))) hasVote = true;
						if (!hasMenu && (node.matches(".comment-menu, .menu-item") || node.querySelector(".comment-menu"))) hasMenu = true;
					}
				}
				if (hasMenu) {
					const menu = contentItem.querySelector(":scope > .comment-menu");
					if (menu) nsmaxCleanPostActions(menu);
					else nsmaxCleanPostActions();
				}
				if (hasVote) nsmaxPreparePolls(contentItem, signal);
				if (hasMenu || hasVote) observer.takeRecords();
			});
			observer.observe(contentItem, { childList: true, subtree: true });
			nsmaxPollArticleObservers.set(contentItem, observer);
		}
		if (signal && !nsmaxPollArticleAborts.has(observer)) {
			nsmaxPollArticleAborts.add(observer);
			signal.addEventListener("abort", () => { observer.disconnect(); nsmaxPollArticleObservers.delete(contentItem); }, { once: true });
		}
	}
	function nsmaxEnsurePollSkeleton(heading) {
		const panel = heading?.parentElement;
		let box = panel?.querySelector(":scope > .nsmax-poll-skeleton");
		if (box || !panel) return box;
		box = document.createElement("div");
		box.className = "nsmax-poll-skeleton";
		box.setAttribute("aria-hidden", "true");
		for (const cls of ["nsmax-poll-skel-title", "nsmax-poll-skel-choice", "nsmax-poll-skel-choice", "nsmax-poll-skel-btn"]) {
			const bar = document.createElement("span");
			bar.className = "nsmax-skeleton-line " + cls;
			box.append(bar);
		}
		heading.after(box);
		return box;
	}
	function nsmaxPreparePolls(root = document, signal) {
		if (root === document) nsmaxWatchPollMount(signal);
		for (const panel of root.matches?.(".vote-panel") ? [root] : root.querySelectorAll("#nsk-body-left .vote-panel")) {
			const form = panel.querySelector("form.pure-form");
			if (!form) continue;
			if (!nsmaxPollObservers.has(panel)) {
				const observer = new MutationObserver(() => nsmaxPreparePolls(panel));
				observer.observe(panel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["title", "class", "checked", "style"] });
				nsmaxPollObservers.set(panel, observer);
				form.addEventListener("change", () => nsmaxPreparePolls(panel), { signal });
				signal?.addEventListener("abort", () => { observer.disconnect(); nsmaxPollObservers.delete(panel); }, { once: true });
			}
			const post = panel.closest(".nsk-post");
			if (post && panel.closest("article.post-content") === post.querySelector("article.post-content")) {
				let after = post;
				while (after.nextElementSibling?.matches(".vote-panel[data-nsmax-detached]")) after = after.nextElementSibling;
				after.after(panel);
				panel.setAttribute("data-nsmax-detached", "");
			}
			let heading = panel.querySelector(":scope > .nsmax-poll-head");
			if (!heading) {
				heading = document.createElement("div");
				heading.className = "nsmax-poll-head";
				const title = document.createElement("strong");
				title.textContent = "投票";
				const summary = document.createElement("span");
				summary.className = "nsmax-poll-total";
				heading.append(title, summary);
				panel.prepend(heading);
			}
			let total = 0;
			const stats = Array.from(form.querySelectorAll(".vote-stat"));
			let complete = stats.length > 0;
			for (const stat of stats) {
				const bar = stat.querySelector(".vote-stat-count-bar");
				const value = stat.querySelector(".vote-stat-count-value");
				const count = Number((value?.textContent || "").trim().replace(/,/g, ""));
				if (value && Number.isSafeInteger(count) && count >= 0) total += count;
				else complete = false;
				if (value) nsmaxSetAttr(value, "data-nsmax-pct", (bar?.getAttribute("title") || bar?.textContent || "").trim());
				nsmaxFlag(stat, "data-nsmax-mine", stat.classList.contains("voted") && !!stat.querySelector("input:checked"));
			}
			// 站点在投票下面用一行灰字写 App 深链接和「（公开投票）」：深链接网页上用不上，整行由 CSS 收起，公开 / 匿名挪到总票数前面
			const kind = Array.from(panel.querySelectorAll("form > div")).map(div => div.textContent.match(/[(（]\s*((?:公开|匿名)投票)\s*[)）]/)?.[1]).find(Boolean);
			const head = panel.querySelector("form > h2");
			const hasMask = !!form.querySelector(".skeleton.form-mask");
			const hasError = !!form.querySelector(".vote-error");
			const hasContent = hasError || !!(head?.textContent || "").trim() || stats.some((stat) => stat.classList.contains("voted") || !!(stat.querySelector(".vote-item-text")?.textContent || "").trim());
			const loading = !hasContent || hasMask && !panel.hasAttribute("data-nsmax-poll-ready");
			if (hasContent && !hasMask) nsmaxSetAttr(panel, "data-nsmax-poll-ready", "");
			nsmaxFlag(panel, "data-nsmax-poll-loading", loading);
			if (head && !loading) nsmaxSetAttr(head, "data-nsmax-total", (kind ? kind + " · " : "") + `${total} 票`);
			else if (head && loading) nsmaxDropAttr(head, "data-nsmax-total");
			const single = stats.length > 0 && stats.every(stat => stat.querySelector("input")?.type === "radio");
			const summary = heading.querySelector(".nsmax-poll-total");
			const summaryText = loading ? "加载中…" : complete ? single ? `${total} 人已参与` : `${total} 票` : single ? "单选" : "多选";
			if (summary.textContent !== summaryText) summary.textContent = summaryText;
			const skeleton = nsmaxEnsurePollSkeleton(heading);
			if (skeleton && skeleton.hidden === loading) skeleton.hidden = !loading;
			const actions = form.querySelector(".op-buttons");
			if (!actions) {
				nsmaxPollObservers.get(panel)?.takeRecords();
				continue;
			}
			let kindLabel = actions.querySelector(".nsmax-poll-kind");
			if (!kindLabel) {
				kindLabel = document.createElement("span");
				kindLabel.className = "nsmax-poll-kind";
				actions.append(kindLabel);
			}
			const nextKind = loading ? "" : kind || "";
			if (kindLabel.textContent !== nextKind) kindLabel.textContent = nextKind;
			if (kindLabel.hidden !== !nextKind) kindLabel.hidden = !nextKind;
			let toggle = actions.querySelector(".nsmax-poll-voters-toggle");
			if (!toggle) {
				toggle = document.createElement("button");
				toggle.type = "button";
				toggle.className = "nsmax-poll-voters-toggle";
				toggle.setAttribute("aria-expanded", "false");
				toggle.textContent = "查看投票人";
				toggle.addEventListener("click", () => {
					const expanded = !panel.hasAttribute("data-nsmax-show-voters");
					nsmaxFlag(panel, "data-nsmax-show-voters", expanded);
					toggle.setAttribute("aria-expanded", String(expanded));
					toggle.textContent = expanded ? "收起投票人" : "查看投票人";
				});
				actions.append(toggle);
			}
			const list = form.querySelector(".vote-stat-wrapper");
			if (list && !list.id) list.id = "nsmax-poll-options-" + ++nsmaxPollSequence;
			if (list) nsmaxSetAttr(toggle, "aria-controls", list.id);
			const hideToggle = loading || !form.querySelector(".voter-avatar-container > a, .voter-avatar-container > .i-icon");
			if (toggle.hidden !== hideToggle) toggle.hidden = hideToggle;
			nsmaxPollObservers.get(panel)?.takeRecords();
		}
	}
	// 开奖时间记在本机（帖子 ID → 时间，最多 400 篇）：列表里已经到了开奖时间的抽奖帖，标签照 sb.sb 换成细线框的「抽奖」「已结束」
	var NSMAX_LOTTERY_TIMES_KEY = "nsmax:lottery-times";
	var nsmaxLotteryTimesMap;
	function nsmaxLotteryTimes() {
		if (nsmaxLotteryTimesMap) return nsmaxLotteryTimesMap;
		nsmaxLotteryTimesMap = new Map();
		try {
			for (const [id, time] of Object.entries(JSON.parse(localStorage.getItem(NSMAX_LOTTERY_TIMES_KEY) || "{}"))) if (Number.isFinite(time)) nsmaxLotteryTimesMap.set(id, time);
		} catch {}
		return nsmaxLotteryTimesMap;
	}
	function nsmaxRememberLotteryTime(id, time) {
		if (!id || !Number.isFinite(time) || time <= 0) return;
		const map = nsmaxLotteryTimes();
		if (map.get(id) === time) return;
		map.delete(id);
		map.set(id, time);
		while (map.size > 2000) map.delete(map.keys().next().value);
		try { localStorage.setItem(NSMAX_LOTTERY_TIMES_KEY, JSON.stringify(Object.fromEntries(map))); } catch {}
	}
	function nsmaxForgetForeignLotteryTime(id, op) {
		const map = nsmaxLotteryTimes();
		const time = map.get(id);
		if (!time || !nsmaxLuckyUrlsIn(op).some(url => {
			const post = url.searchParams.get("post");
			return post && post !== String(id) && nsmaxLuckyParams(url.href)?.time === time;
		})) return;
		map.delete(id);
		try { localStorage.setItem(NSMAX_LOTTERY_TIMES_KEY, JSON.stringify(Object.fromEntries(map))); } catch {}
	}
	// 以前（v1.9.82–1.9.93）主帖里只引用了别的帖子的开奖链接也记成抽奖帖，记下就不会再撤（标签一直挂着、「只看进行中」里一直在）。
	// 打开第一页、本页评论里也没有本帖的开奖链接、主帖里确实只有外帖链接时，把这条旧记录撤掉（2026-11-28）
	function nsmaxForgetForeignLottery(id, op) {
		if (!nsmaxLuckyUrlsIn(op).some(url => {
			const post = url.searchParams.get("post");
			return post && post !== String(id);
		})) return;
		const map = nsmaxSpecialPostMap();
		const kinds = (map.get(id) || "").split(",").filter(Boolean);
		if (kinds.includes("lottery")) {
			const rest = kinds.filter(kind => kind !== "lottery");
			if (rest.length) map.set(id, rest.join(","));
			else map.delete(id);
			try { localStorage.setItem(NSMAX_SPECIAL_KEY, JSON.stringify(Object.fromEntries(map))); } catch {}
		}
		const rows = nsmaxLotteryRows();
		if (rows.delete(id)) try { localStorage.setItem(NSMAX_LOTTERY_ROWS_KEY, JSON.stringify(Object.fromEntries(rows))); } catch {}
		nsmaxRememberLotteryEnded(id, false);
	}
	// 开奖链接（/lucky?post=…&time=开奖时间&count=中奖人数&start=起始楼层&duplicate=可否重复中奖）的参数；只认本站的 /lucky
	function nsmaxLuckyParams(href) {
		const url = nsmaxLuckyUrl(href);
		// 只取开头的数字：链接里粘上了后面的中文标点（「time=123，」被渲染成链接时就是这样）也照样认
		const num = (key) => Number(String(url?.searchParams.get(key) ?? "").trim().match(/^\d+/)?.[0] ?? NaN);
		// 开奖时间是毫秒时间戳（13 位）：写成「2026-11-28 20:00」这种的不认成 2026 毫秒
		const time = Number(String(url?.searchParams.get("time") ?? "").trim().match(/^\d{10,}/)?.[0] ?? NaN);
		if (!url || !Number.isFinite(time) || time <= 0) return null;
		return {
			url,
			time,
			count: Math.max(1, num("count") || 1),
			start: Math.max(1, num("start") || 1),
			// 站点抽奖页：只有 duplicate=false 才「楼层去重」，没写 duplicate 就是可以重复中奖
			duplicate: url.searchParams.get("duplicate") !== "false"
		};
	}
	function nsmaxLuckyViewHref(href) {
		const params = nsmaxLuckyParams(href);
		if (!params) return href;
		params.url.searchParams.delete("mode");
		params.url.searchParams.append("mode", "view");
		return params.url.href;
	}
	function nsmaxLotteryTimeOf(op, id) {
		for (const url of nsmaxLuckyUrlsIn(op)) {
			const post = url.searchParams.get("post");
			if (post && post !== String(id)) continue;
			const params = nsmaxLuckyParams(url.href);
			if (params) return params.time;
		}
		return 0;
	}
	// 帖子里的开奖链接换成的抽奖卡片（2026-11-23 重做，用户：「我都参与了，为什么还要说回复参与」+「还有其他一堆问题」）。
	// 从上到下：标题栏（图标、「抽奖」、右边状态）→ 倒计时一行（不再套一个框，和下面的字同一条左边线）→ 细线 →
	// 奖品 / 名额 / 参与（/ 中奖）几行「名目 + 内容」（以前是只有一行数据的三列小表，表头比数据还占地方，「待开奖」又重复了右上角的状态）→
	// 细线 → 底栏：按钮或者「你的情况」一句话，右边一个弱化的「开奖页 / 查看开奖」。
	// 参与人数、我在哪一楼、开奖结果都来自站点抽奖页自己用的数据（见 nsmaxLotteryFloors、nsmaxLotteryDraw），
	// 以前只数这一页加载出来的楼层，给的是「#1 … #10」几个名字和一个对不上的「N 条回复」
	var nsmaxLotteryCards = new Set();
	var nsmaxLotteryTimer = 0;
	function nsmaxLotteryStateOf(card, now = Date.now()) {
		const time = Number(card.dataset.nsmaxTime);
		if (!card.dataset.nsmaxTime || !Number.isFinite(time)) return "unset";
		const left = time - now;
		return left <= 0 ? "done" : left <= 3e5 ? "imminent" : left <= 36e5 ? "soon" : "open";
	}
	function nsmaxLotteryTick() {
		const now = Date.now();
		for (const card of nsmaxLotteryCards) {
			if (!card.isConnected) {
				nsmaxLotteryCards.delete(card);
				continue;
			}
			const state = nsmaxLotteryStateOf(card, now);
			const left = Number(card.dataset.nsmaxTime) - now;
			const parts = state === "unset" || left <= 0 ? [0, 0, 0, 0] : [Math.floor(left / 864e5), Math.floor(left / 36e5) % 24, Math.floor(left / 6e4) % 60, Math.floor(left / 1e3) % 60];
			card.querySelectorAll(".nsmax-lottery-clock > .nsmax-lottery-seg").forEach((seg, i) => {
				// 前面是 0 的单位不显示（不足一天不写「天」，不足一小时也不写「00 时」），第一个显示的数不补 0
				const first = parts[0] ? 0 : parts[1] ? 1 : 2;
				const hidden = i < first;
				if (seg.hidden !== hidden) seg.hidden = hidden;
				const b = seg.firstElementChild;
				const text = i === first ? String(parts[i]) : String(parts[i]).padStart(2, "0");
				// 只改文字节点（characterData），不替换子节点：页面观察器只看增删节点，倒计时不会触发整页整理
				if (b?.firstChild && b.firstChild.data !== text) b.firstChild.data = text;
			});
			if (card.getAttribute("data-state") !== state) {
				nsmaxRenderLottery(card);
				if (state === "done") nsmaxLoadLottery(card);
			}
			// 开过奖、结果也画好了：不用再每秒看它
			if (state === "done" && card.dataset.nsmaxSettled) nsmaxLotteryCards.delete(card);
		}
		if (!nsmaxLotteryCards.size) {
			clearInterval(nsmaxLotteryTimer);
			nsmaxLotteryTimer = 0;
		}
	}
	function nsmaxLotteryFormatWhen(time) {
		const date = new Date(time);
		if (!Number.isFinite(date.getTime())) return "—";
		const pad = (n) => String(n).padStart(2, "0");
		const sameYear = date.getFullYear() === new Date().getFullYear();
		return `${sameYear ? "" : date.getFullYear() + "-"}${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
	}
	function nsmaxLotteryBadgeTip(time) {
		if (!Number.isFinite(time) || time <= 0) return "";
		const when = nsmaxLotteryFormatWhen(time);
		const left = time - Date.now();
		if (left <= 0) return `已于 ${when} 开奖`;
		const days = Math.floor(left / 864e5);
		const hours = Math.floor(left / 36e5) % 24;
		const mins = Math.max(1, Math.floor(left / 6e4) % 60);
		const span = days > 0 ? `${days} 天 ${hours} 小时` : hours > 0 ? `${hours} 小时 ${mins} 分钟` : `${mins} 分钟`;
		return `距开奖约 ${span}（${when} 开奖）`;
	}
	// —— 站点抽奖页（/lucky?mode=view，static/js/lucky.*.js）怎么开奖，2026-11-23 照它的代码写、拿两个已开奖的帖子核对过结果一致：
	// 1. 楼层：GET /api/content/floor-data?postId=帖子&time=开奖时间 → [{ member_id, member_name, floor_id }]，0 楼是楼主，开奖前也能取；
	// 2. 随机数：drand 公开随机数第 floor((开奖时间秒 - 1595431050) / 30) 轮的 randomness（开奖那一刻才有，多官方节点自动容错）；
	// 3. 用 randomness 做种子（cyrb128 → sfc32）给每一楼一个随机数，按随机数从小到大挨个看：低于起始楼层的跳过，
	//    「楼层去重」（链接里 duplicate=false，没写 duplicate 就是不去重）时同一个人后面的楼算重复、不中，直到抽够名额。
	var NSMAX_DRAND_CHAIN = "8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce";
	var NSMAX_DRAND_URLS = [
		`https://api.drand.sh/${NSMAX_DRAND_CHAIN}/public/`,
		`https://api2.drand.sh/${NSMAX_DRAND_CHAIN}/public/`,
		`https://drand.cloudflare.com/${NSMAX_DRAND_CHAIN}/public/`
	];
	var nsmaxLotteryFloorCache = new Map();
	function nsmaxLotteryFloors(post, time) {
		const key = post + ":" + time;
		const hit = nsmaxLotteryFloorCache.get(key);
		if (hit && (hit.final || Date.now() <= time && Date.now() - hit.at < 6e4)) return hit.promise;
		// 不看「后台暂停」（2026-11-27）：这是正在看的这张卡片自己要的数据（一次请求），不是后台扫描；
		// 以前首页后台扫描被站点限流一次，接下来 10 分钟所有帖子的卡片都不取，「参与」一直空着、「重新核对」也点不动
		const promise = nsmaxFetch(`/api/content/floor-data?postId=${encodeURIComponent(post)}&time=${encodeURIComponent(time)}`, { credentials: "same-origin" }).then((response) => {
			if (response.status === 429) nsmaxPauseBackground();
			return response.ok ? response.json() : null;
		}).then((json) => {
			const rows = json?.success && Array.isArray(json.data) ? json.data : null;
			// 站点给的第一项一定是 0 楼（楼主）；不是的话当成没取到，别拿一份不完整的名单去算
			if (!rows?.length || Number(rows[0]?.floor_id) !== 0) return null;
			return rows.map((row) => ({ floor: Number(row?.floor_id), uid: String(row?.member_id ?? ""), name: String(row?.member_name ?? "") }));
		}).catch(() => null);
		nsmaxLotteryFloorCache.set(key, { promise, at: Date.now(), final: Date.now() > time });
		promise.then((rows) => {
			if (!rows) nsmaxLotteryFloorCache.delete(key);
		});
		return promise;
	}
	var NSMAX_DRAND_MIRROR_KEY = "nsmax:drand-mirror";
	var nsmaxDrandCache = new Map();
	function nsmaxLotteryRound(time) {
		return Math.floor((time / 1e3 - 1595431050) / 30);
	}
	function nsmaxDrandOrdered() {
		let best = 0;
		try {
			const idx = Number(sessionStorage.getItem(NSMAX_DRAND_MIRROR_KEY));
			if (Number.isInteger(idx) && idx >= 0 && idx < NSMAX_DRAND_URLS.length) best = idx;
		} catch {}
		return [best, ...NSMAX_DRAND_URLS.map((_, i) => i).filter((i) => i !== best)];
	}
	// 错峰对冲读取 drand：优先节点 t=0 发出，若 450ms 未回或直接失败再对冲其余官方镜像，先回者胜出并中止慢节点，同时记住本会话最快节点。
	// 同一轮的结果各张卡片共用一份（nsmaxDrandCache）；signal 只管这一位调用者自己不再等（2026-11-28：以前共用的那份请求挂在第一位调用者的
	// signal 上，一张卡片楼层为空、取消等待时，同一轮开奖的别的卡片也跟着拿到空结果，要等 15 秒后自动重试才算出名单）
	function nsmaxLotteryRandomness(time, { signal } = {}) {
		const round = nsmaxLotteryRound(time);
		if (!Number.isFinite(round) || round <= 0 || signal?.aborted) return Promise.resolve(null);
		let shared = nsmaxDrandCache.get(round);
		if (!shared) {
			shared = nsmaxDrandFetchRound(round);
			nsmaxDrandCache.set(round, shared);
			const entry = shared;
			entry.then((val) => {
				if (!val && nsmaxDrandCache.get(round) === entry) nsmaxDrandCache.delete(round);
			});
		}
		if (!signal) return shared;
		return new Promise((resolve) => {
			const onAbort = () => resolve(null);
			signal.addEventListener("abort", onAbort, { once: true });
			shared.then((val) => {
				signal.removeEventListener("abort", onAbort);
				resolve(val);
			});
		});
	}
	function nsmaxDrandFetchRound(round) {
		const order = nsmaxDrandOrdered();
		return new Promise((resolve) => {
			const ctrl = new AbortController();
			let settled = false;
			let started = 0;
			let pending = 0;
			let hedgeTimer = 0;
			const done = (val) => {
				if (settled) return;
				settled = true;
				clearTimeout(hedgeTimer);
				ctrl.abort();
				resolve(val);
			};
			const launch = (pos) => {
				if (settled || pos >= order.length) return;
				const idx = order[pos];
				pending++;
				const timeout = nsmaxSignalTimeout(6e3);
				const reqSignal = nsmaxSignalAny([ctrl.signal, timeout]);
				nsmaxFetch(NSMAX_DRAND_URLS[idx] + round, { signal: reqSignal }).then((response) => {
					if (!response.ok) throw new Error("drand:" + response.status);
					return response.json();
				}).then((json) => {
					if (typeof json?.randomness === "string" && /^[0-9a-f]{32,}$/i.test(json.randomness)) {
						try { sessionStorage.setItem(NSMAX_DRAND_MIRROR_KEY, String(idx)); } catch {}
						done({ randomness: json.randomness, round });
						return;
					}
					throw new Error("drand:invalid");
				}).catch(() => {
					pending--;
					if (settled) return;
					if (started < order.length) {
						const nextPos = started++;
						launch(nextPos);
					} else if (pending === 0) {
						done(null);
					}
				});
			};
			started = 1;
			launch(0);
			if (order.length > 1) {
				hedgeTimer = setTimeout(() => {
					while (!settled && started < order.length) {
						const nextPos = started++;
						launch(nextPos);
					}
				}, 450);
			}
		});
	}
	// 站点的洗牌：cyrb128 把字符串变成 4 个 32 位种子，sfc32 依次给出 n 个 0~1 的数，按数从小到大排出楼层下标的顺序
	function nsmaxLotteryOrder(seed, n) {
		let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
		for (let i = 0; i < seed.length; i++) {
			const k = seed.charCodeAt(i);
			h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
			h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
			h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
			h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
		}
		h1 = Math.imul(h3 ^ h1 >>> 18, 597399067);
		h2 = Math.imul(h4 ^ h2 >>> 22, 2869860233);
		h3 = Math.imul(h1 ^ h3 >>> 17, 951274213);
		h4 = Math.imul(h2 ^ h4 >>> 19, 2716044179);
		let a = (h1 ^ h2 ^ h3 ^ h4) >>> 0, b = (h2 ^ h1) >>> 0, c = (h3 ^ h1) >>> 0, d = (h4 ^ h1) >>> 0;
		const values = [];
		for (let i = 0; i < n; i++) {
			a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
			let t = a + b | 0;
			a = b ^ b >>> 9;
			b = c + (c << 3) | 0;
			c = c << 21 | c >>> 11;
			d = d + 1 | 0;
			t = t + d | 0;
			c = c + t | 0;
			values.push({ v: (t >>> 0) / 4294967296, i });
		}
		return values.sort((x, y) => x.v - y.v).map((x) => x.i);
	}
	// 中奖的楼层（按楼层排好）：[{ floor, uid, name }]
	function nsmaxLotteryDraw(rows, randomness, { count, start, duplicate }) {
		const seen = new Set();
		const repeat = rows.map((row, i) => {
			if (i < start) return false;
			if (seen.has(row.uid)) return true;
			seen.add(row.uid);
			return false;
		});
		const winners = [];
		for (const i of nsmaxLotteryOrder(randomness, rows.length)) {
			if (winners.length >= count) break;
			if (rows[i].floor < start || repeat[i] && !duplicate) continue;
			winners.push(rows[i]);
		}
		return winners.sort((x, y) => x.floor - y.floor);
	}
	// 从楼层名单里数：参与几人（几楼）、楼主是谁、我在哪几楼
	function nsmaxLotteryCount(rows, start, uid) {
		const people = new Set(), mine = [];
		let floors = 0;
		for (const row of rows) {
			if (row.floor < start) continue;
			floors++;
			people.add(row.uid);
			if (uid && row.uid === uid) mine.push(row.floor);
		}
		return { people: people.size, floors, mine, op: rows[0]?.uid || "" };
	}
	// 开奖结果记在本机（开过的奖不会再变）：同一篇再打开时直接画出来，不用再等两个请求
	var NSMAX_LOTTERY_RESULTS_KEY = "nsmax:lottery-results";
	var nsmaxLotteryResultsMap;
	function nsmaxLotteryResults() {
		if (nsmaxLotteryResultsMap) return nsmaxLotteryResultsMap;
		nsmaxLotteryResultsMap = new Map();
		try {
			for (const [key, value] of Object.entries(JSON.parse(localStorage.getItem(NSMAX_LOTTERY_RESULTS_KEY) || "{}"))) {
				if (Array.isArray(value?.w) && value.w.every((row) => Number.isFinite(row?.floor))) nsmaxLotteryResultsMap.set(key, value);
			}
		} catch {}
		return nsmaxLotteryResultsMap;
	}
	function nsmaxRememberLotteryResult(key, value) {
		const map = nsmaxLotteryResults();
		map.delete(key);
		map.set(key, value);
		while (map.size > 120) map.delete(map.keys().next().value);
		try { localStorage.setItem(NSMAX_LOTTERY_RESULTS_KEY, JSON.stringify(Object.fromEntries(map))); } catch {}
	}
	function nsmaxLotteryRule(card) {
		return { post: Number(card.dataset.nsmaxPost), time: Number(card.dataset.nsmaxTime), count: Number(card.dataset.nsmaxCount) || 1, start: Number(card.dataset.nsmaxStart) || 1, duplicate: card.dataset.nsmaxDuplicate === "true" };
	}
	function nsmaxCopyFallback(text) {
		try {
			const box = document.createElement("textarea");
			box.value = text;
			box.setAttribute("readonly", "");
			box.style.cssText = "position:fixed;left:-9999px;opacity:0";
			document.body.append(box);
			box.select();
			const ok = document.execCommand("copy");
			box.remove();
			return ok;
		} catch { return false; }
	}
	function nsmaxLotteryOdds(count, people, floors, duplicate, myCount) {
		if (count <= 0 || people <= 0) return "";
		const fmt = (p) => p >= 99.95 ? "100%" : p >= 10 ? p.toFixed(1).replace(/\.0$/, "") + "%" : p >= 0.1 ? p.toFixed(1) + "%" : "<0.1%";
		if (!duplicate) return `中奖率 ${fmt(Math.min(100, count / people * 100))}`;
		if (floors <= 0) return "";
		if (myCount > 1) {
			let miss = 1;
			const draws = Math.min(count, floors);
			for (let i = 0; i < draws; i++) miss *= Math.max(0, floors - myCount - i) / (floors - i);
			return `你的中奖率 ${fmt((1 - miss) * 100)}`;
		}
		return `单楼中奖率 ${fmt(Math.min(100, count / floors * 100))}`;
	}
	// 取楼层名单（开奖前：参与人数、我是否参与；开奖后：再取 drand 算出中奖名单）。同一张卡片同一时间只取一次
	function nsmaxLoadLottery(card, { force = false } = {}) {
		if (card.hasAttribute("data-nsmax-preview") || !card.dataset.nsmaxPost || card._nsmaxLoading) return;
		const rule = nsmaxLotteryRule(card);
		const done = Date.now() > rule.time;
		const uid = nsmaxMyRepliesUid();
		if (force) {
			nsmaxLotteryFloorCache.delete(rule.post + ":" + rule.time);
			delete card._nsmaxLoaded;
			delete card._nsmaxResult;
			delete card.dataset.nsmaxSettled;
			nsmaxRenderLottery(card);
		}
		const cached = done && !force ? nsmaxLotteryResults().get(card.dataset.nsmaxKey) : null;
		if (cached) {
			card._nsmaxResult = cached;
			card._nsmaxStats = cached.s || card._nsmaxStats;
			// 命中缓存先立刻画出中奖名单；若之前是未登录或别的账号缓存的，后台只补查楼层名单以确认当前账号参与状态（不重复请求 drand）
			nsmaxRenderLottery(card);
			if (!uid || cached.u === uid) {
				card._nsmaxLoaded = "done";
				return;
			}
			card._nsmaxLoading = true;
			nsmaxLotteryFloors(rule.post, rule.time).then((rows) => {
				if (!rows) return;
				const stats = nsmaxLotteryCount(rows, rule.start, uid);
				card._nsmaxStats = stats;
				card._nsmaxResult = { ...cached, s: stats, u: uid };
				nsmaxRememberLotteryResult(card.dataset.nsmaxKey, card._nsmaxResult);
			}).finally(() => {
				card._nsmaxLoading = false;
				card._nsmaxLoaded = "done";
				nsmaxRenderLottery(card);
			});
			return;
		}
		if (card._nsmaxLoaded === (done ? "done" : "open")) return;
		card._nsmaxLoading = true;
		// 已开奖时楼层名单与 drand 随机数并行发起（原本串联等完 floor-data 才去问 drand）；楼层为空时这张卡片不再等 drand
		// （共用的那份请求照常回来，留给同一轮开奖的别的卡片，见 nsmaxLotteryRandomness）
		const drandAbort = done ? new AbortController() : null;
		const drandPromise = done ? nsmaxLotteryRandomness(rule.time, { signal: drandAbort.signal }).catch(() => null) : null;
		nsmaxLotteryFloors(rule.post, rule.time).then(async (rows) => {
			if (!rows) {
				drandAbort?.abort();
				card._nsmaxStats = null;
				if (done) card._nsmaxResult = "failed";
				return;
			}
			card._nsmaxStats = nsmaxLotteryCount(rows, rule.start, uid);
			if (!done) return;
			if (!card._nsmaxStats.floors) {
				drandAbort?.abort();
				card._nsmaxResult = { w: [], s: card._nsmaxStats, u: uid, r: nsmaxLotteryRound(rule.time) };
				nsmaxRememberLotteryResult(card.dataset.nsmaxKey, card._nsmaxResult);
				return;
			}
			let beacon = await drandPromise;
			// 刚到开奖时间那几十秒 drand 新一轮（每 30 秒出一次）可能还没发布：按间隔最多再试 3 次
			for (const delay of [4e3, 8e3, 12e3]) {
				if (beacon || !card.isConnected || Date.now() - rule.time >= 45e3) break;
				await new Promise((resolve) => setTimeout(resolve, delay));
				if (!card.isConnected) break;
				beacon = await nsmaxLotteryRandomness(rule.time);
			}
			if (!beacon) {
				card._nsmaxResult = "failed";
				return;
			}
			const winners = nsmaxLotteryDraw(rows, beacon.randomness, rule).map(({ floor, uid: id, name }) => ({ floor, uid: id, name }));
			card._nsmaxResult = { w: winners, s: card._nsmaxStats, u: uid, r: beacon.round };
			nsmaxRememberLotteryResult(card.dataset.nsmaxKey, card._nsmaxResult);
			if (rule.post === nsmaxMyRepliesPost()) nsmaxRememberLotteryEnded(String(rule.post), true);
		}).finally(() => {
			card._nsmaxLoading = false;
			card._nsmaxLoaded = done ? "done" : "open";
			nsmaxRenderLottery(card);
			// 偶尔一次没取到（刚装好脚本、站点抽风、drand 慢）：过 15 秒、45 秒、2 分钟各自己再取一次，不用刷新也不用点「重试」
			const failed = done ? card._nsmaxResult === "failed" : !card._nsmaxStats;
			const tries = card._nsmaxTries || 0;
			if (failed && tries < 3) {
				card._nsmaxTries = tries + 1;
				setTimeout(() => {
					if (!card.isConnected || card._nsmaxLoading) return;
					const still = Date.now() > rule.time ? card._nsmaxResult === "failed" : !card._nsmaxStats;
					if (still) nsmaxLoadLottery(card, { force: true });
				}, [15e3, 45e3, 12e4][tries]);
			} else if (!failed) card._nsmaxTries = 0;
		});
	}
	// 看卡片的人是谁：未登录 / 发起人 / 已参与（哪几楼）/ 帖子锁了 / 抽奖在别的帖子
	function nsmaxLotteryViewer(card) {
		const rule = nsmaxLotteryRule(card);
		const config = unsafeWindow$1.__config__;
		const here = rule.post === nsmaxMyRepliesPost();
		const uid = nsmaxMyRepliesUid();
		const guest = here && (!!document.querySelector("#nsk-body-left .login-notes") || !!config && !config.user) || !uid;
		const stats = card._nsmaxStats || card._nsmaxResult?.s;
		const result = card._nsmaxResult && typeof card._nsmaxResult === "object" ? card._nsmaxResult : null;
		const domOpUid = here ? (document.querySelector(".nsk-post .author-info a[href*='/space/']")?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1] || "") : "";
		const opUid = String(here && config?.postData?.op?.uid || stats?.op || domOpUid || "");
		const mine = new Set(guest ? [] : (result && result.u !== uid ? [] : stats?.mine || []));
		const local = Number(card.dataset.nsmaxMine);
		if (!guest && local > 0) mine.add(local);
		return {
			guest,
			uid,
			here,
			op: !guest && !!uid && opUid === uid,
			locked: here && Number(config?.postData?.locked) > 0,
			mine: [...mine].sort((a, b) => a - b),
			stats,
			result
		};
	}
	function nsmaxLotteryFloorHref(post, floor) {
		return post === nsmaxMyRepliesPost() && document.getElementById(String(floor))?.matches("li.content-item") ? "#" + floor : footprintHref(post, floor);
	}
	var NSMAX_LOTTERY_WINNERS_LIMIT = 12;
	// 按当前状态把卡片画一遍（重复调用时只改变了的地方）
	function nsmaxRenderLottery(card) {
		const state = nsmaxLotteryStateOf(card);
		const done = state === "done";
		const preview = card.hasAttribute("data-nsmax-preview");
		nsmaxSetAttr(card, "data-state", state);
		nsmaxSetText(card.querySelector(".nsmax-lottery-state"), done ? "已开奖" : state === "open" || state === "unset" ? "进行中" : "即将开奖");
		nsmaxSetText(card.querySelector(".nsmax-lottery-label"), state === "unset" ? "请选择开奖时间" : done ? `已于 ${card.dataset.nsmaxWhen} 开奖` : "距开奖");
		if (preview) {
			nsmaxSetAttr(card, "data-nsmax-foot", "action");
			return;
		}
		const rule = nsmaxLotteryRule(card);
		const viewer = nsmaxLotteryViewer(card);
		const { stats, result } = viewer;
		// 参与：开奖前后都是站点名单里起始楼层以后的人数（不去重时多写一句一共几楼）；开奖前刚回帖时实时补计入人数
		let effPeople = stats?.people ?? 0, effFloors = stats?.floors ?? 0;
		if (!done && stats && !viewer.guest && viewer.mine.length) {
			const knownMine = new Set(stats.mine || []);
			let extraFloors = 0;
			for (const floor of viewer.mine) if (floor >= rule.start && !knownMine.has(floor)) extraFloors++;
			if (extraFloors > 0) {
				effFloors += extraFloors;
				if (!knownMine.size) effPeople += 1;
			}
		}
		const people = card.querySelector(".nsmax-lottery-people");
		nsmaxSetText(people, stats ? (effPeople ? `${effPeople} 人参与` + (rule.duplicate && effFloors > effPeople ? `，共 ${effFloors} 楼` : "") : "还没有人参与") : "参与人数统计中…");
		if (people) {
			const odds = stats && effPeople > 0 ? nsmaxLotteryOdds(rule.count, effPeople, effFloors, rule.duplicate, viewer.mine.length) : "";
			if (odds) nsmaxSetAttr(people, "data-nsmax-odds", odds);
			else nsmaxDropAttr(people, "data-nsmax-odds");
		}
		// 没有楼层数据时隐藏这一行，与既定行为保持一致
		const peopleRow = people?.parentElement;
		if (peopleRow && peopleRow.hidden !== (!stats && !!card._nsmaxLoaded)) peopleRow.hidden = !stats && !!card._nsmaxLoaded;
		// 中奖：开奖以后才有这一行；超过 12 位中奖者默认折叠并保留自己那一枚；多中奖名额加载时预留两行高度以免开奖名单渲染后撑开页面
		const winRow = card.querySelector(".nsmax-lottery-fact[data-nsmax-fact='winners']");
		if (winRow && winRow.hidden !== !done) winRow.hidden = !done;
		const winners = card.querySelector(".nsmax-lottery-winners");
		if (winners) {
			let knownReplies = null;
			if (done && !result && card._nsmaxResult !== "failed" && rule.count >= 8) {
				const cfg = unsafeWindow$1.__config__?.postData;
				const domFloors = viewer.here ? document.querySelectorAll("#nsk-body-left ul.comments li.content-item[id]").length : 0;
				const pages = viewer.here ? Math.max(1, Number(cfg?.postPageCount) || 1) : 1;
				const cachedReplies = nsmaxReplyCounts().get(String(rule.post))?.[0] || 0;
				knownReplies = Math.max(cachedReplies, domFloors, pages > 1 ? (pages - 1) * nsmaxCommentsPerPage() + 1 : 0) || null;
			}
			const expectTwoRows = done && !result && card._nsmaxResult !== "failed" && rule.count >= 8 && (knownReplies === null || knownReplies >= 8);
			nsmaxFlag(winners, "data-nsmax-win-rows", expectTwoRows, "2");
		}
		const expanded = !!card._nsmaxWinnersExpanded;
		const winSig = !done ? "" : result ? (expanded ? "1:" : "0:") + JSON.stringify(result.w.map((w) => [w.floor, w.name, w.uid === viewer.uid])) : card._nsmaxResult === "failed" ? "failed" : "loading";
		if (winners && winners.dataset.nsmaxSig !== winSig) {
			winners.dataset.nsmaxSig = winSig;
			if (!result) winners.textContent = winSig === "failed" ? "没能算出来，去开奖页看" : winSig ? "正在核对…" : "";
			else if (!result.w.length) winners.textContent = "没有符合条件的楼层";
			else {
				const all = result.w;
				const collapsed = !expanded && all.length > NSMAX_LOTTERY_WINNERS_LIMIT;
				const list = collapsed ? all.slice(0, NSMAX_LOTTERY_WINNERS_LIMIT) : all;
				if (collapsed && !viewer.guest && viewer.uid) {
					const shownFloors = new Set(list.map((w) => w.floor));
					for (const w of all.slice(NSMAX_LOTTERY_WINNERS_LIMIT)) if (w.uid === viewer.uid && !shownFloors.has(w.floor)) list.push(w);
				}
				const nodes = list.map((w) => {
					const chip = document.createElement("a");
					chip.className = "nsmax-lottery-winner";
					chip.href = nsmaxLotteryFloorHref(rule.post, w.floor);
					chip.title = `第 ${w.floor} 楼 ${w.name}`;
					if (!viewer.guest && w.uid === viewer.uid) chip.setAttribute("data-nsmax-me", "");
					const floor = document.createElement("span");
					floor.className = "nsmax-lottery-floor";
					floor.textContent = "#" + w.floor;
					chip.append(floor, document.createTextNode(w.name));
					return chip;
				});
				if (all.length > NSMAX_LOTTERY_WINNERS_LIMIT) {
					const toggle = document.createElement("button");
					toggle.type = "button";
					toggle.className = "nsmax-lottery-winners-toggle";
					toggle.setAttribute("aria-expanded", String(expanded));
					toggle.textContent = expanded ? "收起" : `展开全部 ${all.length} 位`;
					toggle.addEventListener("click", () => {
						card._nsmaxWinnersExpanded = !card._nsmaxWinnersExpanded;
						nsmaxRenderLottery(card);
					});
					nodes.push(toggle);
				}
				winners.replaceChildren(...nodes);
			}
		}
		// 底栏：按钮（回复参与 / 登录后参与 / 前往原帖参与）或者一句「你的情况」，已开奖未参与时左侧显示公开随机数核验标记，不再留空
		const join = card.querySelector(".nsmax-lottery-join");
		const go = card.querySelector(".nsmax-lottery-go");
		const me = card.querySelector(".nsmax-lottery-me");
		const verify = card.querySelector(".nsmax-lottery-verify");
		const retryBtn = card.querySelector(".nsmax-lottery-retry-card");
		const copyBtn = card.querySelector(".nsmax-lottery-copy");
		const view = card.querySelector(".nsmax-lottery-view");
		let action = "", note = "", tone = "", floors = viewer.mine;
		const won = done && result && !viewer.guest ? result.w.filter((w) => w.uid === viewer.uid).map((w) => w.floor) : [];
		if (done) {
			// 结果还没算出来（或者算不出来）时，参与过的照样写「你已参与 · 第 N 楼」
			if (!result) {
				if (viewer.op) note = "你发起的抽奖";
				else if (floors.length) {
					note = "你已参与";
					tone = "joined";
				} else note = card._nsmaxResult === "failed" ? "" : "正在核对开奖结果…";
			} else if (viewer.op) note = result.w.length ? `你发起的抽奖，${result.w.length} 位中奖者` : "你发起的抽奖";
			else if (won.length) {
				note = "恭喜，你中奖了";
				tone = "win";
				floors = won;
			} else if (floors.length) note = "这次没中，谢谢参与";
		} else if (viewer.op) note = "你发起的抽奖";
		else if (floors.length) {
			note = "你已参与";
			tone = "joined";
		} else if (viewer.locked) note = "帖子已锁定，不能再回复";
		else if (!viewer.here) action = "elsewhere";
		else if (viewer.guest) action = "login";
		else action = "join";
		const actions = card.querySelector(".nsmax-lottery-actions");
		if (actions && actions.hidden !== !action) actions.hidden = !action;
		if (join && join.hidden !== (action !== "join")) join.hidden = action !== "join";
		if (go) {
			const href = action === "login" ? "/signIn.html" : action === "elsewhere" ? `/post-${rule.post}-1` : "";
			if (go.hidden !== !href) go.hidden = !href;
			if (href && go.getAttribute("href") !== href) go.setAttribute("href", href);
			nsmaxSetText(go, action === "login" ? "登录后参与" : "前往原帖参与");
		}
		if (me) {
			const showFloors = tone === "win" || tone === "joined" || note === "这次没中，谢谢参与" ? floors.slice(0, 4) : [];
			const sig = [note, tone, showFloors.join(",")].join("|");
			if (me.dataset.nsmaxSig !== sig) {
				me.dataset.nsmaxSig = sig;
				me.hidden = !note;
				nsmaxFlag(me, "data-tone", !!tone, tone);
				const parts = [];
				if (tone) {
					const icon = document.createElement("span");
					icon.className = "nsmax-lottery-me-icon";
					icon.setAttribute("aria-hidden", "true");
					parts.push(icon);
				}
				parts.push(document.createTextNode(note));
				showFloors.forEach((floor, i) => {
					parts.push(document.createTextNode(i ? "、" : " · "));
					const link = document.createElement("a");
					link.href = nsmaxLotteryFloorHref(rule.post, floor);
					link.textContent = `第 ${floor} 楼`;
					parts.push(link);
				});
				me.replaceChildren(...parts);
			}
		}
		const showVerify = done && !!result && !action && !note;
		if (verify) {
			if (verify.hidden !== !showVerify) verify.hidden = !showVerify;
			if (showVerify) {
				const round = Number(result.r) || nsmaxLotteryRound(rule.time);
				nsmaxSetAttr(verify, "title", round > 0 ? `基于站点楼层名单与 drand 第 ${round} 轮公开随机数核验` : "基于站点楼层名单与公开随机数核验");
			}
		}
		const failed = done && card._nsmaxResult === "failed";
		if (retryBtn && retryBtn.hidden !== !failed) retryBtn.hidden = !failed;
		const canCopy = done && !!result?.w?.length;
		if (copyBtn && copyBtn.hidden !== !canCopy) copyBtn.hidden = !canCopy;
		// 右边的开奖页：开奖前只是一个弱化的链接（站点那页开奖前只写「未到开奖时间」）；开奖后结果算不出来时才变成主按钮
		nsmaxSetText(view, done ? "查看开奖" : "开奖页");
		nsmaxFlag(card, "data-nsmax-result", done, !done ? "" : result ? "ok" : failed ? "failed" : "loading");
		nsmaxFlag(card, "data-nsmax-won", won.length > 0);
		nsmaxSetAttr(card, "data-nsmax-foot", failed && !note ? "failed-solo" : action || failed ? "action" : note ? "note" : "verify");
		if (done && (result || failed)) card.dataset.nsmaxSettled = "1";
	}
	function nsmaxShowLotteryJoined(card, floor) {
		const value = floor > 0 ? String(floor) : "";
		if ((card.dataset.nsmaxMine || "") === value) return;
		if (value) card.dataset.nsmaxMine = value;
		else delete card.dataset.nsmaxMine;
		nsmaxRenderLottery(card);
	}
	// 一键抽奖发出去以后（见编辑器里的 nsmaxOpenLuckyModal）：站点跳到新帖子，这里按新帖子的编号生成开奖链接，
	// 用站点自己的编辑接口（/api/content/edit-discussion，和站点编辑器发的一样）把正文里「开奖链接：发布后自动生成」换成链接，再刷新。
	// 只认 15 分钟内、楼主是自己、标题对得上或正文含占位符、且正文里还没有开奖链接的帖子；失败时把链接给出来，可以复制后手动编辑
	var NSMAX_LUCKY_PENDING = "nsmax:lucky:pending";
	var nsmaxLuckyFinishing = false;
	function nsmaxFinishLuckyPost() {
		if (nsmaxLuckyFinishing) return;
		let pending;
		try { pending = JSON.parse(localStorage.getItem(NSMAX_LUCKY_PENDING) || "null"); } catch { return; }
		if (!pending) return;
		if (!(Date.now() - pending.at < 9e5)) {
			try { localStorage.removeItem(NSMAX_LUCKY_PENDING); } catch {}
			return;
		}
		const config = unsafeWindow$1.__config__;
		const post = config?.postData;
		const postId = Number(post?.postId || location.pathname.match(/^\/post-(\d+)/)?.[1]);
		const op = post?.comments?.find?.((comment) => Number(comment?.floorIndex) === 0) || post?.comments?.[0];
		const me = config?.user?.member_id;
		const mine = op?.poster?.isMe === true || me !== undefined && String(op?.poster?.uid ?? op?.poster?.member_id) === String(me);
		const markdown = String(op?.markdown ?? "");
		const hasPlaceholder = /- \*\*开奖链接\*\*：发布后自动生成/.test(markdown);
		if (!postId || !op || !mine || (!hasPlaceholder && String(post.title || "").trim() !== String(pending.title || "").trim())) return;
		if (!markdown || /\/lucky\?/.test(markdown)) {
			try { localStorage.removeItem(NSMAX_LUCKY_PENDING); } catch {}
			return;
		}
		nsmaxLuckyFinishing = true;
		try { localStorage.removeItem(NSMAX_LUCKY_PENDING); } catch {}
		const url = nsmaxLuckyViewHref(`${location.origin}/lucky?post=${postId}&time=${pending.time}&count=${pending.count}&start=${pending.start}&duplicate=${pending.duplicate ? "true" : "false"}`);
		const line = `- **开奖链接**：[查看开奖](${url})`;
		const content = hasPlaceholder ? markdown.replace(/- \*\*开奖链接\*\*：发布后自动生成/, line) : `${markdown.replace(/\s+$/, "")}${String.fromCharCode(10, 10)}${line}`;
		const token = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, "0")).join("");
		nsmaxToast("正在生成开奖链接…");
		fetch("/api/content/edit-discussion", {
			method: "POST",
			credentials: "same-origin",
			headers: { "Content-Type": "application/json", "csrf-token": token },
			body: JSON.stringify({ content, mode: "edit-discussion", title: post.title, postId, rank: Number(post.rank) || 0 })
		}).then((res) => res.json()).then((json) => {
			if (!json?.success) throw new Error(json?.message || "编辑失败");
			nsmaxToast("开奖链接已补进帖子");
			setTimeout(() => location.reload(), 600);
		}).catch((error) => {
			nsmaxToast(`开奖链接没补上（${nsmaxErrorText(error)}），已复制链接，编辑帖子贴进去就行`, { error: true });
			try { navigator.clipboard?.writeText(url); } catch {}
		});
	}
	// 奖品：正文里写着「奖品：…」的那一行；没有就用标题，去掉开头结尾标的「【抽奖】」「抽奖：」「抽奖已结束」「(已开奖)」这类
	// （2026-11-01：标题「抽奖已结束【出鸡】…」以前整句当成奖品）
	var NSMAX_PRIZE_TITLE_TAG = /^\s*(?:[【\[（(]\s*(?:抽奖|开奖|已?结束|已?开奖|已抽奖|已截止|完结)\s*[】\]）)]|抽奖\s*(?:已?结束|已?开奖|已截止)|已结束|已开奖|抽奖\s*[:：]?)\s*[:：，,\-—|｜]?\s*/;
	function nsmaxLotteryPrizeFromTitle(title) {
		let text = String(title || "").replace(/\s+/g, " ").trim();
		for (let i = 0; i < 4 && NSMAX_PRIZE_TITLE_TAG.test(text); i++) text = text.replace(NSMAX_PRIZE_TITLE_TAG, "");
		return text.replace(/\s*[【\[（(]\s*(?:抽奖|已?结束|已?开奖)\s*[】\]）)]\s*$/, "").trim();
	}
	// 奖品那一行只取第一行：「奖品：X<br>开奖时间：Y」以前拼成「X开奖时间：Y…」；同一行后面接着写的「开奖时间：」「名额：」也截掉
	function nsmaxLotteryFirstLine(node) {
		let text = "";
		const walk = (el) => {
			for (const child of el.childNodes) {
				if (child.nodeType === 3) text += child.data;
				else if (child.nodeType === 1) {
					if (child.matches("br, ul, ol, p, div, li, blockquote, table, pre")) text += String.fromCharCode(10);
					if (!child.matches("br, ul, ol, table, pre, blockquote")) walk(child);
				}
			}
		};
		walk(node);
		return text;
	}
	var NSMAX_PRIZE_LINE = /奖品\s*[:：]\s*([^\n]+)/;
	var NSMAX_PRIZE_NEXT_LABEL = /\s*[，,；;|｜]?\s*(?:开奖时间|开奖|中奖人数|中奖名额|名额|人数|数量|规则|参与方式|参与条件|参与|截止时间|截止|起始楼层)\s*[:：].*$/;
	function nsmaxLotteryPrize(article) {
		for (const node of article.querySelectorAll("li, p, td, h2, h3, h4")) {
			if (node.closest(".nsmax-lottery")) continue;
			const match = nsmaxLotteryFirstLine(node).match(NSMAX_PRIZE_LINE);
			const prize = match?.[1].replace(NSMAX_PRIZE_NEXT_LABEL, "").replace(/\s+/g, " ").trim();
			if (prize) return prize.slice(0, 80);
		}
		const heading = document.querySelector(".nsk-post > .post-title h1, .post-title h1");
		// 状态标签与标题链接并列；奖品回退只读取原始标题，避免把「已参与 / 已回复」带进去。
		const title = (heading?.querySelector("a[href*='/post-']") || heading)?.textContent || "";
		return nsmaxLotteryPrizeFromTitle(title).slice(0, 80) || "见正文";
	}
	function nsmaxLotteryKeyOf(post, { time, count, start, duplicate }) {
		return [post, time, count, start, duplicate ? 1 : 0].join(":");
	}
	// 把一个开奖链接换成卡片：主帖里的、楼主自己在评论里贴的才画（别人回复里转贴、引用的不画）；同一个抽奖只画一张
	function nsmaxLotteryCardFor(params, article) {
		const postId = nsmaxMyRepliesPost();
		if (postId && !params.url.searchParams.has("post")) params.url.searchParams.set("post", String(postId));
		const targetPost = Number(params.url.searchParams.get("post"));
		const key = nsmaxLotteryKeyOf(targetPost, params);
		for (const card of document.querySelectorAll(".nsmax-lottery[data-nsmax-key]")) if (card.dataset.nsmaxKey === key) return null;
		const isCurrent = targetPost === postId;
		if (isCurrent) {
			// 楼主在评论里贴的开奖链接（含自动加载出来的后面几页）：这篇也记成抽奖帖，列表里挂上「抽奖」、并进「抽奖」分类
			const id = String(postId);
			if (article.closest(".nsk-post") || !nsmaxLotteryTimes().has(id)) nsmaxRememberLotteryTime(id, params.time);
			if (!(nsmaxSpecialPostMap().get(id) || "").split(",").includes("lottery")) {
				nsmaxRememberSpecialPost(id, ["lottery"]);
				nsmaxRememberLotteryFromPost(id, document);
				nsmaxLotteryRefresh();
			}
		}
		const { card, join } = nsmaxBuildLotteryCard({ ...params, prize: isCurrent ? nsmaxLotteryPrize(article) : "见原帖", href: params.url.href });
		join.addEventListener("click", () => nsmaxLotteryJoin());
		return card;
	}
	function nsmaxPrepareLottery(parsed) {
		for (const link of document.querySelectorAll('article.post-content a[href*="lucky" i]:not([data-nsmax-lottery])')) {
			// 卡片自己的「查看开奖」也是开奖链接：不跳过的话下一轮扫描又按它生成一张卡片，一层套一层
			if (link.closest(".nsmax-lottery")) continue;
			const article = link.closest("article.post-content");
			if (parsed && (!article || !parsed(article))) continue;
			const raw = link.getAttribute("href") || "";
			if (!/lucky/i.test(raw)) continue;
			const params = nsmaxLuckyParams(raw);
			if (!params) continue;
			link.setAttribute("data-nsmax-lottery", "");
			const reply = !link.closest(".nsk-post") && link.closest("li.content-item");
			if (reply && (link.closest("blockquote") || !reply.querySelector(":scope > .nsk-content-meta-info .author-info > .is-poster"))) continue;
			const card = nsmaxLotteryCardFor(params, article);
			if (!card) continue;
			// 原来只有一个开奖链接的那一段收起：「开奖链接：[查看开奖](…)」这种前面带个名目的也算（一键抽奖发的帖子就是这样，
			// 以前只藏了链接，留下一个空的「开奖链接：」，卡片还插在列表里面）
			const block = link.closest("p, li, blockquote") || link;
			const flat = (el) => el.textContent.replace(/\s+/g, " ").trim();
			const bare = block !== link && (flat(block) === flat(link) || flat(block).replace(/^[^:：]{1,12}[:：]\s*/, "") === flat(link));
			if (bare) block.setAttribute("data-nsmax-lottery-source", "");
			else link.setAttribute("data-nsmax-lottery-source", "");
			const list = block.matches("li") ? block.parentElement : null;
			(list?.matches("ul, ol") ? list : block).after(card);
			nsmaxTrackLottery(card);
		}
		// 主帖或楼主自己评论里开奖链接是纯文字网址（没被渲染成链接）时也画一张卡片（2026-11-24 首帧前按节点解析状态就绪即画）
		const op = document.querySelector(".nsk-post article.post-content");
		const containers = op ? [op] : [];
		for (const badge of document.querySelectorAll("ul.comments > li.content-item > .nsk-content-meta-info .author-info > .is-poster")) {
			const body = badge.closest("li.content-item")?.querySelector(":scope > article.post-content");
			if (body && !containers.includes(body)) containers.push(body);
		}
		const postId = nsmaxMyRepliesPost();
		for (const container of containers) {
			if (container.hasAttribute("data-nsmax-lottery-text") || parsed && !parsed(container)) continue;
			container.setAttribute("data-nsmax-lottery-text", "");
			const urls = nsmaxLuckyUrlsIn(container, { noQuote: container !== op });
			const candidates = urls.map((url) => nsmaxLuckyParams(url.href)).filter(Boolean);
			const params = candidates.find((p) => !postId || !p.url.searchParams.has("post") || Number(p.url.searchParams.get("post")) === postId) || candidates[0];
			const card = params && nsmaxLotteryCardFor(params, container);
			if (card) {
				container.append(card);
				nsmaxTrackLottery(card);
			}
		}
		// 页面后来才有的信息（站点配置、登录提示、锁帖）：重画一遍，只改变了的地方
		for (const card of document.querySelectorAll("#nsk-body-left .nsmax-lottery[data-nsmax-post]")) nsmaxRenderLottery(card);
	}
	// 「回复参与」：跳到回复框并聚焦
	function nsmaxLotteryJoin() {
		const editor = document.querySelector("#nsk-body-left .md-editor");
		if (!editor) return;
		const reduced = nsmaxReducedMotion();
		editor.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "center" });
		const cm = editor.querySelector(".CodeMirror")?.CodeMirror;
		setTimeout(() => {
			if (cm) cm.focus();
			else editor.querySelector("textarea:not(.CodeMirror textarea)")?.focus({ preventScroll: true });
		}, reduced ? 0 : 320);
	}
	// 让卡片的倒计时每秒走（卡片不在页面上了、开过奖结果也画好了，下一次走的时候自己去掉）
	function nsmaxTrackLottery(card) {
		nsmaxLotteryCards.add(card);
		if (!card.dataset.nsmaxMine && !card.hasAttribute("data-nsmax-preview") && card.dataset.nsmaxPost) {
			nsmaxLoadEarlyMyReplies();
			const postId = Number(card.dataset.nsmaxPost);
			const floors = (nsmaxMyRepliesEarly?.[postId] || []).slice();
			if (postId === nsmaxMyRepliesPost()) {
				const uid = nsmaxMyRepliesUid();
				for (const li of document.querySelectorAll("#nsk-body-left ul.comments li.content-item[id]")) {
					const floor = Number(li.id);
					if (floor > 0 && !floors.includes(floor) && li.querySelector(":scope > .nsk-content-meta-info .author-info a[href*='/space/']")?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1] === uid) floors.push(floor);
				}
				floors.sort((a, b) => a - b);
			}
			const joined = nsmaxParticipation(postId, floors, nsmaxMyJoinedEarly || {}, { start: Number(card.dataset.nsmaxStart), time: Number(card.dataset.nsmaxTime) });
			if (joined.floor > 0) card.dataset.nsmaxMine = String(joined.floor);
		}
		nsmaxLotteryTick();
		nsmaxRenderLottery(card);
		nsmaxLoadLottery(card);
		if (nsmaxLotteryCards.has(card)) nsmaxLotteryTimer ||= setInterval(nsmaxLotteryTick, 1e3);
	}
	// 一张抽奖卡片：帖子里开奖链接换成的卡片，一键抽奖弹窗的预览也用这一张（preview：按钮不能点、不取数据）
	function nsmaxBuildLotteryCard({ time, count, start, duplicate, prize, href = "", preview = false }) {
		const make = (tag, className, text) => {
			const el = document.createElement(tag);
			if (className) el.className = className;
			if (text !== undefined) el.textContent = text;
			return el;
		};
		const valid = Number.isFinite(time) && time > 0;
		const card = make("div", "nsmax-lottery");
		card.setAttribute("role", "group");
		card.setAttribute("aria-label", "抽奖");
		card.dataset.nsmaxTime = valid ? String(time) : "";
		card.dataset.nsmaxStart = String(start);
		card.dataset.nsmaxCount = String(count);
		card.dataset.nsmaxDuplicate = duplicate ? "true" : "false";
		const targetPost = Number(nsmaxLuckyParams(href)?.url.searchParams.get("post"));
		if (!preview && Number.isSafeInteger(targetPost) && targetPost > 0) {
			card.dataset.nsmaxPost = String(targetPost);
			card.dataset.nsmaxKey = nsmaxLotteryKeyOf(targetPost, { time, count, start, duplicate });
			nsmaxRememberParticipationRule(href);
		}
		// 今年的开奖不写年份
		card.dataset.nsmaxWhen = valid ? nsmaxLotteryFormatWhen(time) : "—";
		if (preview) card.setAttribute("data-nsmax-preview", "");
		// 票根（.nsmax-lottery-top）：倒计时、开奖时刻、开奖页链接；顶上一行小字（图标、「抽奖」、状态）单独一块，和奖品排在左边
		const top = make("div", "nsmax-lottery-top");
		const head = make("div", "nsmax-lottery-head");
		const state = make("span", "nsmax-lottery-state");
		state.setAttribute("aria-live", "polite");
		head.append(make("span", "nsmax-lottery-icon"), make("strong", "nsmax-lottery-title", "抽奖"), state);
		const countdown = make("div", "nsmax-lottery-countdown");
		const clock = make("span", "nsmax-lottery-clock");
		for (const unit of ["天", "时", "分", "秒"]) {
			const seg = make("span", "nsmax-lottery-seg");
			seg.append(make("b", "", "0"), make("i", "nsmax-lottery-unit", unit));
			clock.append(seg);
		}
		// 右边写开奖的具体时间（没开奖时；开奖后左边那句「已于 … 开奖」已经写了）
		countdown.append(make("span", "nsmax-lottery-label", "距开奖"), clock, make("span", "nsmax-lottery-when", `${card.dataset.nsmaxWhen} 开奖`));
		top.append(countdown);
		// 奖品 / 名额 / 参与 / 中奖：左边名目、右边内容
		const facts = make("dl", "nsmax-lottery-facts");
		const fact = (name, label, value) => {
			const row = make("div", "nsmax-lottery-fact");
			row.dataset.nsmaxFact = name;
			row.append(make("dt", "", label), value);
			facts.append(row);
			return row;
		};
		const prizeCell = make("dd", "nsmax-lottery-prize", prize || "（奖品）");
		prizeCell.title = prizeCell.textContent;
		fact("prize", "奖品", prizeCell);
		const rules = make("dd", "nsmax-lottery-rules");
		rules.append(make("span", "nsmax-lottery-count", `${count} 个名额`), make("span", "", start > 1 ? `从第 ${start} 楼起` : "从 1 楼起"), make("span", "", duplicate ? "可以重复中奖" : "每人限中一次"));
		fact("rules", "名额", rules);
		if (!preview) {
			fact("people", "参与", make("dd", "nsmax-lottery-people", "参与人数统计中…"));
			fact("winners", "中奖", make("dd", "nsmax-lottery-winners")).hidden = true;
		}
		const foot = make("div", "nsmax-lottery-foot");
		const actions = make("div", "nsmax-lottery-actions");
		const join = make("button", "nsmax-lottery-join", "回复参与");
		join.type = "button";
		const go = make("a", "nsmax-lottery-go", "前往原帖参与");
		go.hidden = true;
		actions.append(join, go);
		const me = make("span", "nsmax-lottery-me");
		me.hidden = true;
		const verify = make("span", "nsmax-lottery-verify");
		verify.hidden = true;
		const verifyIcon = make("span", "nsmax-lottery-verify-icon");
		verifyIcon.setAttribute("aria-hidden", "true");
		verify.append(verifyIcon, make("span", "nsmax-lottery-verify-text", "公开随机数已核验"));
		const links = make("div", "nsmax-lottery-foot-links");
		const retryBtn = make("button", "nsmax-lottery-retry-card", "重新核对");
		retryBtn.type = "button";
		retryBtn.hidden = true;
		retryBtn.addEventListener("click", () => nsmaxLoadLottery(card, { force: true }));
		const copyBtn = make("button", "nsmax-lottery-copy", "复制 @名单");
		copyBtn.type = "button";
		copyBtn.hidden = true;
		copyBtn.addEventListener("click", () => {
			const list = card._nsmaxResult?.w || [];
			const names = [...new Set(list.map((w) => w.name).filter(Boolean))];
			if (!names.length) return;
			const text = names.map((name) => "@" + name).join(" ");
			const finish = (ok) => nsmaxToast(ok ? `已复制 ${names.length} 位中奖者 @名单` : "复制失败，请手动复制", ok ? undefined : { error: true });
			if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => finish(true), () => finish(nsmaxCopyFallback(text)));
			else finish(nsmaxCopyFallback(text));
		});
		const view = make("a", "nsmax-lottery-view", "开奖页");
		view.setAttribute("data-nsmax-lottery", "");
		if (preview) {
			join.disabled = true;
			view.hidden = true;
			links.hidden = true;
		} else {
			view.href = nsmaxLuckyViewHref(href);
			view.target = "_blank";
			view.rel = "noopener";
		}
		links.append(retryBtn, copyBtn);
		top.append(view);
		foot.append(actions, me, verify, links);
		card.append(head, facts, foot, top);
		return { card, join, view };
	}
	function nsmaxCleanBadgesAndNotifications() {
		nsmaxQueryEach([".notify-count", ".unread-count", ".nspp-messages-count", ".nspp-messages-unread"], (el) => {
			// 消息中心自己的未读数由它自己用 hidden 管理（拿到数字后才显示）。这里要是在数字到之前把它写死成隐藏，
			// 之后数字到了也不会再整理（消息中心内部的变化不触发重新整理），未读数就一直不显示
			if (el.closest(".nspp-messages")) {
				if (el.getAttribute("data-empty") === "true") {
					el.removeAttribute("data-empty");
					el.style.removeProperty("display");
				}
				return;
			}
			const text = (el.textContent || "").trim();
			if (!text || text === "0") {
				nsmaxSetAttr(el, "data-empty", "true");
				nsmaxHideEl(el);
			} else {
				nsmaxDropAttr(el, "data-empty");
				nsmaxShowEl(el);
			}
		});
	}
	function nsmaxCleanSearchOverlay() {
		// 先找搜索浮层（多数页面没有），再在浮层里找谷歌那一项（以前三段带祖先的选择器整页查，每次 1.2ms）
		if (!document.getElementsByClassName("search-overlay").length) return;
		for (const overlay of document.querySelectorAll(".search-overlay")) {
			for (const link of overlay.querySelectorAll(".googleSearch, [data-tab=google], [data-type=google]")) link.remove();
			for (const element of overlay.querySelectorAll(".tab-btn")) if (/谷歌|google/i.test(element.textContent.trim())) element.remove();
			nsmaxMarkSearchScopes(overlay);
			// 搜索历史是 Vue 按位置复用的节点：新搜一次，旧节点里的字直接改掉（只有 characterData），页面观察器看不到，这里单独盯着
			if (!nsmaxWatchedOverlays.has(overlay)) {
				nsmaxWatchedOverlays.add(overlay);
				new MutationObserver(() => nsmaxMarkSearchScopes(overlay)).observe(overlay, { childList: true, subtree: true, characterData: true });
			}
		}
	}
	// 搜索历史的范围小字是「全部」的标出来，主题不写它（几乎每条都是「全部」，见 design.css 搜索面板）
	const nsmaxWatchedOverlays = new WeakSet();
	function nsmaxMarkSearchScopes(overlay) {
		for (const tag of overlay.getElementsByClassName("history-scope-tag")) nsmaxFlag(tag, "data-nsmax-scope-all", tag.textContent.trim() === "全部");
	}
	// 解析器已经越过这个元素了没有（它或者它的某层祖先后面已经有兄弟节点，或者页面已经解析完）
	function nsmaxParsedPast(el) {
		if (nsmaxLateRows && el.matches(nsmaxLateRows)) return false;
		if (document.readyState !== "loading") return true;
		for (let node = el; node && node !== document.body; node = node.parentElement) if (node.nextSibling) return true;
		return false;
	}
	// 列表每一行的元信息：排成 sb.sb .post-meta 的顺序，多一个行内版块。图标（作者、版块、浏览、回复、最后回复人）2026-10-23 起
	// 由主题 CSS 画（::before 遮罩，见 design.css「列表元信息图标」）：以前给每一项插一个 svg，一页 95 行要新建、插入近 500 个，
	// 手机上首帧前要多花几十毫秒；站点原来的 iconpark 图标留在原处，由 CSS 藏起来
	const nsmaxProcessedRows = new WeakSet();
	// 回复多的帖子，标题后面一排小页码（sb.sb .topic-pages：「2 3 … 5 6 7」，直接点进第几页，不用先进第 1 页再翻）。
	// 回复数用列表上的（站点列表的回复数就是最后一楼的楼号），一页几楼看站点设置；两页以上才有，超过 6 页写 2、3、…、最后三页
	// （正好 6 页时中间没有跳过的页，不写省略号）。
	// 新标签页打开跟着标题走（站点偏好）。2026-10-24
	var nsmaxTopicPerPage;
	function nsmaxTopicPages(row, perPage) {
		const title = row.querySelector(".post-title");
		const link = title?.querySelector(":scope > a[href*='/post-']");
		const id = link?.getAttribute("href")?.match(/\/post-(\d+)/)?.[1];
		const box = row.querySelector(".info-comments-count");
		if (!id || !box || title.querySelector(":scope > .nsmax-topic-pages")) return;
		const count = Number((box.getAttribute("title") || "").match(/^(\d+)\s*comments?/i)?.[1] ?? box.textContent.replace(/\D/g, ""));
		const pages = Math.ceil(count / perPage);
		if (!Number.isFinite(pages) || pages < 2) return;
		const holder = document.createElement("span");
		holder.className = "nsmax-topic-pages";
		holder.title = `共 ${pages} 页`;
		for (const n of pages <= 6 ? Array.from({ length: pages - 1 }, (_, i) => i + 2) : [2, 3, 0, pages - 2, pages - 1, pages]) {
			if (!n) {
				const gap = document.createElement("span");
				gap.className = "nsmax-topic-pages-gap";
				gap.textContent = "…";
				holder.append(gap);
				continue;
			}
			const page = document.createElement("a");
			page.href = `/post-${id}-${n}`;
			page.textContent = String(n);
			page.setAttribute("aria-label", `第 ${n} 页`);
			if (link.target) page.target = link.target;
			if (link.rel) page.rel = link.rel;
			holder.append(page);
		}
		link.setAttribute("data-nsmax-paged", "");
		link.after(holder);
	}
	function nsmaxProcessPostListRows(rows) {
		if (!rows && !document.getElementsByClassName("post-list-item").length) return;
		const perPage = nsmaxCommentsPerPage(), all = rows || document.querySelectorAll("ul.post-list:not(.topic-carousel-panel)>li.post-list-item");
		// 站点配置到了，每页楼数和画的时候用的不一样（刚改过设置）：小页码重画
		if (!rows) {
			if (nsmaxTopicPerPage && nsmaxTopicPerPage !== perPage) for (const row of all) {
				if (!nsmaxProcessedRows.has(row)) continue;
				row.querySelector(".nsmax-topic-pages")?.remove();
				row.querySelector("a[data-nsmax-paged]")?.removeAttribute("data-nsmax-paged");
				nsmaxTopicPages(row, perPage);
			}
			nsmaxTopicPerPage = perPage;
		}
		for (const row of all) {
			if (nsmaxProcessedRows.has(row)) continue;
			const info = row.querySelector(".post-info");
			// 还没解析完的那一行（.post-info 还没出来、或者还在往里写）先不动，下一遍再来（以前先记成处理过，解析到一半的那行就再也不整理了）
			if (!info || !nsmaxParsedPast(row)) continue;
			nsmaxProcessedRows.add(row);
			nsmaxTopicPages(row, perPage);
			// 看过的帖子：和行里其他整理同一时机标上（首帧前就是灰的，见 nsmaxMarkReadRow）
			nsmaxMarkReadRow(row);
			if (row.hasAttribute("data-nsmax-meta-ordered")) continue;
			let author, time, views, count, last, category, siteCategory;
			for (const child of info.children) {
				const list = child.classList;
				if (list.contains("info-author")) author ||= child;
				else if (list.contains("info-last-comment-time")) time ||= child;
				else if (list.contains("info-views")) views ||= child;
				else if (list.contains("info-comments-count")) count ||= child;
				else if (list.contains("info-last-commenter")) last ||= child;
				else if (list.contains("post-category")) category ||= child;
				else if (child.localName === "a" && list.contains("info-item") && (child.getAttribute("href") || "").includes("/categories/")) siteCategory ||= child;
			}
			// 名字长到 14em 可能放不下的才裁、加省略号（见 design.css「元信息」）。最宽的字母也就 1em 出头，13 个字以内一定放得下
			for (const el of [author, last]) {
				const name = el?.localName === "a" ? el : el?.querySelector("a");
				if (name && name.textContent.trim().length > 13) name.setAttribute("data-nsmax-long", "");
			}
			// 手机版（服务器按手机 UA 输出）没有 .post-category：版块是 .post-info 里链到 /categories/ 的那个 a.info-item，直接当行内版块用
			const inline = category?.cloneNode(true) || siteCategory;
			if (inline) {
				inline.className = "nsmax-inline-category";
				for (const icon of inline.querySelectorAll("svg, .iconpark-icon")) icon.remove();
			}
			// 2026-10-20 实时 sb.sb .post-meta：作者 · 时间 · 版块 · 浏览 · 回复 · 最后回复人。
			// NodeSeek 的时间仍取原生最后回复时间，仅调整显示顺序；宽屏另有右侧版块标签。只移动位置不对的节点，尽量减少 DOM 变动
			const desired = [author, time, inline, views, count, last, category].filter(Boolean);
			if (author && author.parentElement === info) {
				const afterAuthor = [time, inline].filter(Boolean);
				if (afterAuthor.length && !(afterAuthor[0].previousElementSibling === author && (!afterAuthor[1] || afterAuthor[0].nextElementSibling === afterAuthor[1]))) {
					author.after(...afterAuthor);
				}
			}
			let anchor = null;
			for (const el of desired) {
				if (!anchor) {
					if (info.firstElementChild !== el) info.prepend(el);
				} else if (anchor.nextElementSibling !== el) {
					anchor.after(el);
				}
				anchor = el;
			}
			row.setAttribute("data-nsmax-meta-ordered", "");
		}
	}
	// 搜索结果页（/search?q=…，登录后才有，结果还是首页那套 ul.post-list）：照 sb.sb 在列表上面加一行 .search-summary——
	// 「搜索 关键词 · 版块 · 第几页」，13.5px 次要色、关键词正文色；一条结果都没有时排序、分页、空列表（还有站点自己那句提示）都收起来，
	// 换成 sb.sb 的 .empty-state 面板：「没有找到相关帖子」+ 一行提示 +「换个关键词」（打开站点自己的搜索框）/「搜索全部版块」（带了版块筛选时）
	function nsmaxPrepareSearch() {
		if (location.pathname !== "/search" || nsmaxIsLotteryView()) return;
		const left = document.querySelector("#nsk-body-left");
		if (!left) return;
		const params = new URLSearchParams(location.search);
		const keyword = (params.get("q") || "").trim();
		const category = (params.get("category") || "").trim();
		const page = Math.max(1, Number.parseInt(params.get("page"), 10) || 1);
		// 顶栏搜索框里显示这次搜的词（登录后点它打开的是站点的搜索弹层，这里只让人看到现在搜的是什么；只填一次，清空了不再补回去）
		const input = document.querySelector("#search-site2");
		if (input && keyword && !input.hasAttribute("data-nsmax-search-filled")) {
			input.setAttribute("data-nsmax-search-filled", "");
			if (!input.value) input.value = keyword;
		}
		// 页面还在解析时列表可能还没出来，等解析完再判断是不是真的没有结果
		if (document.readyState === "loading" && !nsmaxPrepareSearch.waiting) {
			nsmaxPrepareSearch.waiting = true;
			document.addEventListener("DOMContentLoaded", () => nsmaxPrepareSearch(), { once: true });
		}
		const empty = document.readyState !== "loading" && !left.querySelector("ul.post-list > li.post-list-item");
		const categoryName = category && ((document.querySelector(`a[href="/categories/${CSS.escape(category)}"]`)?.textContent || "").trim() || category);
		let summary = left.querySelector(":scope > .nsmax-search-summary");
		if (!summary) {
			summary = document.createElement("p");
			summary.className = "nsmax-search-summary";
		}
		if (left.firstElementChild !== summary) left.prepend(summary);
		const key = [keyword, categoryName, page, empty].join("\n");
		if (summary.dataset.nsmaxKey !== key) {
			summary.dataset.nsmaxKey = key;
			const strong = (text) => { const element = document.createElement("strong"); element.textContent = text; return element; };
			const parts = keyword ? ["搜索 ", strong(keyword)] : ["没有输入关键词"];
			if (categoryName) parts.push(" · 版块 ", strong(categoryName));
			if (empty) { if (keyword) parts.push(" · 没有找到结果"); }
			else if (page > 1) parts.push(` · 第 ${page} 页`);
			summary.replaceChildren(...parts);
			summary.title = summary.textContent;
		}
		nsmaxFlag(left, "data-nsmax-search-empty", empty);
		if (!empty && keyword) nsmaxMarkSearchHits(left, keyword);
		let panel = left.querySelector(":scope > .nsmax-search-empty");
		for (const child of left.children) {
			if (child === summary || child === panel) continue;
			const native = child.matches(".post-list-controler, ul.post-list") || !!child.querySelector(".nsk-pager")
				|| !child.matches("#nsk-body-left-block") && !child.querySelector("input, textarea, select") && child.textContent.trim().length <= 60 && /没有|暂无|无结果|找不到|未找到|nothing|no results?|not found/i.test(child.textContent);
			nsmaxFlag(child, "data-nsmax-search-hide", empty && native);
		}
		if (!empty) { panel?.remove(); return; }
		if (!panel) {
			panel = document.createElement("div");
			panel.className = "nsmax-search-empty";
		}
		if (summary.nextElementSibling !== panel) summary.after(panel);
		if (panel.dataset.nsmaxKey === key) return;
		panel.dataset.nsmaxKey = key;
		const state = document.createElement("div"); state.className = "empty-state";
		const title = document.createElement("p"); title.className = "nsmax-search-empty-title";
		title.textContent = keyword ? "没有找到相关帖子" : "输入关键词开始搜索";
		const hint = document.createElement("p"); hint.className = "nsmax-search-empty-hint";
		hint.textContent = keyword ? (category ? "换个关键词，或者去掉版块筛选再试试" : "换个关键词，或者少用几个词再试试") : "可以搜帖子标题、正文，也可以搜用户";
		const actions = document.createElement("div"); actions.className = "nsmax-search-empty-actions";
		const retry = document.createElement("button");
		retry.type = "button";
		retry.textContent = keyword ? "换个关键词" : "搜索";
		retry.addEventListener("click", () => {
			// 站点的搜索弹层挂在顶栏搜索框（宽屏）和放大镜（手机）的点击上
			(document.querySelector("#mobile-search") || document.querySelector("form.search-box"))?.click();
			setTimeout(() => document.querySelector(".search-overlay input:not([type=hidden])")?.focus(), 60);
		});
		actions.append(retry);
		if (keyword && category) {
			const all = document.createElement("a");
			all.href = "/search?q=" + encodeURIComponent(keyword);
			all.textContent = "搜索全部版块";
			actions.append(all);
		}
		state.append(title, hint, actions);
		panel.replaceChildren(state);
	}
	// 结果标题里把搜的词标出来（2026-11-10 Yiheng：「搜索的页面也不怎么好看」——结果和首页列表一模一样，看不出哪里对上了）。
	// 只拆标题链接里的文字节点，字本身不变（textContent 一样，复制、预览、屏蔽词都照旧）；同一个词做过就不再动
	function nsmaxMarkSearchHits(left, keyword) {
		const terms = [...new Set(keyword.split(/\s+/).map((term) => term.trim()).filter((term) => term.length > 0 && term.length <= 40))].slice(0, 8);
		if (!terms.length) return;
		const pattern = new RegExp(terms.sort((a, b) => b.length - a.length).map((term) => term.replace(/[.*+?^{}()|[\]\\$]/g, (c) => "\\" + c)).join("|"), "gi");
		for (const link of left.querySelectorAll("ul.post-list > li.post-list-item .post-title > a[href]")) {
			if (link.getAttribute("data-nsmax-hit") === keyword) continue;
			link.setAttribute("data-nsmax-hit", keyword);
			for (const node of [...link.childNodes]) {
				if (node.nodeType !== 3) continue;
				const text = node.nodeValue;
				pattern.lastIndex = 0;
				if (!pattern.test(text)) continue;
				pattern.lastIndex = 0;
				const parts = [];
				let last = 0, match;
				while ((match = pattern.exec(text))) {
					if (!match[0]) { pattern.lastIndex++; continue; }
					if (match.index > last) parts.push(document.createTextNode(text.slice(last, match.index)));
					const mark = document.createElement("mark");
					mark.className = "nsmax-search-hit";
					mark.textContent = match[0];
					parts.push(mark);
					last = match.index + match[0].length;
				}
				if (last < text.length) parts.push(document.createTextNode(text.slice(last)));
				node.replaceWith(...parts);
			}
		}
	}
	function nsmaxPrepareBoard() {
		if (!/^\/board(?:\/|$)/.test(location.pathname)) {
			document.querySelectorAll(".nsmax-board-banner").forEach(el => el.remove());
			return;
		}
		const container = document.querySelector(".board-container, #nsk-body-left");
		if (!container) return;

		// 1. Checkin top banner (Yellow bar matching Image 1)
		let banner = document.querySelector(".nsmax-board-banner");
		if (!banner) {
			banner = document.createElement("div");
			banner.className = "nsmax-board-banner";
			banner.innerHTML = `
				<div class="nsmax-board-banner-content">
					<span class="nsmax-board-banner-text">今日还未签到，</span>
					<div class="nsmax-board-banner-actions">
						<button type="button" class="nsmax-board-btn nsmax-board-btn-fixed" data-mode="fixed">鸡腿 x 5</button>
						<span class="nsmax-board-sep">/</span>
						<button type="button" class="nsmax-board-btn nsmax-board-btn-random" data-mode="random">试试手气</button>
					</div>
				</div>
			`;
			const firstChild = container.firstElementChild;
			if (firstChild) firstChild.before(banner);
			else container.prepend(banner);

			const doCheckin = async (random) => {
				const btns = banner.querySelectorAll("button");
				btns.forEach(b => { b.disabled = true; });
				try {
					const res = await fetch(`/api/attendance?random=${random}`, { method: "POST" });
					const data = await res.json().catch(() => null);
					// 没签上（断网、限流页、验证页这些回的不是数据的）：按钮留着、说清原因，可以再点（以前一律写「已尝试签到，请刷新页面查看」，
					// 按钮也收掉了，其实一次都没签上）。站点回了结果的（成功、今天已签过）照旧；回了别的错误（比如没登录的 USER NOT FOUND）也算没签上
					if (!data || !data.success && !nsmaxSignedMessage(data.message)) {
						banner.querySelector(".nsmax-board-banner-text").textContent = `签到没成功（${data ? data.message || `HTTP ${res.status}` : res.ok ? "站点返回的不是数据，可能要重新登录或完成站点验证" : `HTTP ${res.status}`}），可以再点一次，`;
						btns.forEach(b => { b.disabled = false; });
						return;
					}
					if (data && data.success) {
						banner.querySelector(".nsmax-board-banner-text").textContent = "今日已签到，";
						banner.querySelector(".nsmax-board-banner-actions").innerHTML = `<span class="nsmax-board-badge-done">获得 ${data.gain ?? 5} 鸡腿</span>`;
					} else {
						banner.querySelector(".nsmax-board-banner-text").textContent = (data && data.message) || "今日已签到";
						banner.querySelector(".nsmax-board-banner-actions").innerHTML = `<span class="nsmax-board-badge-done">今日已完成签到</span>`;
					}
				} catch (error) {
					banner.querySelector(".nsmax-board-banner-text").textContent = `签到没成功（${nsmaxErrorText(error)}），可以再点一次，`;
					btns.forEach(b => { b.disabled = false; });
				}
			};

			banner.querySelector(".nsmax-board-btn-fixed")?.addEventListener("click", () => doCheckin(false));
			banner.querySelector(".nsmax-board-btn-random")?.addEventListener("click", () => doCheckin(true));
		} else if (banner.parentElement !== container) {
			const firstChild = container.firstElementChild;
			if (firstChild && firstChild !== banner) firstChild.before(banner);
			else container.prepend(banner);
		}

		// Check if user already signed in according to page content
		const alreadySigned = Array.from(document.querySelectorAll("body *")).some(el => !el.closest(".nsmax-board-banner") && /^(?:[✓✔]\s*)?(?:今日已完成签到|今日已签到|已签到)/.test(el.textContent?.trim() || ""));
		if (alreadySigned && banner) {
			banner.querySelector(".nsmax-board-banner-text").textContent = "今日已签到，祝您好运！";
			const actions = banner.querySelector(".nsmax-board-banner-actions");
			if (actions && !actions.querySelector(".nsmax-board-badge-done")) {
				actions.innerHTML = `<span class="nsmax-board-badge-done">今日已完成签到</span>`;
			}
		}

		// 2. Leaderboard Title
		const titleEl = Array.from(document.querySelectorAll("h1, h2, h3, .title, strong")).find(el => !el.closest(".nsmax-board-banner") && /今日签到|签到排行榜|鸡腿排行榜/.test(el.textContent));
		if (titleEl) {
			titleEl.classList.add("nsmax-board-title");
			if (!titleEl.querySelector(".nsmax-board-title-text")) {
				titleEl.innerHTML = `<span class="nsmax-board-title-bar">|</span> <span class="nsmax-board-title-text">今日签到鸡腿排行榜</span>`;
			}
		}

		// 3. Leaderboard list / table rows styling & ranks
		const rows = document.querySelectorAll(".board-list > li, table tbody tr, .board-item, .table-row");
		rows.forEach((row, index) => {
			row.classList.add("nsmax-board-row");
			const rank = index + 1;
			row.setAttribute("data-rank", String(rank));
			const rankCol = row.querySelector("td:first-child, .rank, .index, span:first-child");
			if (rankCol && !rankCol.classList.contains("nsmax-board-rank")) {
				rankCol.classList.add("nsmax-board-rank");
			}
			const img = row.querySelector("img");
			if (img) img.classList.add("nsmax-board-avatar");
			const userLink = row.querySelector("a[href^='/space/'], .username a, td a");
			if (userLink) userLink.classList.add("nsmax-board-username");
		});
	}
	// 楼层的「edited 16h 19min ago」没有 datetime，准确时间写在 title 里（「Edited 2026-08-25 19:41:17 by 酒神」，北京时间）：按它算，
	// 和前面的发布时间一个写法（「编辑于 3 天前」「编辑于 2026-08-25 19:41」），title 一起改成中文
	function nsmaxEditedTimeText(el) {
		const stamp = /(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})/.exec(el.title);
		const time = stamp && forumTime(`${stamp[1]}T${stamp[2]}+08:00`);
		if (!time) return null;
		const by = /^Edited .* by (.+)$/.exec(el.title)?.[1];
		if (/^Edited /.test(el.title)) el.title = `${by ? `${by} ` : ""}编辑于 ${time.full}`;
		return `编辑于 ${time.text}`;
	}
	// 中文时间：time / .date-created / .date-updated 的文字换成「3 小时前」这类中文相对时间（超过 30 天显示到分钟的日期）。
	// 不需要改时返回 null。页面解析阶段（nsmaxApplyChineseTimes）和「内容增强」模块共用。
	function nsmaxChineseTimeText(el) {
		const old = el.textContent;
		if (el.classList.contains("date-updated")) {
			const edited = nsmaxEditedTimeText(el);
			if (edited) return old !== edited ? edited : null;
		}
		// 能按时间算出来的（几乎所有）直接用；算不出来才去翻译原文里的英文
		let computed = forumTime(el.getAttribute("datetime") || old || "")?.text;
		// 手机列表的信息行写短日期，和 list-interactions 每分钟刷新时一致（这里是首帧，写长的过一会儿会变短、跳一下）
		if (computed?.length === 16 && document.documentElement.hasAttribute("data-nsmax-touch") && el.closest(".info-last-comment-time")) computed = compactForumDate(computed);
		if (computed) return old !== computed ? computed : null;
		const translated = nsmaxChineseAgo(old || "");
		return old !== translated ? translated : null;
	}
	// 站点写的英文相对时间：「just now」「8min ago」「2h 35min ago」改成「刚刚」「8 分钟前」「2 小时前」（只留最大的单位，和别处一样）
	function nsmaxChineseAgo(text) {
		const units = {
			y: "年",
			mo: "月",
			d: "天",
			h: "小时",
			min: "分钟",
			s: "秒"
		};
		return text.replace(/just now/gi, "刚刚").replace(/^edited\s*/i, "编辑于 ").replace(/(\d+)\s*(mo(?:nths?)?|min(?:utes?)?|y(?:ears?)?|d(?:ays?)?|h(?:ours?)?|s(?:econds?)?)\b/gi, (_, n, unit) => `${n} ${units[unit.toLowerCase().startsWith("mo") ? "mo" : unit.toLowerCase().startsWith("min") ? "min" : unit[0].toLowerCase()]}`)
			.replace(/(\d+ (?:年|月|天|小时|分钟|秒))(?:\s*\d+ (?:年|月|天|小时|分钟|秒))+/g, "$1").replace(/\s*ago/gi, "前");
	}
	// 页面解析阶段就把时间改成中文（2026-11-09 起一直开着）；
	// parsed 判断元素是否已经完整解析（文字没解析完时先不动）。
	function nsmaxApplyChineseTimes(parsed, root = document) {
		for (const el of root.querySelectorAll("time:not([data-nsmax-time-done]), .date-created:not([data-nsmax-time-done]), .date-updated:not([data-nsmax-time-done])")) {
			if (el.children.length || parsed && !parsed(el) || nsmaxLateRows && el.closest(nsmaxLateRows)) continue;
			el.setAttribute("data-nsmax-time-done", "");
			const value = nsmaxChineseTimeText(el);
			if (value !== null) el.textContent = value;
		}
	}
	// NQ（NodeQuality 测机）的图标
	// 列表工具条：NQ 入口挪到顶栏「精华」后面（见 nsmaxUpdateNavEssence），这里只清掉以前放在工具条上的那个；工具条加「投票」「抽奖」
	function nsmaxEnsureNqEntry(parsed) {
		for (const old of document.querySelectorAll(".post-list-controler > .nsmax-nq-entry")) old.remove();
		nsmaxKindTabs(parsed);
	}
	// 分页：只留首页、末页和当前页前后，中间用省略号；「上一页 / 下一页」写成文字。
	var nsmaxTidiedPagers = new WeakMap();
	function nsmaxTidyPagers(scope = document) {
		const pagerSig = (pager, current) => `${current}|${pager.childElementCount}|${pager.textContent}|${pager.getAttribute("data-nsmax-last-page") || ""}|${pager.querySelector("a.pager-next[href]") ? 1 : 0}`;
		for (const pager of scope.querySelectorAll(".nsk-pager")) {
			const current = Number(pager.querySelector(".pager-cur,[aria-current=page]:not(a)")?.textContent) || 1;
			if (nsmaxTidiedPagers.get(pager) === pagerSig(pager, current)) continue;
			const pages = Array.from(pager.querySelectorAll(".pager-pos"));
			const number = element => Number(element.textContent.match(/(\d+)\s*$/)?.[1]);
			const confirmedLast = Number(pager.getAttribute("data-nsmax-last-page"));
			const last = confirmedLast > 0 ? confirmedLast : Math.max(...pages.map(number).filter(Number.isFinite));
			let previous;
			const seenPages = new Set();
			// 上一轮插的省略号先全部拿掉再按现在的页码重放：账簿、个人主页收藏这些站点（Vue）画的页码，翻页时站点在原处换页码节点，
			// 旧的「…」留在原位，翻到中间页成了「1 … … 49 50 51 … 100」（2026-11-22 排查）
			for (const dots of pager.querySelectorAll(".nsmax-pager-ellipsis")) dots.remove();
			for (const page of pages) {
				const n = number(page);
				const keep = n >= 1 && n <= last && !seenPages.has(n) && (n === 1 || n === last || (current <= 2 ? n <= 3 : Math.abs(n - current) <= 1));
				seenPages.add(n);
				page.toggleAttribute("data-nsmax-page-skip", !keep);
				for (const ellipsis of page.querySelectorAll(".ellipsis")) if (!ellipsis.hidden) ellipsis.hidden = true;
				if (keep && previous && n - previous > 1 && !page.previousElementSibling?.matches(".nsmax-pager-ellipsis")) {
					const dots = document.createElement("span"); dots.className = "nsmax-pager-ellipsis"; dots.textContent = "…"; page.before(dots);
				}
				if (keep) previous = n;
			}
			if (confirmedLast > 0) {
				const visible = pages.filter(page => !page.hasAttribute("data-nsmax-page-skip"));
				for (const dots of pager.querySelectorAll(".nsmax-pager-ellipsis")) {
					const after = visible.find(page => dots.compareDocumentPosition(page) & Node.DOCUMENT_POSITION_FOLLOWING);
					const before = after && visible[visible.indexOf(after) - 1];
					if (!before || number(after) - number(before) <= 1) dots.remove();
				}
				if (current >= last) for (const link of pager.querySelectorAll("a.pager-next")) {
					link.removeAttribute("href"); link.setAttribute("aria-disabled", "true"); link.setAttribute("data-nsmax-pg-off", "");
				}
			}
			// 站点在 .pager-more 里写死的「..」也收掉：脚本插的是「…」，两个并排会连成「..…」
			for (const dots of pager.querySelectorAll(".pager-more > span:not([class])")) if (/^\.{2,}$/.test(dots.textContent.trim())) dots.hidden = true;
			for (const [selector, label] of [["a.pager-next", "下一页"], ["a.pager-prev", "上一页"]]) {
				const link = pager.querySelector(selector);
				if (link && link.textContent !== label) link.textContent = label;
				// 手机像 sb.sb 一样只画箭头，保留读屏和键盘可辨认的翻页名称。
				nsmaxSetAttr(link, "aria-label", label);
			}
			nsmaxTidiedPagers.set(pager, pagerSig(pager, current));
		}
	}
	// 帖子页每层的操作（点赞、回复……）和楼号放进同一行。items：只整理这几层（站点刚把操作菜单放进来的那几层，见 nsmaxWatchPostMenus）
	var nsmaxGroupedFloors = new WeakMap();
	// 站点脚本还没把操作菜单放进来时，每层只有一个空占位（.comment-menu-mount）。先照这一层会有的按钮排一份看不见的：类名、文字、数字都和
	// 站点挂上来的一样，主题照样给它算宽高、放位置；站点挂真菜单时把占位整个换掉，页面不动（2026-12-27）。以前楼中楼挂上菜单后正文要重新折行，
	// 那一条高出 20px、时间左移 170px；手机上主帖那一排先多占 14.5px。页面配置还没解析到时先按登录后别人的楼层算，读到了再照着换
	var nsmaxReservedMenus = new WeakMap();
	function nsmaxReserveMenus(parsed) {
		const slots = Array.from(document.getElementsByClassName("comment-menu-mount"));
		if (!slots.length) return;
		const config = unsafeWindow$1.__config__, data = config?.postData, known = Array.isArray(data?.comments);
		for (const slot of slots) {
			const item = slot.closest("#nsk-body-left .content-item");
			if (!item || parsed && !parsed(item) || nsmaxReservedMenus.get(slot) === known) continue;
			const main = !!item.closest(".nsk-post"), row = known ? data.comments.find((one) => String(one.floorIndex) === (main ? "0" : item.id)) : null;
			const signed = !known || !!config.user, actions = [["点赞", row?.upvoteCount, row?.upvoted], ["加鸡腿", row?.likeCount, row?.liked], ["反对", row?.dislikeCount, row?.disliked]];
			if (main) actions.push(["收藏", data?.collectionCount, data?.collected]);
			else if (known && signed && config.user.member_id === data.op?.uid) actions.push(["置顶", "置顶", row?.pined]);
			if (signed) actions.push(["引用", "引用"], row?.poster?.isMe ? ["编辑", "编辑"] : ["回复", "回复"]);
			slot.replaceChildren(...actions.map(([title, text, on]) => {
				const action = document.createElement("div");
				action.className = on ? "menu-item clicked" : "menu-item";
				action.title = title;
				action.append(document.createElement("span"));
				action.firstChild.textContent = String(text ?? 0);
				return action;
			}));
			slot.classList.add("comment-menu");
			if (main) slot.classList.add("topic-actions");
			slot.setAttribute("aria-hidden", "true");
			slot.style.setProperty("visibility", "hidden", "important");
			nsmaxReservedMenus.set(slot, known);
			// 重填的按钮和上一次字面一样时，下面会当成整理过了跳过，数字 0 就露出来占地方
			nsmaxCleanedMenus.delete(slot);
			nsmaxCleanPostActions(slot);
		}
	}
	function nsmaxGroupFloorActions(parsed, items) {
		if (!items) nsmaxReserveMenus(parsed);
		for (const item of items || document.querySelectorAll("ul.comments li.content-item")) {
			if (parsed && !parsed(item)) continue;
			const menu = item.querySelector(":scope > .comment-menu");
			const floor = item.querySelector(":scope > .nsk-content-meta-info > .floor-link-wrapper");
			let actions = item.querySelector(":scope > .nsmax-floor-actions");
			// 超过 30 天的楼层时间是「2026-09-29 03:01」这种完整日期（其余是「3 小时前」）：手机上这一层的操作胶囊整排放到时间下面一行，
			// 不和长日期挤在一行（字体宽一点就只剩「回复」一个掉到第二行，2026-11-08）
			const stamp = item.querySelector(":scope > .nsk-content-meta-info time");
			const stampText = stamp?.textContent.trim() || "";
			if (actions && !menu && !actions.querySelector(".menu-item:not([data-nsmax-compact-action]), .hot-badge") && nsmaxGroupedFloors.get(item) === stampText) continue;
			nsmaxFlag(item, "data-nsmax-long-time", /^\d{4}-\d/.test(stampText));
			if (!actions && menu && floor) {
				actions = document.createElement("div"); actions.className = "nsmax-floor-actions";
				// 放在楼中楼的框前面：站点按「这一层里第一个占位」挂菜单，自己的占位要排在楼中楼里那些的前面
				const box = item.querySelector(":scope > .nsmax-floor-box");
				if (box) box.before(actions); else item.append(actions);
				actions.append(menu, floor);
			}
			if (!actions) continue;
			// 热评标记放到名字后面（和楼主、等级标签一排）：留在右侧操作区里，有 / 没有热评的楼层操作图标就对不齐
			const hot = actions.querySelector(".hot-badge");
			const author = item.querySelector(":scope > .nsk-content-meta-info .author-info");
			if (hot && author) author.append(hot);
			// 自己楼层的「编辑」就留在操作胶囊里（sb.sb 的编辑也在这一排）。2026-10-23：以前另在时间后面补一个小字「编辑」、
			// 再把胶囊里的藏起来；后来胶囊样式加了权重，藏不住，同一层出现两个「编辑」
			for (const action of actions.querySelectorAll(".menu-item:not([data-nsmax-compact-action])")) {
				const label = action.title || Array.from(action.querySelectorAll("span")).map(span => span.textContent.trim()).find(text => /^(点赞|加鸡腿|反对|收藏|引用|回复|举报|编辑)$/.test(text));
				if (label) { if (!action.title) action.title = label; if (!action.hasAttribute("aria-label")) action.setAttribute("aria-label", label); }
				for (const span of action.querySelectorAll(":scope > span")) {
					const text = span.textContent.trim();
					if (/^[\d.,]+(?:[kKwW万千])?$/.test(text)) span.setAttribute("data-nsmax-action-count", "");
					else span.setAttribute("data-nsmax-action-label", "");
				}
				action.setAttribute("data-nsmax-compact-action", "");
			}
			if (!item.querySelector(":scope > .comment-menu") && !actions.querySelector(".menu-item:not([data-nsmax-compact-action]), .hot-badge")) nsmaxGroupedFloors.set(item, stampText);
		}
	}
	// 正文图片：一出现就排成最终样子（sb.sb .post-image-link：左对齐、单独一块、小圆角），不等图片下载完。以前要下载完、量过尺寸才换，
	// 图片先按站点自带的「上下 1rem、左右缩进 2.5%」放着，下好后突然往左上跳一截。表情不动；下载完发现其实很小（见 nsmaxInlineImage）
	// 再退回行内。页面解析阶段就会跑一遍（nsmaxEarlyVisuals）
	// 2026-12-27：同一段里有字的图也单独成块。以前不管：楼中楼里跟在「@某某 #楼号」后面的图只有 25px 高，一级楼层里那几个字落在图的左下角
	var nsmaxClassifiedImages = new WeakSet();
	// 留在字里的小图：图标（宽高都不超过 96px）、徽章（不超过 40px 高的横条）
	function nsmaxInlineImage(width, height) {
		return height <= 40 || width <= 96 && height <= 96;
	}
	function nsmaxSetPostImage(image, on) {
		const parent = image.parentElement, paragraph = image.closest("p"), link = parent?.tagName === "A" && !parent.textContent.trim() ? parent : null;
		image.classList.toggle("nsmax-post-image", on);
		if (link) {
			const block = !!link.querySelector(".nsmax-post-image");
			link.classList.toggle("post-image-link", block);
			link.classList.toggle("post-image-break", block);
		}
		paragraph?.classList.toggle("nsmax-image-paragraph", !!paragraph.querySelector(".nsmax-post-image") && !paragraph.textContent.trim());
		// 同一段里图的前面、后面还有东西（字、另一张图）：那一边留 6px，段落头尾不多留
		const box = link || image, beside = (node, side) => {
			do node = node[side]; while (node && node.nodeType !== 1 && !node.data.trim());
			return node;
		};
		let next = beside(box, "nextSibling");
		// 紧跟在图后面的换行收起：图自己就占一行，留着会多空出一行
		if (next?.nodeName === "BR") {
			next.toggleAttribute("data-nsmax-image-br", on);
			next = beside(next, "nextSibling");
		}
		box.toggleAttribute("data-nsmax-gap-above", on && !!beside(box, "previousSibling"));
		box.toggleAttribute("data-nsmax-gap-below", on && !!next);
	}
	// 图片没加载出来（2026-12-27）：以前什么也不留，只贴了一张图的楼层看着是空的。原来的位置换成一行小字：写明没加载出来、是哪个图床，
	// 可以重试，也可以单独打开原图。图外面包着链接时放在链接后面（链接里不能再放按钮和链接），链接也给一个入口
	var nsmaxBrokenImages = new WeakMap();
	function nsmaxShowBrokenImage(image) {
		const shown = nsmaxBrokenImages.get(image);
		if (shown) return shown.failed();
		let host = "";
		try { host = new URL(image.src, location.href).hostname; } catch {}
		const link = image.closest("a[href]"), note = document.createElement("span");
		note.className = "nsmax-image-broken";
		note.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 2 20 20M10.41 10.41a2 2 0 1 1-2.83-2.83M13.5 13.5 6 21M18 12l3 3M3.59 3.59A2 2 0 0 0 3 5v14a2 2 0 0 0 2 2h14c.55 0 1.05-.22 1.41-.59M21 15V5a2 2 0 0 0-2-2H9"/></svg><span class="nsmax-image-broken-text">图片没加载出来</span><span class="nsmax-image-broken-host"></span><button type="button">重试</button><a target="_blank" rel="noopener noreferrer">原图</a>';
		const [text, from] = note.querySelectorAll("span"), retry = note.querySelector("button"), open = note.querySelector("a");
		from.textContent = host;
		open.href = open.title = image.src;
		if (link && link.href !== image.src) {
			const go = open.cloneNode();
			go.href = go.title = link.href;
			go.textContent = "链接";
			note.append(go);
		}
		let since = 0;
		const busy = (on) => {
			note.toggleAttribute("data-nsmax-busy", on);
			if (on) since = performance.now();
		};
		retry.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
			if (note.hasAttribute("data-nsmax-busy")) return;
			busy(true);
			// 藏着的图不算进了屏幕：还写着 lazy 就一直不会去取。Safari 里把同一个地址再写一遍不会重新去取，先拿掉再写
			const src = image.getAttribute("src");
			image.loading = "eager";
			image.removeAttribute("src");
			image.src = src;
		});
		const loaded = () => {
			nsmaxBrokenImages.delete(image);
			note.remove();
			image.removeAttribute("data-nsmax-broken");
			image.classList.remove("img-error", "img-loading", "skeleton");
			// 说明拿掉以后再排一遍：刚加载好那一下排的时候，说明还夹在图和后面的字中间，图下会多空出一行（2026-12-28）
			if (image.naturalWidth && image.naturalHeight && image.parentElement?.matches("p, a, li")) nsmaxSetPostImage(image, !nsmaxInlineImage(image.naturalWidth, image.naturalHeight));
		};
		image.addEventListener("load", loaded, { once: true });
		nsmaxBrokenImages.set(image, {
			// 重试又没成：至少转 0.4 秒再说，不然点了像没反应。没在重试时不算：头一次失败有时报两遍（脚本自己查出来一遍、排着队的错误事件又一遍）
			failed: () => note.hasAttribute("data-nsmax-busy") && setTimeout(() => {
				if (!note.isConnected) return;
				busy(false);
				text.textContent = "还是没加载出来";
			}, Math.max(0, 400 - (performance.now() - since)))
		});
		nsmaxSetPostImage(image, false);
		image.setAttribute("data-nsmax-broken", "");
		(link || image).after(note);
	}
	function nsmaxWatchBrokenImage(image) {
		// 只管正常的网址：data: 没有原图可看，javascript: 这类更不能做成「原图」链接
		if (!image.getAttribute("src") || !/^https?:/i.test(image.src)) return;
		image.addEventListener("error", () => nsmaxTry("nsmaxShowBrokenImage", () => nsmaxShowBrokenImage(image)));
		// 轮到这里时已经失败了，不会再报错；没写尺寸的 SVG 下好了宽也是 0，所以再让浏览器解码一次确认
		if (image.complete && !image.naturalWidth) image.decode().catch(() => { if (image.complete && !image.naturalWidth) nsmaxTry("nsmaxShowBrokenImage", () => nsmaxShowBrokenImage(image)); });
	}
	// 正文配图的尺寸记在本机（2026-11-23）：图片没下好之前浏览器不知道多高，先按 0 排，下好后整段正文往下一推（测试页一张 1200×800
	// 的首图推下去 480px，进帖子后第 0.7 秒整屏一跳）。下好过一次就记下宽高（图片地址 → 宽×高，最多 500 张），再看到同一张图
	// （回到这一帖、翻回这一页、列表悬停预览预热过的首图）时，没下完也先按记下的尺寸占好位置（design.css 末尾「进页面不跳」，data-nsmax-sized）。
	// 只占正文里单独成块的配图；尺寸和下好后的实际尺寸对不上（图床换了图）就撤掉占位、改记新的
	var NSMAX_IMAGE_SIZES_KEY = "nsmax:image-sizes";
	var nsmaxImageSizeStore;
	var nsmaxImageSizeSaving = 0;
	function nsmaxImageSizes() {
		if (nsmaxImageSizeStore) return nsmaxImageSizeStore;
		nsmaxImageSizeStore = new Map();
		try {
			for (const [src, size] of Object.entries(JSON.parse(localStorage.getItem(NSMAX_IMAGE_SIZES_KEY) || "{}"))) if (typeof size === "string" && /^\d+x\d+$/.test(size)) nsmaxImageSizeStore.set(src, size);
		} catch {}
		return nsmaxImageSizeStore;
	}
	function nsmaxRememberImageSize(src, width, height) {
		if (!src || !/^https?:/.test(src) || src.length > 400 || !(width > 0) || !(height > 0)) return;
		const map = nsmaxImageSizes(), size = `${width}x${height}`;
		if (map.get(src) === size) return;
		map.delete(src);
		map.set(src, size);
		while (map.size > 500) map.delete(map.keys().next().value);
		if (nsmaxImageSizeSaving) return;
		nsmaxImageSizeSaving = setTimeout(() => {
			nsmaxImageSizeSaving = 0;
			try { localStorage.setItem(NSMAX_IMAGE_SIZES_KEY, JSON.stringify(Object.fromEntries(nsmaxImageSizes()))); } catch {}
		}, 1500);
	}
	function nsmaxClassifyPostImages(parsed) {
		for (const image of document.querySelectorAll(".nsk-post article.post-content img, ul.comments article.post-content img")) {
			if (nsmaxClassifiedImages.has(image) || parsed && !parsed(image.closest("p, li") || image)) continue;
			nsmaxClassifiedImages.add(image);
			// 图片在后台线程解码（2026-10-20）：几 MB 的截图滚进屏幕时不再占着主线程解码、把滚动卡一下
			if (!image.hasAttribute("decoding")) image.decoding = "async";
			const parent = image.parentElement;
			const emoji = /emoji|smoji|sticker|expression|emoticon|yct\d|xhj\d|表情/i.test(image.className + " " + image.alt + " " + image.src);
			// 投票里的投票人头像、指向个人主页的小头像不是正文配图（以前被当成大图，每个头像单独占一行，一个投票拉得两三千像素高）
			if (emoji || image.closest(".vote-panel") || parent?.matches('a[href*="/space/"]')) continue;
			nsmaxWatchBrokenImage(image);
			if (!parent?.matches("p, a, li")) continue;
			const src = image.src, size = image.complete ? null : nsmaxImageSizes().get(src)?.split("x").map(Number);
			nsmaxSetPostImage(image, !(size && nsmaxInlineImage(...size)));
			if (size && !image.hasAttribute("width") && !image.hasAttribute("height")) {
				image.style.setProperty("--nsmax-img-w", size[0] + "px");
				image.style.setProperty("--nsmax-img-ar", size[0] + " / " + size[1]);
				image.setAttribute("data-nsmax-sized", "");
			}
			const check = () => {
				const width = image.naturalWidth, height = image.naturalHeight;
				if (!width || !height) return;
				nsmaxSetPostImage(image, !nsmaxInlineImage(width, height));
				if (image.hasAttribute("data-nsmax-sized") && image.style.getPropertyValue("--nsmax-img-ar") !== width + " / " + height) {
					image.removeAttribute("data-nsmax-sized");
					image.style.removeProperty("--nsmax-img-w");
					image.style.removeProperty("--nsmax-img-ar");
				}
				if (image.src === src) nsmaxRememberImageSize(src, width, height);
			};
			if (image.complete && image.naturalWidth) check();
			else image.addEventListener("load", check, { once: true });
		}
	}
	// 帖子页经典布局（sb.sb 帖子页默认的 .post-dz，用户 2026-10-17 图七）：每层左边一栏作者——88px 头像、名字、UID、等级和
	// 帖子 / 鸡腿 / 星辰。不放 sb.sb 的勋章、头衔、宠物（NodeSeek 没有）。头像、名字、UID 用楼层里现成的；等级和三个数字要读
	// /api/account/getInfo。「简洁模式」（html[data-nsmax-post-layout=simple]）是以前的紧凑排法：作者栏由 CSS 收起，切换时不改 DOM。
	// 2026-10-19 进帖子不再「卡一下」：以前作者栏先只有头像和名字，出现在屏幕上才去读资料，读到后再插进等级和三格数字，作者栏一下
	// 变高，下面的楼层整个往下跳（真站上晚半秒到一秒）。现在等级和三格一建作者栏就放好（先用本机记下的资料，没有就是「—」），
	// 页面一解析出楼层就开始读，读到后只换字；读过的人记在本机（localStorage，最多 600 人），再进帖子直接是完整的
	var NSMAX_MEMBER_TTL = 6e5;
	var NSMAX_MEMBERS_KEY = "nsmax:members";
	var nsmaxMemberStore;
	function nsmaxMembers() {
		if (nsmaxMemberStore) return nsmaxMemberStore;
		nsmaxMemberStore = new Map();
		try {
			for (const [id, value] of Object.entries(JSON.parse(localStorage.getItem(NSMAX_MEMBERS_KEY) || "{}"))) if (value && typeof value === "object" && Number.isFinite(value.at)) nsmaxMemberStore.set(id, value);
		} catch {}
		return nsmaxMemberStore;
	}
	var nsmaxMembersSaving = 0;
	function nsmaxRememberMember(id, detail) {
		const map = nsmaxMembers();
		map.delete(id);
		map.set(id, { at: Date.now(), ...detail });
		while (map.size > 600) map.delete(map.keys().next().value);
		// 一页十几个人：合在一起写一次
		if (!nsmaxMembersSaving) nsmaxMembersSaving = setTimeout(() => {
			nsmaxMembersSaving = 0;
			try { localStorage.setItem(NSMAX_MEMBERS_KEY, JSON.stringify(Object.fromEntries(nsmaxMembers()))); } catch {}
		}, 500);
	}
	var nsmaxMemberCache = new Map();
	// 本机记下的作者资料还能直接用：10 分钟内读的，而且带注册时间（活跃度标签要用；2026-10-31 以前记下的没有，重读一次）
	function nsmaxMemberFresh(stored) {
		return !!stored && Date.now() - stored.at < NSMAX_MEMBER_TTL && Object.hasOwn(stored, "created_at");
	}
	function nsmaxMemberInfo(id, request) {
		const key = String(id);
		const hit = nsmaxMemberCache.get(key);
		if (hit && Date.now() - hit.at < NSMAX_MEMBER_TTL) return hit.promise;
		const stored = nsmaxMembers().get(key);
		if (nsmaxMemberFresh(stored)) {
			const promise = Promise.resolve(stored);
			nsmaxMemberCache.set(key, { at: stored.at, promise });
			return promise;
		}
		const at = Date.now();
		const promise = request("/api/account/getInfo/" + key).then((data) => {
			const detail = data?.detail || data?.data;
			if (!detail || typeof detail !== "object") throw new Error("资料读取失败");
			const kept = { rank: detail.rank, coin: detail.coin, stardust: detail.stardust, nPost: detail.nPost, nComment: detail.nComment, created_at: detail.created_at ?? "" };
			nsmaxRememberMember(key, kept);
			return kept;
		});
		promise.catch(() => nsmaxMemberCache.delete(key));
		nsmaxMemberCache.set(key, { at, promise });
		return promise;
	}
	// 页面还在解析、功能模块还没启动时就读作者资料用的请求：同时最多 4 个；站点正在限流（脚本记下的冷却时间没过）时不读，
	// 留给模块启动后的 nsmaxLoadAuthorStats 走带冷却、重试的请求队列。priority：后台提前准备的（悬停、首屏以外）用 "low"，
	// 不和页面自己的请求、点开链接抢网速
	var nsmaxEarlyFetchQueue = [];
	var nsmaxEarlyFetchActive = 0;
	function nsmaxEarlyJson(url, priority = "auto") {
		try {
			if (nsmaxLocalGet(COOLDOWN_KEY(), 0) > Date.now()) return Promise.reject(new Error("站点限流中"));
		} catch {}
		if (priority === "low" && nsmaxBackgroundPaused()) return Promise.reject(nsmaxRateLimitedError());
		return new Promise((resolve, reject) => {
			const run = () => {
				nsmaxEarlyFetchActive++;
				nsmaxFetch(url, { credentials: "same-origin", headers: { accept: "application/json" }, priority }).then((response) => {
					if (!response.ok) throw new Error(`请求失败（HTTP ${response.status}）`);
					return response.json();
				}).then(resolve, reject).finally(() => {
					nsmaxEarlyFetchActive--;
					nsmaxEarlyFetchQueue.shift()?.();
				});
			};
			if (nsmaxEarlyFetchActive < 4) run();
			else nsmaxEarlyFetchQueue.push(run);
		});
	}
	// 点开帖子之前先把东西备好（2026-10-20）：鼠标停在帖子标题上时「帖子卡片预览」本来就要取这篇帖子，取到后顺手——
	// 1. 正文前几张图（主帖 3 张、前两层回复各 1 张）：先连上图床（第一次连一个图床要多花 0.2～0.4 秒），在后台下好，点开时直接出来；
	// 2. 主帖和前几层回复的作者资料（等级、帖子 / 鸡腿 / 星辰）：读好记在本机，点开时作者栏第一帧就是完整的，不再「闪一下才出现」。
	// 都是低优先级请求，同一篇只准备一次；省流量模式下不做。帖子网页本身同一篇只取一次（以前预览一篇要取两遍）。
	// priority：预览卡要马上显示的那篇用 "auto"（2026-10-20：以前也是 "low"，页面上图片多时卡片要排在图片后面）
	var nsmaxPostHtmlCache = new Map();
	function nsmaxPostHtmlScopeRank(scope) {
		return scope === "full" ? 2 : scope === "comments" ? 1 : 0;
	}
	function nsmaxPostHtml(request, href, priority = "low", options = {}) {
		const key = String(href).replace(/#.*$/, "");
		const { scope: explicitScope, ...reqOptions } = options;
		const scope = explicitScope || (reqOptions.until === "</article>" ? "op" : reqOptions.until ? "comments" : "full");
		const hit = nsmaxPostHtmlCache.get(key);
		if (hit && Date.now() - hit.at < 3e5 && nsmaxPostHtmlScopeRank(hit.scope) >= nsmaxPostHtmlScopeRank(scope)) {
			// 后台排着队的那份（还没发出去）现在有人主动悬停要看：提到最前面
			if (priority !== "low" && priority !== "scan") hit.queue.promote?.();
			return hit.promise;
		}
		// reqOptions 透传给 request：悬停预览用 { until: "</article>", scope: "op" }，抽奖扫描用两阶段提前中止
		const queue = {};
		const entry = { at: Date.now(), scope, queue, promise: request(key, { responseType: "text", priority, queue, ...reqOptions }) };
		nsmaxPostHtmlCache.set(key, entry);
		entry.promise.catch(() => {
			if (nsmaxPostHtmlCache.get(key) === entry) nsmaxPostHtmlCache.delete(key);
		});
		// 留 64 篇：扫完一整页 50 篇抽奖帖也不挤掉悬停预览刚取的帖子
		while (nsmaxPostHtmlCache.size > 64) nsmaxPostHtmlCache.delete(nsmaxPostHtmlCache.keys().next().value);
		return entry.promise;
	}
	var nsmaxWarmedPosts = new Set();
	var nsmaxWarmImages = [];
	var nsmaxPreconnected = new Set();
	function nsmaxPreconnect(origin) {
		if (!origin || origin === location.origin || nsmaxPreconnected.has(origin) || nsmaxPreconnected.size >= 30) return;
		nsmaxPreconnected.add(origin);
		const link = document.createElement("link");
		link.rel = "preconnect";
		link.href = origin;
		(document.head || document.documentElement).append(link);
	}
	function nsmaxWarmImage(src, base, priority = "low") {
		let url;
		try { url = new URL(src, base); } catch { return; }
		if (!/^https?:$/.test(url.protocol)) return;
		nsmaxPreconnect(url.origin);
		if (nsmaxWarmImages.some((image) => image.src === url.href)) return;
		const image = new Image();
		image.decoding = "async";
		image.fetchPriority = priority;
		// 预热下好的图记下尺寸：点进帖子时还没从缓存里解出来，也先按这个占好位置（见 nsmaxImageSizes）
		image.addEventListener("load", () => nsmaxRememberImageSize(url.href, image.naturalWidth, image.naturalHeight), { once: true });
		image.src = url.href;
		nsmaxWarmImages.push(image);
		if (nsmaxWarmImages.length > 40) nsmaxWarmImages.shift();
	}
	// doc：DOMParser 解析好的帖子页。priority：悬停预览用 "high"（图片早点出来），点开前预热用默认的 "low"
	function nsmaxWarmPost(href, doc, priority = "low") {
		const key = String(href).replace(/#.*$/, "");
		if (!doc || nsmaxWarmedPosts.has(key) || navigator.connection?.saveData) return;
		nsmaxWarmedPosts.add(key);
		const op = doc.querySelector(".nsk-post article.post-content");
		for (const image of Array.from(op?.querySelectorAll("img:not(.sticker)") || []).slice(0, 3)) nsmaxWarmImage(image.getAttribute("src"), key, priority);
		for (const article of Array.from(doc.querySelectorAll("ul.comments > li.content-item > article.post-content")).slice(0, 2)) {
			const image = article.querySelector("img:not(.sticker)");
			if (image) nsmaxWarmImage(image.getAttribute("src"), key);
		}
		nsmaxWarmAuthors(doc, 6);
	}
	// 一页楼层（当前页面，或者取来的另一页）前 limit 位作者里，本机没记下或者超过 10 分钟的，低优先级读好
	function nsmaxWarmAuthors(doc, limit) {
		if (navigator.connection?.saveData) return;
		const ids = [];
		for (const link of doc.querySelectorAll(".nsk-post > .content-item > .nsk-content-meta-info .author-info > a[href*='/space/'], ul.comments > li.content-item > .nsk-content-meta-info .author-info > a[href*='/space/']")) {
			const id = link.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1];
			if (id && !ids.includes(id)) ids.push(id);
			if (ids.length >= limit) break;
		}
		for (const id of ids) {
			// 头像也先下好（作者栏的 88px 头像点开时直接出来）
			nsmaxWarmImage(`/avatar/${id}.png`, location.href);
			if (nsmaxMemberFresh(nsmaxMembers().get(id))) continue;
			nsmaxMemberInfo(id, (url) => nsmaxEarlyJson(url, "low")).catch(() => {});
		}
	}
	function nsmaxPostLayout() {
		try { return localStorage.getItem("nsmax:post-layout") === "simple" ? "simple" : "classic"; } catch { return "classic"; }
	}
	// 每层（主帖和回复，楼中楼不算）前面放一栏作者；名字或作者变了（站点重新渲染）就重做，否则不动 DOM
	var nsmaxAuthorColTemplate = null;
	function nsmaxCreateAuthorColTemplate() {
		const column = document.createElement("aside");
		column.className = "nsmax-author-col";
		const avatar = document.createElement("a");
		avatar.className = "nsmax-author-avatar";
		avatar.tabIndex = -1;
		avatar.setAttribute("aria-hidden", "true");
		const image = document.createElement("img");
		image.alt = "";
		image.decoding = "async";
		avatar.append(image);
		const who = document.createElement("div");
		who.className = "nsmax-author-who";
		const link = document.createElement("a");
		link.className = "nsmax-author-name";
		const uid = document.createElement("span");
		uid.className = "nsmax-author-uid";
		const level = document.createElement("span");
		level.className = "nsmax-author-level";
		level.setAttribute("data-nsmax-pending", "");
		nsmaxApplyLevel(level, 1);
		const stats = document.createElement("div");
		stats.className = "nsmax-author-stats";
		stats.setAttribute("data-nsmax-pending", "");
		for (const [text, title] of [["帖子", "主题和评论加起来，点开看 TA 的主题"], ["鸡腿", "鸡腿"], ["星辰", "星辰"]]) {
			const cell = document.createElement("a");
			cell.title = title;
			const b = document.createElement("b");
			b.textContent = "—";
			const span = document.createElement("span");
			span.textContent = text;
			cell.append(b, span);
			stats.append(cell);
		}
		who.append(link, uid, level, stats);
		column.append(avatar, who);
		return column;
	}
	function nsmaxBuildAuthorColumns(parsed) {
		if (!/^\/post-\d+/.test(location.pathname)) return;
		for (const floor of document.querySelectorAll("#nsk-body-left .nsk-post > .content-item, #nsk-body-left ul.comments > li.content-item")) {
			if (parsed && !parsed(floor)) continue;
			const name = floor.querySelector(":scope > .nsk-content-meta-info .author-info > a[href*='/space/']");
			const id = name?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1];
			if (!id) continue;
			const label = name.textContent.trim();
			let column = floor.querySelector(":scope > .nsmax-author-col");
			if (column && column.dataset.nsmaxUid === id && column.dataset.nsmaxName === label) continue;
			column?.remove();
			column = (nsmaxAuthorColTemplate ||= nsmaxCreateAuthorColTemplate()).cloneNode(true);
			column.dataset.nsmaxUid = id;
			column.dataset.nsmaxName = label;
			const spaceHref = "/space/" + id;
			const avatar = column.firstElementChild;
			avatar.href = spaceHref;
			avatar.firstElementChild.src = floor.querySelector(":scope > .nsk-content-meta-info .avatar-wrapper img")?.getAttribute("src") || "/avatar/" + id + ".png";
			const who = avatar.nextElementSibling;
			const link = who.firstElementChild;
			link.href = spaceHref;
			link.textContent = label;
			link.nextElementSibling.textContent = "UID " + id;
			const cells = who.lastElementChild.children;
			cells[0].href = `${spaceHref}#/discussions`;
			cells[1].href = spaceHref;
			cells[2].href = spaceHref;
			floor.prepend(column);
			nsmaxPrefetchAuthor(column);
		}
	}
	// 作者栏一建好：本机记下过这个人就先填上（10 分钟内读过的算准的，不再读）；没记下或者旧了，首屏那几层（主帖和前 4 层回复）
	// 马上去读，读到后换字；再往下的等页面解析完、空下来以后低优先级读（2026-10-20：以前等滚到附近才读，滚得快时徽章晚一步才出来）
	var nsmaxAuthorPrefetched = 0;
	var nsmaxAuthorLater = null;
	function nsmaxPrefetchAuthor(column) {
		const id = column.dataset.nsmaxUid;
		const stored = nsmaxMembers().get(id);
		if (stored) nsmaxFillAuthor(column, stored, !nsmaxMemberFresh(stored));
		if (column.hasAttribute("data-nsmax-filled") || document.documentElement.dataset.nsmaxPostLayout === "simple") return;
		if (!nsmaxMemberCache.has(id)) {
			if (nsmaxAuthorPrefetched >= 5) {
				(nsmaxAuthorLater ||= nsmaxScheduleLaterAuthors()).add(column);
				return;
			}
			nsmaxAuthorPrefetched++;
		}
		nsmaxMemberInfo(id, nsmaxEarlyJson).then((detail) => nsmaxFillAuthor(column, detail)).catch(() => {});
	}
	function nsmaxScheduleLaterAuthors() {
		const columns = new Set();
		const run = () => {
			nsmaxAuthorLater = null;
			for (const column of columns) {
				if (!column.isConnected || column.hasAttribute("data-nsmax-filled")) continue;
				nsmaxMemberInfo(column.dataset.nsmaxUid, (url) => nsmaxEarlyJson(url, "low")).then((detail) => nsmaxFillAuthor(column, detail)).catch(() => {});
			}
		};
		// 页面解析完、站点脚本跑完以后，停 0.6 秒、主线程空下来就读。不等 load（2026-10-20）：load 要等所有图片下完，
		// 图床慢的帖子要多等好几秒；这些请求是低优先级，不和图片抢
		const idle = () => setTimeout(() => typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 1500 }) : run(), 600);
		if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", idle, { once: true });
		else idle();
		return columns;
	}
	// 作者栏出现在屏幕上时再读资料：等级徽章 + 帖子（主题 + 评论）/ 鸡腿 / 星辰
	var nsmaxAuthorWatched = new WeakSet();
	var nsmaxAuthorObserver;
	function nsmaxLoadAuthorStats(ctx) {
		if (!/^\/post-\d+/.test(location.pathname) || typeof IntersectionObserver !== "function") return;
		nsmaxAuthorObserver ||= new IntersectionObserver((entries) => {
			for (const entry of entries) {
				if (!entry.isIntersecting) continue;
				const column = entry.target;
				nsmaxAuthorObserver.unobserve(column);
				if (document.documentElement.dataset.nsmaxPostLayout === "simple") {
					nsmaxAuthorWatched.delete(column);
					continue;
				}
				nsmaxMemberInfo(column.dataset.nsmaxUid, ctx.request).then((detail) => nsmaxFillAuthor(column, detail)).catch(() => {});
			}
			// 提前一屏多就读：滚到那一层时数字已经在了
		}, { rootMargin: "900px 0px" });
		for (const column of document.querySelectorAll("#nsk-body-left .nsmax-author-col:not([data-nsmax-filled])")) {
			if (nsmaxAuthorWatched.has(column)) continue;
			nsmaxAuthorWatched.add(column);
			nsmaxAuthorObserver.observe(column);
		}
	}
	// 把资料填进作者栏里已经放好的等级徽章和三格（nsmaxBuildAuthorColumns）：只改字和等级属性，不加删元素，作者栏高度不变。
	// stale：本机记下的旧资料，先填上，之后读到新的再换（不标「已填好」）
	function nsmaxFillAuthor(column, detail, stale = false) {
		if (!column.isConnected || column.hasAttribute("data-nsmax-filled") || !detail) return;
		const who = column.querySelector(".nsmax-author-who");
		if (!who) return;
		const number = (value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
		const level = number(detail.rank);
		const badge = who.querySelector(":scope > .nsmax-author-level");
		if (badge && level !== null && level >= 0) {
			nsmaxApplyLevel(badge, level);
			nsmaxDropAttr(badge, "data-nsmax-pending");
		}
		const posts = number(detail.nPost), comments = number(detail.nComment);
		const values = [posts === null && comments === null ? null : (posts || 0) + (comments || 0), number(detail.coin), number(detail.stardust)];
		const stats = who.querySelector(":scope > .nsmax-author-stats");
		// 等级徽章后面放活跃度标签（见 nsmaxActivity）；旧记录没有注册时间时先不放，读到新的再补
		nsmaxRenderActivity(who, detail, stats);
		if (stats && values.some((value) => value !== null)) nsmaxDropAttr(stats, "data-nsmax-pending");
		who.querySelectorAll(":scope > .nsmax-author-stats > a > b").forEach((b, index) => {
			const value = values[index];
			nsmaxSetText(b, value === null || value === undefined ? "—" : value >= 1e5 ? (value / 1e4).toFixed(value >= 1e6 ? 0 : 1) + "万" : String(value));
		});
		if (!stale) column.setAttribute("data-nsmax-filled", "");
	}
	// 楼中楼（sb.sb .floor-box，图五）：回复某一层的楼层（第一段以「@某某 #楼号」开头、楼号是本页更早的一层）挪进那一层（多轮对话都挂在
	// 最外层，只有一级）末尾的一个次底色圆角框里；框底「共 N 条回复」+「我也说一句」。挪的是站点原来的楼层节点，操作、锚点、草稿都还在。
	// 页面解析阶段就整理（解析到哪层整理到哪层），首屏不会先平铺再收进框里
	var nsmaxNestedMoved = new WeakSet();
	function nsmaxCreateFloorBox(rootFloor) {
		const box = document.createElement("div");
		box.className = "nsmax-floor-box";
		const replies = document.createElement("ul");
		replies.className = "nsmax-nested-replies";
		replies.setAttribute("aria-label", "楼中楼回复");
		const foot = document.createElement("div");
		foot.className = "nsmax-fb-foot";
		const count = document.createElement("span");
		count.className = "nsmax-fb-count";
		const say = document.createElement("button");
		say.type = "button";
		say.className = "nsmax-fb-say";
		say.textContent = "我也说一句";
		// 「我也说一句」就是回复这一层：点外层楼层自己的「回复」（站点填「@层主 #楼号」，回复框挪到这里）
		say.addEventListener("click", () => rootFloor.querySelector(":scope > .nsmax-floor-actions .menu-item[title='回复'], :scope > .comment-menu .menu-item[title='回复']")?.click());
		// 回复多（超过 5 条）时只露前 3 条，框底「展开其余 N 条」；展开后同一个按钮写「收起」（见 nsmaxFoldFloorBox）
		const more = document.createElement("button");
		more.type = "button";
		more.className = "nsmax-fb-more";
		more.hidden = true;
		more.addEventListener("click", () => {
			const open = !box.hasAttribute("data-nsmax-fb-open");
			const before = foot.getBoundingClientRect().top;
			// 展开时刚露出来的几条轻轻显现一下（design.css nsmax-fold-in）：nsmaxFoldFloorBox 展开时当场就把这几条的 data-nsmax-fb-fold 去掉了，
			// 样式认不出是哪几条（v1.9.84 那条规则从来没生效过），这里先记下来，另打一个一次性的标记，播完或 400ms 后去掉（2026-11-28）
			const revealed = open && !nsmaxReducedMotion() ? Array.from(replies.querySelectorAll(":scope > li[data-nsmax-fb-fold]")) : [];
			box.toggleAttribute("data-nsmax-fb-open", open);
			nsmaxFoldFloorBox(box);
			for (const row of revealed) {
				if (row.hasAttribute("data-nsmax-fb-fold") || row.hidden) continue;
				// 上一次的还没收（收起又马上展开）：先收掉，免得它的定时器把这一次的标记提前摘了
				row._nsmaxFbReveal?.();
				const clear = () => {
					clearTimeout(timer);
					row.removeEventListener("animationend", onEnd);
					row.removeAttribute("data-nsmax-fb-reveal");
					if (row._nsmaxFbReveal === clear) row._nsmaxFbReveal = null;
				};
				row._nsmaxFbReveal = clear;
				const onEnd = (event) => { if (event.target === row) clear(); };
				const timer = setTimeout(clear, 400);
				row.addEventListener("animationend", onEnd);
				row.setAttribute("data-nsmax-fb-reveal", "");
			}
			// 收起时框底留在鼠标下面（框上面的几条收掉了，页面跟着往回滚同样的距离），不会一下跳到别的楼层
			const shift = foot.getBoundingClientRect().top - before;
			if (!open && shift) window.scrollBy({ top: shift, behavior: "instant" });
		});
		foot.append(count, more, say);
		box.append(replies, foot);
		// 鼠标在框里时外层楼层不再跟着整块变色（只有框里那一条变色）；没有 :has()，用属性告诉样式
		box.addEventListener("pointerenter", () => rootFloor.setAttribute("data-nsmax-fb-hover", ""));
		box.addEventListener("pointerleave", () => rootFloor.removeAttribute("data-nsmax-fb-hover"));
		return box;
	}
	// 楼中楼收起：看得见的回复（站点隐藏的、关键词「直接隐藏」的不算）超过 5 条时，第 4 条起打上 data-nsmax-fb-fold，样式只在
	// 框带 data-nsmax-fb-collapsed 时藏它们（电脑端，只看楼主时不收）。链接到的那条（#楼号）、正在回复的那条、自己刚回的最后一条
	// 一直露着。之后翻页 / 自动加载再收进来的回复每次整理都重新算，照样收着。返回看得见的条数（框底「共 N 条回复」）
	var nsmaxFoldHashBound = false;
	function nsmaxFoldFloorBox(box) {
		const list = box.querySelector(":scope > .nsmax-nested-replies");
		if (!list) return 0;
		// 地址栏换到某一条楼中楼（点「回复 某某」、站内 #楼号 链接）：那条要是收着，先露出来再滚过去（藏着时浏览器滚不过去）
		if (!nsmaxFoldHashBound) {
			nsmaxFoldHashBound = true;
			window.addEventListener("hashchange", () => {
				let row = null;
				try { row = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch {}
				const owner = row?.closest("#nsk-body-left .nsmax-floor-box");
				if (!owner) return;
				const folded = row.hasAttribute("data-nsmax-fb-fold");
				nsmaxFoldFloorBox(owner);
				if (folded) row.scrollIntoView({ block: "start", behavior: "instant" });
			});
		}
		const rows = [];
		let shown = 0;
		for (const child of list.children) {
			if (child.matches("li.content-item")) {
				if (child.hidden) {
					nsmaxDropAttr(child, "data-nsmax-fb-fold");
					continue;
				}
				shown++;
				// 「已屏蔽一条回复」小条后面点「显示」露出来的那条：跟着小条走，不另占一条
				if (!child.previousElementSibling?.matches("li.nsmax-filtered")) rows.push(child);
			} else if (child.matches("li.nsmax-filtered")) rows.push(child);
		}
		let target = "";
		try { target = decodeURIComponent(location.hash.slice(1)); } catch {}
		const me = unsafeWindow$1.__config__?.user?.member_id;
		const last = rows[rows.length - 1];
		const pinned = (row) => !!row.id && row.id === target || row.hasAttribute("data-nsmax-reply-target") || row.hasAttribute("data-nsmax-replying") ||
			row === last && !!me && !!row.querySelector(`:scope > .nsk-content-meta-info .author-info > a.author-name[href$="/space/${me}"]`);
		const fold = rows.length > 5 && !box.hasAttribute("data-nsmax-fb-open");
		let folded = 0;
		rows.forEach((row, index) => {
			const follower = row.matches("li.nsmax-filtered") && row.nextElementSibling?.matches("li.content-item:not([hidden])") ? row.nextElementSibling : null;
			const on = fold && index >= 3 && !pinned(row) && !(follower && pinned(follower));
			if (on) folded++;
			nsmaxFlag(row, "data-nsmax-fb-fold", on);
			if (follower) nsmaxFlag(follower, "data-nsmax-fb-fold", on);
		});
		nsmaxFlag(box, "data-nsmax-fb-collapsed", folded > 0);
		const more = box.querySelector(":scope > .nsmax-fb-foot > .nsmax-fb-more");
		if (more) {
			const label = folded ? `展开其余 ${folded} 条` : rows.length > 5 ? "收起" : "";
			nsmaxSetText(more, label);
			if (more.hidden !== !label) more.hidden = !label;
			nsmaxSetAttr(more, "aria-expanded", String(!folded));
		}
		return shown;
	}
	// 每一层第一次出现时在页面上的先后（站点把热评排在最前面）：简洁模式下把楼中楼摊平回去时按这个顺序排（见 nsmaxFlattenNestedReplies）
	var nsmaxFloorOrder = new WeakMap();
	var nsmaxFloorSeq = 0;
	var nsmaxMenusSeen = false;
	function nsmaxGroupNestedReplies(parsed) {
		if (!/^\/post-\d+/.test(location.pathname)) return;
		const list = document.querySelector("#nsk-body-left ul.comments");
		if (!list) return;
		for (const item of list.children) if (!nsmaxFloorOrder.has(item) && item.matches("li.content-item[id]")) nsmaxFloorOrder.set(item, nsmaxFloorSeq++);
		// 站点还没给楼层配操作菜单就挪动楼层，配完要按楼号重新对上（见 nsmaxPageFloorMenus）；够不到页面里的菜单、上次有菜单对不上时，等站点配完再收
		if (list.querySelector(".comment-menu-mount") ? nsmaxMenusWait() || !nsmaxFloorMenus().available : nsmaxMenusWait() && !list.querySelector(".comment-menu") && document.readyState !== "complete") return;
		// 挪动之前先记下现成的菜单配的是哪一层：脚本到得晚时，站点早就配好了
		if (!nsmaxMenusSeen && list.querySelector(".comment-menu:not(.comment-menu-mount)")) {
			nsmaxMenusSeen = true;
			nsmaxTry("menus:rebind", nsmaxRebindFloorMenus);
		}
		// 简洁模式照 sb.sb：没有楼中楼，一层一层按顺序排（2026-10-24；以前简洁模式里楼中楼照样收在框里）
		if (document.documentElement.dataset.nsmaxPostLayout === "simple") {
			nsmaxFlattenNestedReplies(list);
			return;
		}
		const floors = new Map(Array.from(list.querySelectorAll("li.content-item[id]"), (item) => [item.id, item]));
		const post = location.pathname.match(/^\/post-(\d+)-/)?.[1];
		// 按楼号从小到大处理：站点把热评排在评论最前面，热评又常常是楼中楼回复。按页面顺序处理时，回复会比它回复的那一层先被收起来，
		// 那一层后来再被收进别的框，就一层套一层（2026-10-19 真站 post-893437：#1 > #40 > #42 > #43，里面几层被挤成 0～130px 宽）
		const order = Array.from(floors).sort((a, b) => Number(a[0]) - Number(b[0]));
		for (const [id, item] of order) {
			if (nsmaxNestedMoved.has(item) || parsed && !parsed(item)) continue;
			const paragraph = item.querySelector(":scope > article.post-content > p:first-child");
			// 简洁模式下摊平过的回复：开头还留着楼中楼那一行的「名字：」（见 nsmaxDecorateFloorBoxes），判断、找楼号时跳过它
			const who = paragraph?.querySelector(":scope > .nsmax-fb-who");
			if (!paragraph || !/^\s*@/.test(who ? paragraph.textContent.slice(paragraph.textContent.indexOf(who.textContent) + who.textContent.length) : paragraph.textContent)) continue;
			const link = Array.from(paragraph.querySelectorAll("a[href]")).find((anchor) => {
				if (who?.contains(anchor)) return false;
				try { const url = new URL(anchor.href, location.href); return url.origin === location.origin && /^\/post-\d+-\d+$/.test(url.pathname) && /^#\d+$/.test(url.hash); } catch { return false; }
			});
			if (!link) continue;
			const url = new URL(link.href, location.href);
			const parentId = url.hash.slice(1);
			if (!url.pathname.startsWith("/post-" + post + "-") || Number(parentId) >= Number(id)) continue;
			const parent = floors.get(parentId);
			if (!parent || parent === item || item.contains(parent)) continue;
			// 多轮回复都平铺在最外层楼层下（只有一级），不会一层层缩进成很窄的一条
			let rootFloor = parent;
			while (rootFloor.parentElement && rootFloor.parentElement !== list) {
				const ancestor = rootFloor.parentElement.closest("li.content-item");
				if (!ancestor) break;
				rootFloor = ancestor;
			}
			if (rootFloor === item || item.contains(rootFloor)) continue;
			let box = rootFloor.querySelector(":scope > .nsmax-floor-box");
			if (!box) {
				box = nsmaxCreateFloorBox(rootFloor);
				// 回复框正挂在这一层下面时，框放在回复框前面
				const inline = rootFloor.querySelector(":scope > [data-nsmax-inline]");
				if (inline) inline.before(box);
				else rootFloor.append(box);
			}
			const nested = box.querySelector(":scope > .nsmax-nested-replies");
			nsmaxNestInto(nested, item);
			// 这一层以前当过外层（它回复的那层当时还没加载出来）：自己的楼中楼框里的回复摊平到外层框里，外层才有的作者栏去掉
			const own = item.querySelector(":scope > .nsmax-floor-box");
			if (own) {
				for (const reply of own.querySelectorAll(":scope > .nsmax-nested-replies > li.content-item")) nsmaxNestInto(nested, reply);
				own.remove();
			}
			item.querySelector(":scope > .nsmax-author-col")?.remove();
			nsmaxNestedMoved.add(item);
		}
	}
	// 简洁模式：楼中楼框里的回复摊平回一层一层（按第一次出现时的先后，热评还在最前面），框去掉；只在有框时动 DOM。
	// 摊平的回复正文里留着楼中楼那一行的「名字：」（样式里不在框里时不显示），换回默认排法时 nsmaxGroupNestedReplies 再收进去
	function nsmaxFlattenNestedReplies(list) {
		const boxes = list.querySelectorAll(":scope > li.content-item > .nsmax-floor-box");
		if (!boxes.length) return;
		const nested = Array.from(list.querySelectorAll(":scope > li.content-item > .nsmax-floor-box > .nsmax-nested-replies > li.content-item"));
		for (const item of nested) {
			nsmaxNestedMoved.delete(item);
			nsmaxDropAttr(item, "data-nsmax-fb-fold");
		}
		const rank = (item) => nsmaxFloorOrder.has(item) ? nsmaxFloorOrder.get(item) : Infinity;
		const floors = Array.from(list.children).filter((item) => item.matches("li.content-item[id]")).concat(nested).sort((a, b) => rank(a) - rank(b) || Number(a.id) - Number(b.id));
		let prev = null;
		for (const item of floors) {
			if (prev) {
				if (prev.nextElementSibling !== item) prev.after(item);
			} else if (item.parentElement !== list) list.prepend(item);
			prev = item;
		}
		for (const box of boxes) box.remove();
	}
	// 楼中楼按楼号排（sb.sb 楼中楼按时间先后）：插在第一条楼号比它大的前面
	function nsmaxNestInto(nested, item) {
		const after = Array.from(nested.children).find((other) => other !== item && Number(other.id) > Number(item.id));
		if (after) {
			if (after.previousElementSibling !== item) after.before(item);
		} else if (nested.lastElementChild !== item) nested.append(item);
	}
	// 楼中楼每一条：sb.sb .floor-box-item——「名字 回复 某某：内容」一行（回复的就是层主时只写「名字：内容」），开头站点自带的
	// 「@某某 #楼号」两个链接藏起来；框底的条数跟着更新。只在没整理过时写 DOM
	function nsmaxDecorateFloorBoxes() {
		for (const box of document.querySelectorAll("#nsk-body-left .nsmax-floor-box")) {
			const items = box.querySelectorAll(":scope > .nsmax-nested-replies > li.content-item");
			nsmaxSetText(box.querySelector(":scope > .nsmax-fb-foot > .nsmax-fb-count"), `共 ${nsmaxFoldFloorBox(box)} 条回复`);
			const rootFloor = box.closest("li.content-item");
			for (const item of items) {
				const article = item.querySelector(":scope > article.post-content");
				if (!article) continue;
				const done = article.querySelector(":scope > .nsmax-fb-who, :scope > p > .nsmax-fb-who");
				if (done) {
					// 整理过、后来又被摊平到另一个外层的框里：「回复 某某」跟着新的外层重新判断（回复的就是层主时不写）
					const leads = article.querySelectorAll("a[data-nsmax-fb-lead]");
					const parentId = leads[1]?.getAttribute("href")?.match(/#(\d+)$/)?.[1];
					const to = done.querySelector(":scope > .nsmax-fb-to");
					if (parentId && parentId !== rootFloor?.id && !to) {
						const word = document.createElement("span");
						word.className = "nsmax-fb-to";
						word.textContent = "回复";
						const target = document.createElement("a");
						target.className = "nsmax-fb-target";
						target.href = "#" + parentId;
						target.textContent = leads[0].textContent.trim().replace(/^@/, "");
						done.querySelector(":scope > .nsmax-fb-colon")?.before(word, target);
					} else if (to && (!parentId || parentId === rootFloor?.id)) {
						if (to.nextElementSibling?.matches(".nsmax-fb-target")) to.nextElementSibling.remove();
						to.remove();
					}
					continue;
				}
				const name = item.querySelector(":scope > .nsk-content-meta-info .author-info > a.author-name, :scope > .nsk-content-meta-info .author-info > a[href*='/space/']");
				if (!name) continue;
				const first = article.firstElementChild;
				let host = first?.matches("p") ? first : article;
				const lead = host.firstElementChild?.matches("a") && /^@/.test(host.firstElementChild.textContent.trim()) && !host.firstElementChild.previousSibling?.textContent.trim() ? host.firstElementChild : null;
				const floorLink = lead?.nextElementSibling?.matches("a") && /^#\d+$/.test(lead.nextElementSibling.textContent.trim()) ? lead.nextElementSibling : null;
				const parentId = floorLink?.getAttribute("href")?.match(/#(\d+)$/)?.[1];
				const who = document.createElement("span");
				who.className = "nsmax-fb-who";
				const self = document.createElement("a");
				self.className = "nsmax-fb-name";
				self.href = name.getAttribute("href") || "#";
				self.textContent = name.textContent.trim();
				who.append(self);
				// 楼主自己的回复：名字后面一个「楼主」小标签（sb.sb .post-user-group--op）。2026-10-23：以前楼中楼里名字那一行整个收起，楼主标签跟着没了
				if (item.querySelector(":scope > .nsk-content-meta-info .author-info > .is-poster")) {
					const op = document.createElement("span");
					op.className = "nsmax-fb-op";
					op.textContent = "楼主";
					who.append(op);
				}
				if (lead && floorLink && parentId && parentId !== rootFloor?.id) {
					const to = document.createElement("span");
					to.className = "nsmax-fb-to";
					to.textContent = "回复";
					const target = document.createElement("a");
					target.className = "nsmax-fb-target";
					target.href = "#" + parentId;
					target.textContent = lead.textContent.trim().replace(/^@/, "");
					who.append(to, target);
				}
				const colon = document.createElement("span");
				colon.className = "nsmax-fb-colon";
				colon.textContent = "：";
				who.append(colon);
				if (lead && floorLink) {
					lead.setAttribute("data-nsmax-fb-lead", "");
					floorLink.setAttribute("data-nsmax-fb-lead", "");
					// 两个链接之间、后面紧跟的空白去掉：冒号后面直接接内容
					for (const node of [lead.nextSibling, floorLink.nextSibling]) if (node?.nodeType === 3 && /^\s/.test(node.data)) node.data = node.data.replace(/^\s+/, "");
					// 「@某某 #楼号」后面换了行（站点把回车写成 <br>，以前内容因此掉到名字下面一行）：这个换行也藏起来
					let next = floorLink.nextSibling;
					while (next?.nodeType === 3 && !next.data.trim()) next = next.nextSibling;
					if (next?.nodeName === "BR") {
						next.setAttribute("data-nsmax-fb-lead", "");
						if (next.nextSibling?.nodeType === 3) next.nextSibling.data = next.nextSibling.data.replace(/^\s+/, "");
					}
					// 「@某某 #楼号」单独一段、内容在下一段：名字接到下一段前面，这一段收起
					if (host !== article && !Array.from(host.childNodes).some((node) => node !== lead && node !== floorLink && node.nodeName !== "BR" && !(node.nodeType === 3 && !node.data.trim())) && host.nextElementSibling?.matches("p")) {
						host.setAttribute("data-nsmax-fb-lead", "");
						host = host.nextElementSibling;
					}
				}
				host.prepend(who);
			}
		}
	}
	// 置顶的回复（楼主置顶的那一层，站点排在评论最前面）：站点在楼号前放一个绿色圆底、带阴影的图钉（.pined-comment-badge），
	// 和主题哪里都不搭。换成和列表「置顶」一样的小标，放在头部「楼主」标签那一排；图钉由主题 CSS 藏起来（2026-10-18）
	function nsmaxMarkPinnedReplies() {
		for (const tag of document.querySelectorAll("#nsk-body-left li.content-item .nsmax-pin-tag")) {
			const row = tag.closest("li.content-item");
			if (!Array.from(row.querySelectorAll(".pined-comment-badge")).some(badge => badge.closest("li.content-item") === row)) tag.remove();
		}
		for (const badge of document.querySelectorAll("#nsk-body-left li.content-item .pined-comment-badge")) {
			const info = badge.closest("li.content-item")?.querySelector(":scope > .nsk-content-meta-info .author-info");
			if (!info || info.querySelector(":scope > .nsmax-pin-tag")) continue;
			const tag = document.createElement("span");
			tag.className = "nsmax-pin-tag";
			tag.textContent = "置顶";
			info.append(tag);
		}
	}
	// 右栏里站点留下的空 div（发帖按钮挪进资料卡后剩下的那个，还有最后的空占位）：右栏按 20px 间距排，空 div 也占一份，
	// 资料卡和今日热门之间就成了 40px（别的卡片之间 20px）。收起来，卡片之间一样宽（2026-10-18）
	function nsmaxTidySidebar() {
		const sidebar = document.getElementById("nsk-right-panel-container");
		if (!sidebar) return;
		for (const child of sidebar.children) {
			if (child.tagName !== "DIV" || child.id || child.className) continue;
			nsmaxFlag(child, "data-nsmax-empty", !child.children.length && !child.textContent.trim());
		}
	}
	// 回复某一层时回复框挪到那一层下面（sb.sb floorComposer，图六）：点楼层或楼中楼的「回复」「引用」、楼中楼的「我也说一句」时，
	// 先把整个编辑器（站点的 #editor）挪到那一层（楼中楼就是它所在的外层）的末尾，站点自己的 reply() 接着填「@某某 #楼号」并滚到编辑器；
	// 提交按钮写「回复层主」，旁边「取消回复」把编辑器放回页面底部（只有「@某某 #楼号」没写别的时一起清掉）。
	// 编辑自己的楼层、主帖的回复 / 直达底部之前也先放回去。手机上也这样挪（2026-12-27）：以前留给早就去掉的悬浮回复框，手机上点「回复」
	// 是一路滑到页面底部去找回复框，路上自动接上来的下一页又把它顶出屏幕，人停在半路
	var NSMAX_MENTION_ONLY = /^\s*(?:@\S+(?:\s+(?:#\d+|\[#\d+\]\([^)\s]*\)))?\s*)+$/;
	// 每个都带楼号的：点「回复」自动填的都是这样
	var NSMAX_FLOOR_ONLY = /^\s*(?:@\S+\s+(?:#\d+|\[#\d+\]\([^)\s]*\))\s*)+$/;
	var NSMAX_FLOOR_MENTION = /(?:^|\s)@\S+\s+(?:#\d+(?!\d)|\[#\d+\]\()/;
	var nsmaxComposer = null;
	// 提交按钮上的字（2026-10-18 第七批）：没 @ 人是「回复楼主」；回复框挂在某一层下面时，@ 的是层主写「回复层主」，
	// @ 的是楼中楼里别的人写「回复 某某」（以前一律写「回复层主」，回复楼中楼里的人也这么写）
	function nsmaxReplyLabel(editor, value) {
		const match = value.match(/(?:^|\s)@(\S+)\s+(?:#\d+(?!\d)|\[#\d+\]\()/);
		if (!match) return "回复楼主";
		const floor = editor.closest("li.content-item");
		const host = floor?.querySelector(".author-name")?.textContent.trim();
		const name = match[1];
		// 回复框在页面底部（刷新后站点放回的草稿、自己在底部写的 @某某 #楼号）：没有「层主」可言，直接写回复的是谁
		if (!floor || !host) return `回复 ${name.length > 10 ? name.slice(0, 10) + "…" : name}`;
		if (host === name) return "回复层主";
		return `回复 ${name.length > 10 ? name.slice(0, 10) + "…" : name}`;
	}
	// 编辑器开头站点填的「@某某 #楼号」/「@某某 [#楼号](链接)」：拆出名字、楼号和后面真正写的字（状态字、高亮回复的那一条用）
	function nsmaxReplyMention(value) {
		const match = /^\s*@(\S+)\s+(?:#(\d+)(?!\d)|\[#(\d+)\]\([^)\s]*\))\s*/.exec(value || "");
		if (!match) return null;
		return { name: match[1], floor: match[2] || match[3], rest: value.slice(match[0].length).trim() };
	}
	// 回复框挂在某一层下面、回复的是楼中楼里的某一条时，给那一条标上 data-nsmax-reply-target（主题给一层浅品牌色底），
	// 一眼看出在回谁；取消、换一层、改掉开头的 @ 就去掉
	function nsmaxSyncReplyTarget() {
		const host = nsmaxComposer?.host;
		const inline = !!host?.isConnected && host.hasAttribute("data-nsmax-inline");
		const mention = inline ? nsmaxReplyMention(nsmaxEditorValue(nsmaxComposer.md)) : null;
		const floor = mention ? host.closest("ul.comments > li.content-item") : null;
		const target = floor && floor.id !== mention.floor ? floor.querySelector(`:scope > .nsmax-floor-box > .nsmax-nested-replies > li.content-item[id="${mention.floor}"]`) : null;
		for (const old of document.querySelectorAll("li.content-item[data-nsmax-reply-target]")) if (old !== target) old.removeAttribute("data-nsmax-reply-target");
		if (target && !target.hasAttribute("data-nsmax-reply-target")) target.setAttribute("data-nsmax-reply-target", "");
	}
	function nsmaxEditorValue(root) {
		const cm = root?.querySelector(".CodeMirror")?.CodeMirror;
		if (cm) return cm.getValue();
		return root?.querySelector("textarea:not(.CodeMirror textarea)")?.value || "";
	}
	function nsmaxSetEditorValue(root, value) {
		const cm = root?.querySelector(".CodeMirror")?.CodeMirror;
		if (cm) {
			cm.setValue(value);
			cm.refresh();
			return;
		}
		const input = root?.querySelector("textarea:not(.CodeMirror textarea)");
		if (!input) return;
		Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(input, value);
		input.dispatchEvent(new Event("input", { bubbles: true }));
	}
	// 编辑到一半的记录（2026-12-29）。站点一个帖子只存一份草稿，编辑时存的就是改到一半的字：点页码、刷新、关掉再开，这些字都回到「发表回复」的框里，
	// 发出去变成一条新回复，编辑之前写到一半的回复也没了。所以按帖子另记一份：
	//   reply 编辑之前写到一半的回复；floor 正在改哪一层；edits 每一层没保存的修改（base 原文、text 改到的字、more 主帖的标题和阅读限制）；
	//   near 站点的草稿里现在会是什么：它落盘要一会儿，还会漏掉几次（见 put），所以最后 30 次改动的样子都算，只记指纹；
	//   state：editing 正在改，saving 点了保存，dropped 不改了，left 回复已经放回去、只剩没保存的修改
	// 最多记 10 篇，留 7 天
	var NSMAX_EDITS_KEY = "nsmax:edits";
	function nsmaxReadEdits() {
		try {
			return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(NSMAX_EDITS_KEY) || "{}")).filter(([, record]) => Date.now() - record.at < 6048e5));
		} catch {
			return {};
		}
	}
	function nsmaxWriteEdits(topic, record) {
		const { [topic]: old, ...others } = nsmaxReadEdits(), at = Date.now();
		const all = Object.entries(record ? { ...others, [topic]: { ...record, at } } : others).sort((a, b) => a[1].at - b[1].at).slice(-10);
		nsmaxLocalWrite(NSMAX_EDITS_KEY, all.length ? Object.fromEntries(all) : void 0);
		return at;
	}
	// 一段字的指纹：字数加散列
	function nsmaxTextKey(text) {
		let hash = 0;
		for (let i = 0; i < text.length; i++) hash = hash * 31 + text.charCodeAt(i) | 0;
		return text.length + ":" + hash;
	}
	function nsmaxSetupComposer(ctx) {
		if (nsmaxComposer?.host.isConnected || !/^\/post-\d+/.test(location.pathname)) return nsmaxComposer;
		const md = document.querySelector("#nsk-body-left .md-editor");
		if (!md) return null;
		// 站点把编辑器整块换掉了（重新挂载）：上一个回复框的监听、「家」的位置标记一起撤掉。以前旧的点击监听还在，
		// 点楼层「回复」时把已经被换下来的旧编辑器也塞回那一层，页面上出现两个回复框（2026-11-22）
		nsmaxComposer?.dispose();
		const lifetime = new AbortController();
		ctx = { ...ctx, signal: nsmaxSignalAny([ctx.signal, lifetime.signal]) };
		const host = md.closest("#editor") || md;
		const home = document.createComment("nsmax-editor-home");
		host.before(home);
		// 站点的 reply() / quote() 填好「@某某 #楼号」后调用不带参数的 rootEl.scrollIntoView()：默认把编辑器顶端对齐到窗口顶端，
		// 编辑器明明就在眼前，整页也会突然往下滑一截（2026-10-18 图四）。不带参数的这一下改成：整个看得见就不滚，
		// 看不全再平滑滚到刚好看全。带参数的调用（脚本自己的「直达底部」等）照常
		// 回复框还在页面底部时（编辑自己的楼层）不只滚一次：正在接的下一页会把它再往下顶（见 reveal）。
		// 刚挪进楼层、正往那里滚的时候不用再滚：同一段平滑滚动从头再来，看着顿一下
		md.scrollIntoView = function (...args) {
			if (args.length) return Element.prototype.scrollIntoView.apply(this, args);
			if (!host.hasAttribute("data-nsmax-inline")) reveal();
			else if (!stopReveal) show();
		};
		// 离得超过一屏时（编辑自己的楼层、点主帖的「回复」，编辑框在页面最底下）和点 #楼号 一样一步到位，返回 true，后面一会儿跟着它：
		// 一路滑过去要一秒多，路上的楼层排好以后变高、正在接的下一页也往上加，滑到的是出发时算的旧位置，人停在半路（2026-12-28）。
		// center：放到正中，页面底下不够长时到底为止；不然看得全就不动
		const show = (follow, center) => {
			const rect = md.getBoundingClientRect();
			const viewport = nsmaxTouchLayout() ? window.visualViewport : null;
			const offset = viewport?.offsetTop || 0, bottom = offset + (viewport?.height || innerHeight);
			const top = offset + (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0);
			const gap = center && rect.height <= bottom - top ? Math.min((rect.top + rect.bottom - top - bottom) / 2, document.documentElement.scrollHeight - innerHeight - scrollY)
				: rect.top < top || rect.height > bottom - top ? rect.top - top : Math.max(0, rect.bottom - bottom);
			const inline = host.hasAttribute("data-nsmax-inline"), far = follow || !inline && Math.abs(gap) > innerHeight;
			// 已经整个看得见也要停住：正在取的下一页接上来会把它顶出屏幕（2026-12-28）
			if (!inline) holdPages();
			if (Math.abs(gap) < 1) return follow;
			window.scrollBy({ top: gap, behavior: far || nsmaxReducedMotion() ? "instant" : "smooth" });
			return far;
		};
		// 隔离世界（油猴 @sandbox DOM、Userscripts）里上面这一句只管得到脚本自己的调用：站点的 reply() 在页面里调，看到的还是原来的方法，
		// 回复框明明在眼前也整页往下滑一截。经页面桥在页面那边也换上（2026-11-22）
		if (nsmaxUserscriptsBridge) nsmaxUserscriptsBridge.calmScroll(md, () => md.scrollIntoView());
		// 站点要把页面底部的回复框亮出来（编辑自己的楼层）：一路滚下去，离「加载下一页」够近时下一页就自动接上来，把回复框又顶出屏幕，
		// 人停在半路（2026-12-27）。滚过去之前先停住自动翻页；到了以后人把回复框滑出屏幕、或者 1.5 秒还没到，就接着翻
		let held = null, inView = false;
		const releasePages = () => {
			if (!held) return;
			held.disconnect();
			held = null;
			document.documentElement.removeAttribute("data-nsmax-hold-pages");
			document.dispatchEvent(new Event("nspp:reply-state"));
		};
		const holdPages = () => {
			if (held) return;
			let seen = inView = false;
			const own = held = new IntersectionObserver((entries) => {
				inView = entries[entries.length - 1].isIntersecting;
				if (inView) seen = true;
				// 还在往那里滚的时候不算：是正在接的那几层把它顶出去的，马上会再滚过去
				else if (seen && !stopReveal) releasePages();
			});
			held.observe(md);
			// 只停自动翻页。以前借用了悬浮回复框（早就去掉了）的标记，它还带着「锁住整页」的样式，手机上点完「编辑」整页滑不动（2026-12-28）
			document.documentElement.setAttribute("data-nsmax-hold-pages", "");
			document.dispatchEvent(new Event("nspp:reply-state"));
			setTimeout(() => { if (held === own && !seen) releasePages(); }, 1500);
		};
		// 回复框挪进楼层以后滚到看得全。这一会儿楼层里的图片、刚接上来的楼层还在排版，滚动的终点会过时：停下来还看不全就再滚一次，
		// 最多盯 1.5 秒；人一滑、一点就不管了。0.12 秒里（至少 4 帧）总共挪了不到 1px 才算停下来：以前数「连着 5 帧几乎没动」，刷新率高的
		// 屏幕上平滑滚动刚起步的 5 帧还不到 1px，被当成停住、从头再滚（2026-12-28）
		let stopReveal = null;
		const reveal = (center, jump) => {
			stopReveal?.();
			const inputs = ["touchstart", "wheel", "pointerdown", "keydown"], until = performance.now() + 1500;
			let frame = 0, follow = show(jump, center), rest = scrollY, since = performance.now(), still = 0;
			stopReveal = () => {
				cancelAnimationFrame(frame);
				for (const type of inputs) window.removeEventListener(type, stopReveal, true);
				stopReveal = null;
				if (!inView) releasePages();
			};
			for (const type of inputs) window.addEventListener(type, stopReveal, { capture: true, passive: true });
			const tick = () => {
				const now = performance.now();
				if (!host.isConnected || now > until) return stopReveal?.();
				if (follow) show(true, center);
				else if (Math.abs(scrollY - rest) >= 1) {
					rest = scrollY;
					since = now;
					still = 0;
				} else if (++still > 3 && now - since > 120) {
					since = now;
					still = 0;
					follow = show(false, center);
				}
				frame = requestAnimationFrame(tick);
			};
			frame = requestAnimationFrame(tick);
		};
		let cancel = null;
		const ensureCancel = () => {
			if (cancel?.isConnected) return cancel;
			const submit = md.querySelector(":is(.topic-select, .submit-row) > :is(button.submit, button[type='submit'])");
			if (!submit) return null;
			cancel = document.createElement("button");
			cancel.type = "button";
			cancel.className = "nsmax-reply-cancel";
			cancel.textContent = "取消回复";
			cancel.hidden = true;
			cancel.addEventListener("click", () => leave(), { signal: ctx.signal });
			submit.after(cancel);
			return cancel;
		};
		// 点「回复」自动填、后面还没写字的「@某某 #楼号」去掉。before：点「回复」之前已经写了的字
		// （2026-12-29：以前框里先写了字的，取消回复、换一层回复以后，前面那个「@某某」还留着，发出去会提醒他）。
		// quoting：要引用，不带楼号的「@admin 」（刚点过「举报」）、自己打的「@某某」留着，引用的内容接在后面
		let before = "";
		const clearMentions = (quoting = false) => {
			const now = nsmaxEditorValue(md);
			const text = before && now.startsWith(before) && NSMAX_FLOOR_ONLY.test(now.slice(before.length)) ? before : now;
			const left = (quoting ? NSMAX_FLOOR_ONLY : NSMAX_MENTION_ONLY).test(text) ? "" : text;
			if (left !== now) put(left);
		};
		const refresh = () => {
			md.querySelector(".CodeMirror")?.CodeMirror?.refresh();
			nsmaxSyncEditorMode();
		};
		const restore = (clear, quoting) => {
			releasePages();
			if (clear) clearMentions(quoting);
			for (const floor of document.querySelectorAll("li.content-item[data-nsmax-replying]")) floor.removeAttribute("data-nsmax-replying");
			if (!host.hasAttribute("data-nsmax-inline")) return;
			if (home.isConnected) home.after(host);
			host.removeAttribute("data-nsmax-inline");
			const button = ensureCancel();
			if (button) button.hidden = true;
			refresh();
		};
		// 光标放到最后、不让浏览器自己跳：先（必要时）平滑滚到回复框刚好看全，再不带滚动地聚焦。
		// 以前挪过去之后焦点留在 body 上（2026-11-20 在真站实测），得再点一下输入框才能打字
		const focusEnd = () => {
			if (!host.isConnected || md.closest("[hidden]")) return;
			reveal();
			// 手机上不替人聚焦：iOS 只有手指点到输入框才弹键盘，先聚焦了反而看着能打字、键盘却没出来
			if (nsmaxTouchLayout()) return;
			const cm = md.querySelector(".CodeMirror")?.CodeMirror;
			if (cm) {
				try {
					cm.setCursor(cm.lineCount(), 0, { scroll: false });
					cm.getInputField().focus({ preventScroll: true });
				} catch {}
				return;
			}
			const input = md.querySelector("textarea:not(.CodeMirror textarea)");
			if (!input) return;
			input.focus({ preventScroll: true });
			try { input.setSelectionRange(input.value.length, input.value.length); } catch {}
		};
		// 正在编辑自己写过的楼层（或主帖）时去回复别人（2026-12-28）：站点的「回复」「引用」只往输入框里添字，发出去仍然是「保存编辑」，
		// 自己原来写的那一条就被盖掉了。去回复之前先换回「发布评论」，输入框里换回编辑之前写到一半的回复；改过还没保存的，先问一句
		let drafted = "", opened = null, switched = false, edited = null;
		const editing = () => {
			// 刚换回来：站点下一个微任务才改按钮上的字
			if (switched) return false;
			nsmaxSyncEditorMode();
			return (md.getAttribute("data-nsmax-editor-mode") || "").startsWith("edit");
		};
		// 编辑主帖时还有标题和阅读限制
		const extras = () => Array.from(md.querySelectorAll("#mde-title, #rank"));
		const written = () => [nsmaxEditorValue(md), ...extras().map((el) => el.value)].join("\n");
		// 改到一半的内容随时记下来（见 NSMAX_EDITS_KEY）。recording：这一页最后一次读写记录的时间，别的标签页后来又改过的不去动它
		const topic = location.pathname.match(/\d+/)[0];
		let recent = [], noted = null, recording = 0, settling = 0, recovering = null, placed = "", fresh = 0, storing = 0;
		const keepEdit = (state) => {
			if (!edited) return;
			const edits = { ...nsmaxReadEdits()[topic]?.edits };
			if (state === "dropped" || written() === opened) delete edits[edited.id];
			else edits[edited.id] = { base: opened, text: nsmaxEditorValue(md), more: extras().map((el) => el.value) };
			recording = nsmaxWriteEdits(topic, { state, floor: edited.id, reply: drafted, near: recent, edits });
		};
		// 站点的草稿已经是框里的字了：只留没保存的修改
		const settle = (saved) => {
			clearTimeout(settling);
			settling = 0;
			recovering = null;
			const record = nsmaxReadEdits()[topic];
			if (record?.at !== recording) return;
			if (saved === true) delete record.edits[record.floor];
			nsmaxWriteEdits(topic, Object.keys(record.edits).length ? { state: "left", edits: record.edits } : null);
		};
		// 换掉框里的字，正在写的话光标还在最后。站点存草稿时，一次改动马上存，之后 10 毫秒里的丢掉、不补存。
		// 它用定时器数这 10 毫秒，页面忙的时候会晚到；这里也用定时器，排在它后面（fresh：还在这一段里）
		const put = (text) => {
			placed = text;
			clearTimeout(fresh);
			fresh = setTimeout(() => { fresh = 0; }, 15);
			nsmaxSetEditorValue(md, text);
			if (md.contains(document.activeElement)) md.querySelector(".CodeMirror")?.CodeMirror?.setCursor(1e6, 0, { scroll: false });
		};
		const wanted = () => {
			const now = nsmaxEditorValue(md);
			return recovering ? recovering(now) : now;
		};
		// 框里的字变了（人写的、站点放进来的都算）
		const typed = () => {
			const now = nsmaxEditorValue(md);
			// 脚本刚换过字，站点接着又添了（「@某某」、放回来的草稿），或者放回来的是改到一半的字：隔 20 毫秒照该有的样子再放一遍，草稿里才是它
			if (wanted() !== now || fresh && now !== placed) {
				clearTimeout(storing);
				storing = setTimeout(() => put(wanted()), 20);
			}
			if (recovering) return;
			if (opened === null) {
				// 刚从「编辑」换回来，记录还在：里面写到一半的回复跟着改
				const record = settling && nsmaxReadEdits()[topic];
				if (record?.at === recording) recording = nsmaxWriteEdits(topic, { ...record, reply: now });
				return;
			}
			if (noted === written()) return;
			noted = written();
			const key = nsmaxTextKey(now);
			if (now) recent = [...recent.filter((one) => one !== key), key].slice(-30);
			keepEdit("editing");
		};
		md.addEventListener("input", (event) => {
			if (event.target instanceof Element && event.target.matches("#mde-title, #rank")) typed();
		}, { signal: ctx.signal });
		// 保存还在路上（站点只有这时候才把按钮灰掉）：换了状态，它按新回复去处理保存的回话，跳到不存在的 /NaN，写到一半的回复也没了
		const busy = () => {
			if (!md.querySelector("button.submit")?.disabled) return false;
			nsmaxToast(editing() ? "正在保存，等保存好了再点" : "正在发送，等发出去了再点");
			return true;
		};
		// 有没保存的修改时返回 false，问过、答应放弃了再做 then
		const mayDrop = (then) => {
			if (!editing() || opened !== null && written() === opened) return true;
			const drop = () => {
				opened = written();
				then();
			};
			const options = { title: "修改还没保存，要放弃吗？", subtitle: "正在编辑的内容会换掉，原来写的那一条不变。", okText: "放弃修改", cancelText: "继续编辑", onOk: drop, dismissOverlay: true, closeOnEscape: true };
			const confirm = unsafeWindow$1.mscConfirm;
			if (typeof confirm === "function") confirm(options);
			else if (window.confirm(options.title + options.subtitle)) drop();
			return false;
		};
		// 点了「编辑」：记下编辑之前写到一半的回复（只有自动填的「@某某 #楼号」不算）。站点把原来写的填进来以后再记一份，看后来改没改过；
		// 这一层上次改到一半没保存、原文没变，就接着上次的
		const startEdit = (floor) => {
			if (editing()) keepEdit("dropped");
			else {
				clearMentions();
				drafted = wanted();
				settle();
			}
			edited = floor;
			opened = noted = null;
			setTimeout(() => {
				const last = nsmaxReadEdits()[topic]?.edits[floor.id];
				opened = written();
				typed();
				if (last?.base === opened) {
					extras().forEach((el, i) => {
						el.value = last.more[i];
						el.dispatchEvent(new Event(el.localName === "select" ? "change" : "input", { bubbles: true }));
					});
					put(last.text);
					nsmaxToast("接着上次没保存的修改；不要的话点「取消编辑」");
				}
				nsmaxSyncEditorMode();
			}, 0);
		};
		// 点了「发送」「保存」：记下来，刷新回来停在新的那一层、刚改的那一层上（见 first-paint.js 的 nsmaxJustPosted）。发出去的回复不用再放回来
		md.addEventListener("click", (event) => {
			if (!(event.target instanceof Element) || !event.target.closest("button.submit, button[type='submit']")) return;
			const edit = editing();
			try {
				sessionStorage.setItem("nsmax:posted", JSON.stringify({ path: location.pathname, hash: location.hash, floor: edit ? edited?.id : null, at: Date.now() }));
			} catch {}
			if (edit) keepEdit("saving");
			else settle();
		}, { capture: true, signal: ctx.signal });
		// 上次编辑到一半就离开了，或者刚保存完：框空着就把写到一半的回复放回去；站点随后（3 秒内）放回来的草稿要是改到一半的字，也换成它
		const recover = (record) => {
			const stale = new Set(record.near), arriving = nsmaxReplyArrival;
			let mine = record.reply, saved = record.state === "saving";
			recording = record.at;
			const tell = () => {
				const half = !saved && record.edits[record.floor];
				if (half) nsmaxToast((record.floor === "0" ? "主帖" : `第 ${record.floor} 楼`) + "改到一半没保存，到那里点「编辑」接着改");
				else if (mine.trim() && !arriving) nsmaxToast("已恢复未发出的草稿");
			};
			const note = (change) => { recording = nsmaxWriteEdits(topic, record = { ...record, ...change }); };
			// 框里现在是 now，该是什么
			recovering = (now) => {
				if (now === mine) return mine;
				// 人接着写的、清掉的：照样记着，这一会儿又刷新的话放回来的是最后的样子
				if (!stale.has(nsmaxTextKey(now))) note({ reply: mine = now });
				// 草稿还在，就是没保存成
				else if (saved) {
					saved = false;
					note({ state: "editing" });
					tell();
				}
				return mine;
			};
			if (mine && !nsmaxEditorValue(md).trim()) put(mine);
			else typed();
			setTimeout(tell, 0);
			settling = setTimeout(() => settle(saved), 3000);
		};
		// 能接着写回复了返回 true；要先问一句的返回 false，答应了再做 then
		const asReply = (then) => {
			if (!editing()) return true;
			if (busy()) return false;
			// 换不了状态（站点改版）就直说，不先问放不放弃（2026-12-28）：以前答应放弃了才说换不了，后面再改的字也不问了
			if (!nsmaxSetEditorState()) {
				nsmaxToast("正在编辑，换不回「回复」：先保存修改，或者刷新页面", { error: true });
				return false;
			}
			if (!mayDrop(then)) return false;
			nsmaxSetEditorState("new-comment");
			// 站点的草稿要过一会儿才换过来。这时候就离开的话，下一页按记录再换；1 秒以后用不着了
			keepEdit("dropped");
			settling = setTimeout(settle, 1000);
			opened = null;
			put(drafted);
			drafted = "";
			switched = true;
			setTimeout(() => {
				switched = false;
				nsmaxSyncEditorMode();
			}, 0);
			return true;
		};
		let focusTimer = 0;
		const moveTo = (floor, quoting) => {
			if (!floor) return;
			releasePages();
			clearMentions(quoting);
			before = nsmaxEditorValue(md);
			if (floor.lastElementChild !== host) floor.append(host);
			host.setAttribute("data-nsmax-inline", "");
			for (const other of document.querySelectorAll("li.content-item[data-nsmax-replying]")) if (other !== floor) other.removeAttribute("data-nsmax-replying");
			floor.setAttribute("data-nsmax-replying", "");
			const button = ensureCancel();
			if (button) button.hidden = false;
			refresh();
			// 站点的 reply() / quote() 在同一次点击里稍后才把「@某某 #楼号」填进去：等它填完（下两帧）再滚动、聚焦
			cancelAnimationFrame(focusTimer);
			focusTimer = requestAnimationFrame(() => { focusTimer = requestAnimationFrame(() => { refresh(); focusEnd(); }); });
		};
		// 取消回复 / Esc：放回页面底部。楼层留在原地（回复框在它下面，收起不影响上面）；楼层不在窗口里时才滚回去，离得超过一屏时一步到位
		const leave = (floor = host.closest("li.content-item")) => {
			const focused = md.contains(document.activeElement);
			restore(true);
			if (focused) document.activeElement?.blur?.();
			if (!floor) return;
			const rect = floor.getBoundingClientRect();
			const top = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
			const away = Math.max(top + 40 - rect.bottom, rect.top - innerHeight + 40);
			if (away > 0) floor.scrollIntoView({ block: "nearest", behavior: away > innerHeight || nsmaxReducedMotion() ? "instant" : "smooth" });
		};
		// 取消编辑（2026-12-28）：换回「发布评论」和编辑之前写到一半的回复，回到刚才编辑的那一层。以前点了「编辑」就退不出来：
		// 「清空草稿」清掉以后还是编辑状态，接着写的新回复发出去，照样盖掉原来那一条
		const cancelEdit = () => { if (asReply(cancelEdit)) leave(edited); };
		document.addEventListener("click", (event) => {
			const target = event.target instanceof Element ? event.target : null;
			if (!target) return;
			const action = target.closest(".comment-menu .menu-item[title='回复'], .comment-menu .menu-item[title='引用']");
			const stop = () => {
				event.preventDefault();
				event.stopImmediatePropagation();
			};
			if (action) {
				// 接不上菜单的楼层是链接（见 attachActions），去那一页回复，改到一半的字也不能跟过去；开新标签页的不管
				const link = action.matches("a[href]");
				if (link && (event.ctrlKey || event.metaKey || event.shiftKey)) return;
				if (!asReply(() => action.click())) return stop();
				const floor = action.closest("#nsk-body-left ul.comments > li.content-item");
				if (floor) moveTo(floor, action.title === "引用");
				return;
			}
			// 主帖那个「编辑」胶囊点了就是点站点自己的「编辑」，只认后面这一下，不然问两遍
			const edit = target.closest(".menu-item[data-nsmax-action='edit']");
			if (!edit) return;
			if (busy() || !mayDrop(() => edit.click())) return stop();
			startEdit(edit.closest(".content-item"));
			restore(false);
		}, { capture: true, signal: ctx.signal });
		// 回复框挂在某一层下面时按 Esc：和「取消回复」一样放回页面底部（只有「@某某 #楼号」时一起清掉，写了别的内容照样留着）
		// 表情面板开着时 Esc 先收起表情面板，再按一次才取消回复
		md.addEventListener("keydown", (event) => {
			if (event.key !== "Escape" || event.isComposing || !host.hasAttribute("data-nsmax-inline") || document.querySelector("dialog[open]")) return;
			if (md.classList.contains("nsmax-editor-emoji")) {
				md.classList.remove("nsmax-editor-emoji");
				md.querySelector(".nsmax-editor-controls > button[title='表情']")?.setAttribute("aria-pressed", "false");
				return;
			}
			leave();
		}, { signal: ctx.signal });
		const composer = nsmaxComposer = { host, md, moveTo, restore, reveal, editing, asReply, cancelEdit, typed, recovering: () => !!recovering, dispose: () => lifetime.abort() };
		const record = nsmaxReadEdits()[topic];
		if (record && record.state !== "left" && !editing()) recover(record);
		ctx.signal.addEventListener("abort", () => {
			clearTimeout(settling);
			clearTimeout(storing);
			recovering = null;
			if (host.isConnected) restore(false);
			home.remove();
			stopReveal?.();
			releasePages();
			if (nsmaxComposer === composer) nsmaxComposer = null;
		}, { once: true });
		return nsmaxComposer;
	}
	// 站点编辑器的状态：new-comment / edit-comment / edit-discussion。改状态的 window.editor 只有页面自己的世界里有，隔离世界里经页面桥去改
	// （那边的 window.editor 是 id="editor" 的那个元素）。不给 mode 只看能不能改
	function nsmaxSetEditorState(mode) {
		if (nsmaxUserscriptsBridge) return nsmaxUserscriptsBridge.editorState(mode);
		const editor = unsafeWindow$1.editor;
		if (typeof editor?.setMode !== "function") return false;
		if (mode) editor.setMode(mode);
		return true;
	}
	// 主帖的「回复」「引用」「举报」：正在编辑的先换回「回复」（见 asReply）
	function nsmaxAsReply(run) {
		const go = () => { if (!nsmaxComposer || nsmaxComposer.asReply(go)) run(); };
		return go;
	}
	// 地址里的 #楼号 不在这一页（2026-12-28）：编辑自动接上来的楼层，站点提交后把地址改成「#楼号」再刷新，刷新的是没有这一层的第 1 页，
	// 人就回不到那一层了，去它那一页。站点自己拼的「#楼号」链接总按每页 10 楼写页码，改过每页楼数的人点了也会到没有这一层的页。
	// 热评排在第 1 页最前面，页面上已经有的不动；返回来的也不动
	function nsmaxFollowFloorHash() {
		const id = /^#(\d+)$/.exec(location.hash)?.[1], post = /^\/post-(\d+)-(\d+)$/.exec(location.pathname);
		if (!id || !post || document.getElementById(id) || !document.querySelector("#nsk-body-left ul.comments")) return;
		if (performance.getEntriesByType("navigation")[0]?.type === "back_forward") return;
		const page = Math.max(1, Math.ceil(Number(id) / nsmaxCommentsPerPage()));
		if (page !== Number(post[2]) && page <= nsmaxPostPages().pages) location.replace(`/post-${post[1]}-${page}${location.search}#${id}`);
	}
	if (/^#\d+$/.test(location.hash)) {
		const follow = () => nsmaxTry("nsmaxFollowFloorHash", nsmaxFollowFloorHash);
		if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", follow, { once: true });
		else follow();
	}
	// 「直达底部」和主帖的「回复」「引用」：回复框在最后一页最下面（sb.sb 的 #reply）。评论自动翻页时，在前面的页上直接滚到底，
	// 下一页接上来又把回复框往下顶，怎么也到不了底。还没到最后一页时直接打开最后一页、定位到回复框（编辑器里已写的内容带过去）；
	// 已经在最后一页（或自动翻页已经接到最后一页）就直接滚过去
	var NSMAX_REPLY_HASH = "#nsmax-reply";
	function nsmaxLastPage() {
		const total = Number(unsafeWindow$1.__config__?.postData?.postPageCount);
		const pager = Math.max(0, ...Array.from(document.querySelectorAll("#nsk-body-left .nsk-pager :is(a, span)"), (el) => /^\d+$/.test(el.textContent.trim()) ? Number(el.textContent.trim()) : 0));
		return Math.max(1, Number.isFinite(total) ? total : 0, pager);
	}
	function nsmaxLoadedPage() {
		// 站点给每个页码链接都写了 aria-current="page"（2026-12-29），当前页那一格不是链接。以前取到的总是第一个页码「1」：
		// 打开的就是最后一页时以为后面还有，去打开同一个地址，点了没反应
		const current = Number(document.querySelector("#nsk-body-left .post-bottom-pager :is(.pager-cur, [aria-current='page']:not(a), [data-nsmax-pg-cur])")?.textContent.trim());
		return current || Number(location.pathname.match(/^\/post-\d+-(\d+)/)?.[1]) || 1;
	}
	function nsmaxFocusReplyBox(smooth = true) {
		const useSmooth = smooth && !nsmaxReducedMotion();
		const md = document.querySelector("#nsk-body-left .md-editor");
		if (!md) {
			window.scrollTo({ top: document.documentElement.scrollHeight, behavior: useSmooth ? "smooth" : "instant" });
			return;
		}
		// 不要动画时写 instant：auto 是「照 CSS」，主题给 html 设了 smooth，结果还是慢慢滑
		if (nsmaxComposer?.md === md) nsmaxComposer.reveal(true, !useSmooth);
		else md.scrollIntoView({ behavior: useSmooth ? "smooth" : "instant", block: "center" });
		const cm = md.querySelector(".CodeMirror")?.CodeMirror;
		const input = md.querySelector("textarea:not(.CodeMirror textarea)");
		setTimeout(() => {
			if (cm) {
				cm.focus();
				cm.setCursor(cm.lineCount(), 0);
			} else input?.focus({ preventScroll: true });
		}, useSmooth ? 320 : 0);
	}
	function nsmaxGoReplyEnd() {
		// 正在编辑自己写过的（2026-12-28）：回到编辑框那里。以前照样打开最后一页，改到一半的内容跟过去变成一条新回复
		if (nsmaxComposer?.editing()) return nsmaxFocusReplyBox();
		nsmaxComposer?.restore(false);
		const id = location.pathname.match(/^\/post-(\d+)/)?.[1];
		const last = nsmaxLastPage();
		if (id && last > nsmaxLoadedPage()) {
			const text = nsmaxEditorValue(document.querySelector("#nsk-body-left .md-editor"));
			try {
				if (text.trim()) sessionStorage.setItem("nsmax:carry:" + id, JSON.stringify({ text, at: Date.now() }));
			} catch {}
			location.assign(`/post-${id}-${last}${NSMAX_REPLY_HASH}`);
			return;
		}
		nsmaxFocusReplyBox();
	}
	// 打开时地址带着 #nsmax-reply（上面跳过来的）：编辑器就绪后滚到回复框、把带过来的内容放回去，再把地址里的 #nsmax-reply 去掉
	var nsmaxReplyArrival = location.hash === NSMAX_REPLY_HASH;
	function nsmaxHandleReplyArrival() {
		if (!nsmaxReplyArrival) return;
		const md = document.querySelector("#nsk-body-left .md-editor");
		if (!md?.querySelector(".CodeMirror, textarea")) return;
		nsmaxReplyArrival = false;
		const id = location.pathname.match(/^\/post-(\d+)/)?.[1];
		let carry = null;
		try {
			carry = JSON.parse(sessionStorage.getItem("nsmax:carry:" + id) || "null");
			sessionStorage.removeItem("nsmax:carry:" + id);
		} catch {}
		const apply = () => {
			if (!carry?.text || Date.now() - carry.at > 6e5) return;
			const current = nsmaxEditorValue(md);
			// 站点自己也会恢复这个帖子的草稿（异步，可能比这里晚、内容旧一点）：编辑器是空的、或内容被带过来的这段包含时才放回去
			if (current !== carry.text && (!current.trim() || carry.text.includes(current.trim()))) nsmaxSetEditorValue(md, carry.text);
		};
		apply();
		setTimeout(apply, 800);
		try { history.replaceState(history.state, "", location.pathname + location.search); } catch {}
		const go = () => requestAnimationFrame(() => nsmaxFocusReplyBox(false));
		go();
		if (document.readyState === "complete") return;
		// 整页下完再对一次；人先滑过、点过就不拽回来了（2026-12-28）
		const waiting = new AbortController();
		for (const type of ["touchstart", "wheel", "pointerdown", "keydown"]) window.addEventListener(type, () => waiting.abort(), { capture: true, passive: true, signal: waiting.signal });
		window.addEventListener("load", () => {
			waiting.abort();
			go();
		}, { signal: waiting.signal });
	}
	// 结构标记：代替主题 CSS 里的 :has()。:has() 会让页面任何一处增删节点都去重新匹配祖先元素——帖子里有 NodeSeek
	// 渲染的 xterm 终端（测评帖的 ANSI 输出）时，终端每画一批字符就触发一次整页样式重算，页面直接卡死。
	// 这里在页面解析阶段和之后每次扫描时给元素打上属性（只在需要变化时才写），CSS 只认这些属性。
	function nsmaxIsEmptyEl(el) {
		for (const node of el.childNodes) if (node.nodeType === 1 || node.nodeType === 3) return false;
		return true;
	}
	function nsmaxFlag(el, name, on, value = "") {
		if (!el) return;
		if (on) nsmaxSetAttr(el, name, value);
		else nsmaxDropAttr(el, name);
	}
	// 个人主页列表里没写标题的帖子（存成私有的草稿常见）：标题是空的，一行只剩一个标签，看着像没加载出来。标出来写「（没有标题）」
	function nsmaxTagUntitled(root) {
		for (const link of root.querySelectorAll(".discussion-wrapper .discussion-item > a")) {
			const title = Array.from(link.querySelectorAll(":scope > span")).filter((span) => !span.hasAttribute("data-nsmax-lock") && !span.hasAttribute("data-nsmax-pinned")).pop();
			if (title) nsmaxFlag(title, "data-nsmax-untitled", !title.textContent.trim() && !title.children.length);
		}
	}
	// 正文 / 预览里包着图片的链接：文字链接样式（下划线、悬停浅底）不套到图片上
	function nsmaxTagImageLinks(root) {
		const tag = (a) => {
			const has = !!a.querySelector("img");
			if (has !== a.hasAttribute("data-nsmax-imglink")) a.toggleAttribute("data-nsmax-imglink", has);
		};
		if (root) {
			for (const a of root.querySelectorAll("a")) tag(a);
			return;
		}
		// 先找正文、预览这几种外框，再在框里找链接（以前整页每个链接都往上找一遍祖先，列表页一个正文都没有也要 2.6ms）
		nsmaxQueryEach([".post-content", ".nspp-preview-content", ".nsmax-editor-preview"], (box) => {
			if (box.classList.contains("post-content") && box.localName !== "article") return;
			for (const a of box.getElementsByTagName("a")) tag(a);
		});
		for (const a of document.querySelectorAll("a.post-image-link")) tag(a);
	}
var NSMAX_TELEGRAM_ICON = "M21.5 4.3 2.9 11.5c-.9.3-.9 1.5 0 1.8l4.6 1.5 1.8 5.4c.3.8 1.3 1 1.9.4l2.5-2.4 4.5 3.3c.7.5 1.7.1 1.9-.7l3.1-14.3c.2-.9-.7-1.6-1.7-1.2ZM9.6 14.2l7.6-5.6-5.5 6.3-.2 3.1-1.9-3.8Z";
// 页面上见到的 Telegram 联系方式按用户记在本机（uid → {at, c: [{href, handle}]}，最多 1500 人）：悬停在作者身上时资料卡直接拿来用。
// 2026-10-23：以前只记在当前页面里，资料接口又不返回签名，所以只有在帖子里（签名渲染出来了）才看得到 Telegram，
// 列表页、个人主页的资料卡都没有。现在记在本机（有的记 30 天，没有的也记 3 天、不重复去查），没见过的人由 nsmaxLookupTelegram 去查
var NSMAX_TELEGRAM_KEY = "nsmax:telegram";
var nsmaxTelegramStore;
var nsmaxTelegramSaving = 0;
function nsmaxTelegramMap() {
	if (nsmaxTelegramStore) return nsmaxTelegramStore;
	nsmaxTelegramStore = new Map();
	try {
		for (const [uid, entry] of Object.entries(JSON.parse(localStorage.getItem(NSMAX_TELEGRAM_KEY) || "{}"))) if (entry && Array.isArray(entry.c) && Number.isFinite(entry.at)) nsmaxTelegramStore.set(uid, entry);
	} catch {}
	return nsmaxTelegramStore;
}
var nsmaxTelegramCache = {
	// 记下过、还没过期：返回联系方式（可能是空数组，表示查过、没有）；没记下或过期：undefined
	get(uid) {
		const entry = nsmaxTelegramMap().get(String(uid));
		if (!entry) return undefined;
		return Date.now() - entry.at > (entry.c.length ? 30 : 3) * 864e5 ? undefined : entry.c;
	},
	set(uid, contacts) {
		const key = String(uid || "");
		if (!/^\d+$/.test(key)) return;
		const map = nsmaxTelegramMap();
		const list = (contacts || []).slice(0, 3).map(({ href, handle }) => ({ href, handle }));
		const old = map.get(key);
		if (old && JSON.stringify(old.c) === JSON.stringify(list) && Date.now() - old.at < 864e5) return;
		map.delete(key);
		map.set(key, { at: Date.now(), c: list });
		while (map.size > 1500) map.delete(map.keys().next().value);
		if (!nsmaxTelegramSaving) nsmaxTelegramSaving = setTimeout(() => {
			nsmaxTelegramSaving = 0;
			try { localStorage.setItem(NSMAX_TELEGRAM_KEY, JSON.stringify(Object.fromEntries(nsmaxTelegramMap()))); } catch {}
		}, 600);
	}
};
// 没见过的人：读他最近一篇主帖（只读到主帖的签名为止），签名里有 Telegram 就记下；一篇主帖都没发过的，读他最近一条回复所在的那一页。
// 只在登录后查（没登录时站点不给签名）；同一个人同时只查一次，查到的、没有的都记下
var nsmaxTelegramLookups = new Map();
function nsmaxLookupTelegram(uid) {
	uid = String(uid || "");
	const known = nsmaxTelegramCache.get(uid);
	if (known) return Promise.resolve(known);
	if (!/^\d+$/.test(uid) || !unsafeWindow$1.__config__?.user) return Promise.resolve([]);
	const pending = nsmaxTelegramLookups.get(uid);
	if (pending) return pending;
	// 请求没成功（限流 429、断网、站点出错）就当没查成，不记下「这个人没有 Telegram」（2026-11-27：以前记成没有，三天里都不再查）
	const ok = (response) => {
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		return response;
	};
	const json = (url) => nsmaxFetch(url, { credentials: "same-origin", priority: "low" }).then(ok).then((response) => response.json());
	const ownerOf = (root) => root?.querySelector(".nsk-content-meta-info .author-info a[href*='/space/']")?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1];
	const promise = (async () => {
		let contacts = [];
		const discussions = await json(`/api/content/list-discussions?uid=${uid}&page=1`);
		const postId = discussions?.discussions?.[0]?.post_id;
		if (postId) {
			nsmaxChargePage();
			const response = ok(await nsmaxFetch(`/post-${postId}-1`, { credentials: "same-origin", priority: "low" }));
			const html = response.body ? await readUntil(response, "comment-menu-mount") : "";
			const doc = new DOMParser().parseFromString(html, "text/html");
			nsmaxLearnSpecialFromPreview(`/post-${postId}-1`, doc);
			const op = doc.querySelector(".nsk-post > .content-item");
			if (op && ownerOf(op) === uid) contacts = nsmaxTelegramContacts(op.querySelector(".signature") || "");
		} else {
			const comment = (await json(`/api/content/list-comments?uid=${uid}&page=1`))?.comments?.[0];
			const floor = Number(comment?.floor_id);
			if (comment?.post_id && floor > 0) {
				const perPage = Number(unsafeWindow$1.__config__?.commmentPerPage) || 10;
				nsmaxChargePage();
				const response = ok(await nsmaxFetch(`/post-${comment.post_id}-${Math.floor((floor - 1) / perPage) + 1}`, { credentials: "same-origin", priority: "low" }));
				const item = new DOMParser().parseFromString(await response.text(), "text/html").querySelector(`ul.comments > li.content-item[id="${floor}"]`);
				if (item && ownerOf(item) === uid) contacts = nsmaxTelegramContacts(item.querySelector(".signature") || "");
			}
		}
		nsmaxTelegramCache.set(uid, contacts);
		return contacts;
	})().catch(() => []).finally(() => nsmaxTelegramLookups.delete(uid));
	nsmaxTelegramLookups.set(uid, promise);
	return promise;
}
function nsmaxTelegramContacts(source) {
	const list = [];
	const pushHref = (href) => {
		if (!href || !/^(?:https?:)?\/\/[^/]*(?:t|telegram)\.me\//i.test(href)) return;
		const normalized = href.startsWith("//") ? "https:" + href : href;
		if (list.some((item) => item.href === normalized)) return;
		const handle = (normalized.match(/t(?:elegram)?\.me\/([A-Za-z0-9_]+)/i)?.[1] || "").replace(/^@/, "");
		list.push({ href: normalized, handle });
	};
	const pushHandle = (handle) => {
		const clean = String(handle || "").replace(/^@/, "");
		if (!/^[A-Za-z0-9_]{4,32}$/.test(clean)) return;
		pushHref("https://t.me/" + clean);
	};
	// 纯文字（签名 / 简介可能是「电报：@xxx」「TG: @xxx」「t.me/xxx」这种，不是链接）：只认 telegram / tg / 电报 / 纸飞机 后面的 @名字
	const scanText = (value) => {
		if (!value) return;
		const plain = String(value).replace(/<[^>]+>/g, " ");
		for (const match of plain.matchAll(/(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\/([A-Za-z0-9_]{4,32})/gi)) pushHandle(match[1]);
		for (const match of plain.matchAll(/(?:telegram|电报|纸飞机|\btg\b)\s*[:：\-]?\s*@([A-Za-z0-9_]{4,32})/gi)) pushHandle(match[1]);
	};
	if (typeof source === "string") {
		for (const match of source.matchAll(/(?:https?:)?\/\/[^"'\s<>]*(?:t|telegram)\.me\/[A-Za-z0-9_]+/gi)) pushHref(match[0]);
		scanText(source);
	} else if (source && typeof source.querySelectorAll === "function") {
		for (const link of source.querySelectorAll("a[href]")) pushHref(link.href || link.getAttribute("href"));
		scanText(source.textContent || "");
	}
	return list;
}
var nsmaxSignaturesSeen = new WeakSet();
function nsmaxDecorateSignatures() {
	// 签名只用来「收集」这个人的 Telegram 联系方式（资料卡上显示成和「私信」一样的按钮）；
	// 签名下面不再额外插标签：帖子里签名本来就会写出来，再插一行是重复的（2026-10-22）。
	// 每个签名、这一页的帖子数据都只看一次（2026-10-23：以前每次扫描都把每个签名的文字、链接重新匹配一遍）
	if (document.getElementsByClassName("signature").length) {
		for (const signature of document.querySelectorAll(".signature")) {
			if (nsmaxSignaturesSeen.has(signature)) continue;
			// 页面解析到一半时签名可能还没写完：解析完了才算看过
			if (document.readyState !== "loading") nsmaxSignaturesSeen.add(signature);
			const contacts = nsmaxTelegramContacts(signature);
			if (!contacts.length) continue;
			const ownerLink = signature.closest(".content-item, .post-list-item, .user-head, .user-card")?.querySelector('a[href*="/space/"]');
			const uid = ownerLink?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1];
			if (uid) nsmaxTelegramCache.set(uid, contacts);
		}
	}
	// 帖子数据里这一页每位作者的签名（登录后才有）：有 Telegram 的、没有的都记下，以后在列表页悬停时不用再去查
	const config = unsafeWindow$1.__config__;
	if (config?.user && Array.isArray(config.postData?.comments) && !nsmaxSignaturesSeen.has(config.postData.comments)) {
		nsmaxSignaturesSeen.add(config.postData.comments);
		for (const comment of config.postData.comments) {
			const uid = comment?.poster?.uid;
			if (!uid || typeof comment.signature !== "string") continue;
			const contacts = nsmaxTelegramContacts(comment.signature);
			// 签名（页面上渲染出来的）里认出来过的，不被这里的「没有」盖掉
			if (contacts.length || !nsmaxTelegramCache.get(uid)?.length) nsmaxTelegramCache.set(uid, contacts);
		}
	}
}
	// 列表标题后面的小标：置顶（svg.pined）、等级锁（#lock）
	function nsmaxTagTitleMark(span) {
		nsmaxFlag(span, "data-nsmax-pinned", !!span.querySelector(":scope > svg.pined"));
		nsmaxFlag(span, "data-nsmax-lock", !!span.querySelector(':scope > svg > use[href="#lock"]'));
		// 置顶标签挪到标题前面（sb.sb .topic-badge 和标题在同一段文字里）：长标题从标签下面接着折行，不再把标签单独挤到上面一行
		if (span.hasAttribute("data-nsmax-pinned") && span.parentElement.firstElementChild !== span) span.parentElement.prepend(span);
		// 等级锁也挪到标题前面（2026-11-10 Yiheng：「等级限制的位置不太对，图标设计得不好看」——长标题折行时锁会单独掉到下一行开头，
		// 像浮在元信息上面）。站点写的是一个锁图标加一个数字「1」，看不出是什么；写成「Lv1」，图标换成主题自己的实心小锁（CSS 画）
		if (span.hasAttribute("data-nsmax-lock")) {
			const level = (span.textContent || "").trim();
			nsmaxMarkLockLevel(span, level);
			const title = span.parentElement, pinned = title.querySelector(":scope > span[data-nsmax-pinned]");
			if (pinned ? pinned.nextElementSibling !== span : title.firstElementChild !== span) (pinned ? pinned.after(span) : title.prepend(span));
		}
	}
function nsmaxTagStructure() {
		// 页码外层：列表页底部、帖子评论区上下（底部那个会被移到评论区外面）、个人空间列表下方
		if (document.getElementsByClassName("nsk-pager").length) {
			for (const pager of document.querySelectorAll(".nsk-pager")) {
				const box = pager.parentElement;
				// 账簿的页码和表格在同一个 div 里，不算页码外层（否则会被排成左右两栏）
				if (!box || box.matches("body, #nsk-body, #nsk-body-left, .post-list-controler, .comment-container, .selector, .nsk-post-wrapper, .credit-table > div")) continue;
				nsmaxFlag(box, "data-nsmax-pagerbox", true, pager.matches(".pager-top, .post-top-pager") ? "top" : "bottom");
			}
		}
		// 页码没了、外层还在（整页最后一个页码条被站点拿掉）时也要撤掉标记：放在上面的判断外面，不然整页一个页码都没有时旧标记一直留着
		for (const box of document.querySelectorAll("[data-nsmax-pagerbox]")) if (!box.querySelector(":scope > .nsk-pager")) nsmaxDropAttr(box, "data-nsmax-pagerbox");
		for (const container of document.querySelectorAll(".comment-container")) {
			nsmaxFlag(container, "data-nsmax-empty", !container.querySelector(":scope > ul.comments > li.content-item"));
			nsmaxFlag(container, "data-nsmax-bottom-pager", !!container.querySelector(":scope > div > .post-bottom-pager, :scope > .post-bottom-pager"));
		}
		if (document.getElementsByClassName("post-list-item").length) for (const span of document.querySelectorAll(".post-list-item .post-title > span")) nsmaxTagTitleMark(span);
		// 个人主页「主题 / 回帖 / 收藏」列表的等级锁（a > span 标题 + span 锁和数字）：以前还是站点的空心锁加一个「1」、跟在标题后面，
		// 和首页列表（v1.9.44 起是标题前面的「Lv1」）两个样。这里同样记下等级、挪到标题前面，样子由同一组 CSS 画
		if (document.getElementsByClassName("discussion-wrapper").length) {
			for (const use of document.querySelectorAll('.discussion-wrapper .discussion-item span > svg > use[href="#lock"]')) {
				const span = use.parentElement.parentElement, link = span.parentElement;
				if (!link || link.tagName !== "A" || span.className) continue;
				nsmaxFlag(span, "data-nsmax-lock", true);
				const level = (span.textContent || "").trim();
				nsmaxMarkLockLevel(span, level);
				if (link.firstElementChild !== span) link.prepend(span);
			}
		}
		// 帖子页主标题里的等级锁（.nsk-post > .post-title h1 > span，内含 svg > use[href="#lock"] + 数字或带行内字号的内层 span）：
		// 与首页列表、个人主页保持同一套样式：记下等级、挪到标题前面，由 CSS 画成 18px 浅红「🔒 LvN」胶囊（2026-11-24）
		for (const use of document.querySelectorAll('#nsk-body-left .nsk-post > .post-title h1 > span > svg > use[href="#lock"]')) {
			const span = use.parentElement?.parentElement;
			const h1 = span?.parentElement;
			if (!h1 || h1.tagName !== "H1") continue;
			const level = (span.textContent || "").trim();
			if (!level) continue;
			nsmaxFlag(span, "data-nsmax-lock", true);
			nsmaxMarkLockLevel(span, level);
			if (h1.firstElementChild !== span) h1.prepend(span);
		}
		nsmaxTagImageLinks();
	nsmaxDecorateSignatures();
		// 页面骨架：左栏是否为空、是否帖子页；右栏是否为空
		const body = document.querySelector("#nsk-body");
		if (body) {
			const side = body.querySelector(":scope > #nsk-right-panel-container");
			nsmaxFlag(body, "data-nsmax-noside", !side || nsmaxIsEmptyEl(side));
			const left = body.querySelector(":scope > #nsk-body-left");
			if (left) {
				const content = [...left.children].some((child) => !child.matches("#nsk-body-left-block, script, style") && !nsmaxIsEmptyEl(child));
				nsmaxFlag(left, "data-nsmax-empty", !content && !left.querySelector(":scope > #nsk-body-left-block > *"));
				nsmaxFlag(left, "data-nsmax-postbody", !!left.querySelector(":scope > .nsk-post-wrapper"));
			}
		}
		// 右栏：原站发帖按钮外层、带按钮的面板、原生资料卡、资料卡后紧跟发帖入口
		const side = document.querySelector("#nsk-right-panel-container");
		// 只在有右栏的页面为它留出页脚空位。是否够宽交给媒体查询，滚动和缩放时都无需量尺寸。
		nsmaxFlag(document.querySelector("body > footer"), "data-nsmax-with-side",
			!!side?.matches("#nsk-body:not([data-nsmax-noside]) > *, #nsk-frame[data-nsmax-side-page] > *") &&
			!document.documentElement.matches('[data-nsmax-page="auth"], [data-nsmax-page="fans"]'));
		if (side) {
			for (const box of side.querySelectorAll(":scope > div")) nsmaxFlag(box, "data-nsmax-newpost-box", !!box.querySelector(":scope > a.new-discussion"));
			for (const row of side.querySelectorAll(":scope > .nsk-panel > .small-margin")) {
				const has = !!row.querySelector(".btn");
				nsmaxFlag(row, "data-nsmax-btnrow", has);
				nsmaxFlag(row.parentElement, "data-nsmax-btnpanel", has);
			}
			for (const card of side.querySelectorAll(".user-card")) nsmaxFlag(card, "data-nsmax-native-card", !!card.querySelector(":scope > .user-head") && !!card.querySelector(":scope > .user-stat"));
			for (const card of side.querySelectorAll(":scope > [data-nsmax-usercard]")) nsmaxFlag(card, "data-nsmax-before-cta", !!card.nextElementSibling?.matches("[data-nsmax-cta]"));
		}
		// 顶栏：脚本自己加的按钮、整组链接都被隐藏的分类
		const head = document.querySelector("#nsk-head");
		nsmaxFlag(document.documentElement, "data-nsmax-mhead", !!head?.querySelector(":scope > ul.nav-menu > #toggle-left-panel"));
		// 手机版侧滑菜单（Vue 在页面加载后渲染）的版块列表：和顶栏一样隐藏设置里隐藏的版块和推广
		const drawer = document.getElementById("left-slide-panel");
		if (drawer) {
			try {
				const hidden = sidebarNavSettings()?.hidden || new Set(filterLines(NSMAX_HIDDEN_DEFAULT).map((name) => name.toLocaleLowerCase()));
				for (const link of drawer.querySelectorAll(".category-mobile a[href*='/categories/']")) nsmaxFlag(link, "data-nsmax-own-hide", hidden.has(navLabel(link)) || (link.getAttribute("href") || "").includes("/categories/promotion"));
			} catch (error) { nsmaxRecordError("drawer-hidden", error); }
		}
		if (head) {
			nsmaxFlag(head, "data-nsmax-has-settings", !!head.querySelector(".nsmax-settings-button"));
			nsmaxFlag(head, "data-nsmax-has-mobile-menu", !!head.querySelector(".nsmax-mobile-menu"));
			nsmaxFlag(head, "data-nsmax-own-colors", !!head.querySelector(".nsmax-header-action[data-nsmax-own-header=colors]"));
			for (const li of head.querySelectorAll("ul.nav-menu > li")) {
				const visible = [...li.children].some((child) => child.matches("a:not([data-nsmax-header-hide], [data-nsmax-own-hide], [hidden])"));
				nsmaxFlag(li, "data-nsmax-li-hidden", !visible);
			}
		}
		// 帖子页：主帖面包屑、回复框外层、编辑器工具条所在的那一格
		for (const post of document.querySelectorAll(".nsk-post")) nsmaxFlag(post, "data-nsmax-crumb", !!post.querySelector(":scope > .nsmax-crumb"));
		for (const box of document.querySelectorAll(".nsk-post-wrapper > div")) nsmaxFlag(box, "data-nsmax-editor-box", !!box.querySelector(":scope > .md-editor"));
		for (const row of document.querySelectorAll(".md-editor [data-nsmax-ed-head]")) {
			for (const child of row.children) nsmaxFlag(child, "data-nsmax-ed-toolwrap", !child.matches(".mde-toolbar") && !!child.querySelector(".mde-toolbar"));
		}
		for (const field of document.querySelectorAll(".md-editor .topic-select > div")) nsmaxFlag(field, "data-nsmax-topic-field", !!field.querySelector("select, .category-select") || !field.querySelector("button"));
		if (/^\/new-discussion(?:\/|$)/.test(location.pathname)) nsmaxNewPostHint();
		// 发帖页「版块」还没选的时候站点把 selectedIndex 置成 -1，框里是空白一条（2026-11-10 Yiheng 截图）。标出来，CSS 在框里写灰字「选择版块」
		// （只在支持自定义下拉的浏览器里能画，见 design.css「下拉框」那段）；选了以后站点触发 change，再按新的值改
		// 前面的标签站点写「板块」，下拉框、提醒卡片和别的页面都写「版块」：统一写「版块」
		for (const select of document.querySelectorAll(".md-editor .topic-select select#category")) nsmaxMarkUnsetSelect(select, "选择版块");
		for (const label of document.querySelectorAll('.md-editor .topic-select label[for="category"]')) if (label.textContent.trim() === "板块") nsmaxSetSiteText(label, "版块");
		// 通知 / 私信：消息中心已接管时原生标签栏隐藏；原生「全部已读」按钮外层
		for (const box of document.querySelectorAll(".nsk-notification")) {
			nsmaxFlag(box, "data-nsmax-msgcenter", !!box.querySelector(".nspp-messages"));
			for (const row of box.querySelectorAll(":scope > div > div")) nsmaxFlag(row, "data-nsmax-readall-box", !!row.querySelector(":scope > button"));
		}
		// 个人空间：根容器、回帖列表的摘要行
		for (const box of document.querySelectorAll("#nsk-frame > .nsk-container")) nsmaxFlag(box, "data-nsmax-space-root", !!box.querySelector(":scope > .head-container"));
		for (const a of document.querySelectorAll(".discussion-wrapper > a")) nsmaxFlag(a, "data-nsmax-excerpt", !!a.querySelector(":scope > p"));
		nsmaxTagUntitled(document);
		for (const item of document.querySelectorAll(".discussion-wrapper .discussion-item")) {
			const next = item.nextElementSibling;
			nsmaxFlag(item, "data-nsmax-has-excerpt", !!next && next.matches("a") && !!next.querySelector(":scope > p"));
		}
		// 登录 / 注册：按钮组
		for (const box of document.querySelectorAll(":is(#login-panel, #register-panel) fieldset > div")) nsmaxFlag(box, "data-nsmax-btn-group", !!box.querySelector(":scope > button"));
	}
	// 页脚品牌块（sb.sb 2026-10-12 新版页脚左侧：标志 + 简介 + 社交图标）。NodeSeek 页脚没有这一块，这里补上：
	// 简介用站点自己 <meta name=description> 的意思（NodeSeek 给出中文），社交图标取原站「联系我们」里的链接和页脚里的 RSS
	var NSMAX_FOOTER_ICONS = {
		telegram: "M21.5 3.6 2.8 10.8c-1 .4-1 1.8.1 2.1l4.6 1.4 1.8 5.6c.3.9 1.4 1.1 2 .4l2.6-2.7 4.7 3.5c.8.6 1.9.1 2.1-.9l3-14.9c.2-1.1-.9-2-1.9-1.7Z M8.4 14.2l9.8-7.4",
		mail: "M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 20 18.5H4A1.5 1.5 0 0 1 2.5 17V7A1.5 1.5 0 0 1 4 5.5Z M3 7l9 6.5L21 7",
		rss: "M5 11a8 8 0 0 1 8 8 M5 4.5A14.5 14.5 0 0 1 19.5 19 M6 19h.01"
	};
	function nsmaxMarkUnsetSelect(select, label) {
		if (select.getAttribute("data-nsmax-placeholder") !== label) select.setAttribute("data-nsmax-placeholder", label);
		const sync = () => { const unset = select.selectedIndex < 0 || !select.value && !select.selectedOptions[0]?.textContent.trim(); if (select.hasAttribute("data-nsmax-unset") !== unset) select.toggleAttribute("data-nsmax-unset", unset); };
		sync();
		if (select.nsmaxUnsetWatch) return;
		select.nsmaxUnsetWatch = true;
		select.addEventListener("change", sync);
		select.addEventListener("blur", sync);
	}
	var nsmaxFooterBrand = null;
	function nsmaxBuildFooter() {
		if (nsmaxFooterBrand?.isConnected) return;
		const inner = document.querySelector("body > footer .contain");
		if (!inner || inner.querySelector(":scope > .nsmax-footer-brand")) return;
		const brand = document.createElement("div");
		brand.className = "nsmax-footer-brand";
		const deep = /deepflood/i.test(location.hostname);
		const logo = document.createElement("a");
		logo.className = "nsmax-footer-logo";
		logo.href = "/";
		const mark = document.createElement("span");
		mark.className = "nsmax-logo-mark";
		mark.setAttribute("aria-hidden", "true");
		const word = document.createElement("span");
		word.className = "nsmax-logo-word";
		word.textContent = deep ? "DeepFlood" : "NodeSeek";
		logo.append(mark, word);
		const about = document.createElement("p");
		about.className = "nsmax-footer-about";
		about.textContent = deep ? (document.querySelector('meta[name="description"]')?.content || "") : "NodeSeek 是热爱网站开发、主机、VPS / 服务器等极客事物的人们的聚集地。";
		const social = document.createElement("p");
		social.className = "nsmax-footer-social";
		const links = [];
		for (const a of inner.querySelectorAll(".col.social a[href]")) {
			const href = a.getAttribute("href") || "";
			if (/t\.me\//.test(href)) links.push(["telegram", href, "Telegram"]);
			else if (/^mailto:/.test(href)) links.push(["mail", href, "邮件"]);
		}
		const rss = Array.from(inner.querySelectorAll("a[href]")).find((a) => /rss/i.test(a.getAttribute("href") || "") || /RSS/.test(a.textContent));
		if (rss) links.push(["rss", rss.getAttribute("href"), "RSS 订阅"]);
		for (const [icon, href, label] of links) {
			const a = document.createElement("a");
			a.href = href;
			a.setAttribute("aria-label", label);
			a.title = label;
			if (/^https?:/.test(href)) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
			const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
			svg.setAttribute("viewBox", "0 0 24 24");
			svg.setAttribute("fill", "none");
			svg.setAttribute("stroke", "currentColor");
			svg.setAttribute("stroke-width", "1.7");
			svg.setAttribute("stroke-linecap", "round");
			svg.setAttribute("stroke-linejoin", "round");
			svg.setAttribute("aria-hidden", "true");
			for (const d of NSMAX_FOOTER_ICONS[icon].split(" M")) {
				const path = document.createElementNS(svg.namespaceURI, "path");
				path.setAttribute("d", d.startsWith("M") ? d : "M" + d);
				svg.append(path);
			}
			a.append(svg);
			social.append(a);
		}
		brand.append(logo, about);
		if (social.childElementCount) brand.append(social);
		inner.prepend(brand);
		nsmaxFooterBrand = brand;
	}
	// 首帧前就要完成的界面整理：页面解析阶段每解析出一段执行一次（parsed 判断元素是否已解析完），
	// 之后 mountLeanUi 的 scan 也调用同一套（都可重复执行），所以首屏就是最终的样子，不会先显示原样再变。
	// 签到页（/board，照 sb.sb /checkin/，2026-10-18 第七批）：最上面一张「每日签到」卡——左边大字连续签到天数，右边签到按钮
	// （还没签时是站点的「鸡腿 x 5」「试试手气」，点的就是站点自己的按钮；签过了是灰的「今日已签到」），下面四格：今日获得、今日排名、
	// 本月签到、今日签到人数，再下面本月日历（签过的日子黄底，今天细框）。哪天签过：账簿里「签到收益N个鸡腿」那几条（按北京时间算日子），
	// 记在本机，下次只读新增的几页；排名、签到人数取站点签到排行接口
	function nsmaxBeijingDay(time) {
		return new Date(time + 8 * 36e5).toISOString().slice(0, 10);
	}
	function nsmaxShiftDay(day, delta) {
		return new Date(Date.parse(day + "T00:00:00Z") + delta * 864e5).toISOString().slice(0, 10);
	}
	var NSMAX_CHECKIN_KEY = "nsmax:checkin:";
	function nsmaxCheckinRecord(uid) {
		try {
			const value = JSON.parse(localStorage.getItem(NSMAX_CHECKIN_KEY + uid) || "null");
			if (value && typeof value.days === "object") return value;
		} catch {}
		return { days: {}, newest: "", oldest: "" };
	}
	function nsmaxCheckinSave(uid, record) {
		const days = Object.keys(record.days).sort().reverse().slice(0, 400);
		record.days = Object.fromEntries(days.map((day) => [day, record.days[day]]));
		try { localStorage.setItem(NSMAX_CHECKIN_KEY + uid, JSON.stringify(record)); } catch {}
	}
	// 连续签到：今天签了从今天往前数，还没签从昨天往前数；数到读过的最早一天还没断时，前面没读过的不算
	function nsmaxCheckinStreak(record, today) {
		let day = record.days[today] !== undefined ? today : nsmaxShiftDay(today, -1);
		let streak = 0;
		while (record.days[day] !== undefined) {
			streak++;
			day = nsmaxShiftDay(day, -1);
		}
		return { streak, complete: !record.oldest || day >= record.oldest };
	}
	// 等级进度（站点 /progress「NodeSeek进度系统」）照 sb.sb「我的烧饼」（/points/）排：一张卡片，上面鸡腿、等级两个大数字和升级进度条
	// （Lv.5 —— 百分比 —— Lv.6，下面一行还差多少鸡腿），细线下面「今日鸡腿」四项小进度条（发帖、评论、签到、免费投喂）。
	// 数据是站点前端（progress.js）读完 /api/progress/today 和签到接口后画进 #progress-mount 的：卡片第一帧就放好（数字先是「—」），
	// 站点画好以后从它画的那块读数（「4531 / 3600」「Lv5」……），站点那块不显示。等级的上下限照站点的算法：Lv.n 是 n² × 100 个鸡腿。
	// 2026-10-24：用户转来的反馈——找不到看每天鸡腿进度的地方（资料卡的等级小标签现在也链到这里）
	function nsmaxProgressPage() {
		if (location.pathname !== "/progress") return;
		const left = document.querySelector("#nsk-body-left");
		if (!left) return;
		const make = (tag, className, text) => {
			const el = document.createElement(tag);
			if (className) el.className = className;
			if (text !== undefined) el.textContent = text;
			return el;
		};
		const bar = (small) => {
			const track = make("div", small ? "nsmax-progress-bar is-sm" : "nsmax-progress-bar");
			track.setAttribute("role", "progressbar");
			track.setAttribute("aria-valuemin", "0");
			track.setAttribute("aria-valuemax", "100");
			track.append(make("div", "nsmax-progress-fill"));
			return track;
		};
		let panel = left.querySelector(":scope > .nsmax-progress");
		if (!panel) {
			panel = make("section", "nsmax-progress");
			const counters = make("div", "nsmax-progress-counters");
			for (const [key, label] of [["coin", "鸡腿"], ["level", "等级"]]) {
				const counter = make("div", "nsmax-progress-counter");
				counter.dataset.key = key;
				counter.append(make("span", "nsmax-progress-counter-label", label), make("span", "nsmax-progress-counter-value", "—"));
				counters.append(counter);
			}
			const level = make("div", "nsmax-progress-level");
			const head = make("div", "nsmax-progress-head");
			head.append(make("span", "nsmax-progress-from", "—"), make("span", "nsmax-progress-pct", "—"), make("span", "nsmax-progress-to", "—"));
			const levelBar = bar(false);
			levelBar.setAttribute("aria-label", "升级进度");
			level.append(head, levelBar, make("p", "nsmax-progress-note", "正在读取……"));
			const daily = make("div", "nsmax-progress-daily");
			const dailyHead = make("div", "nsmax-progress-daily-head");
			dailyHead.append(make("h3", "nsmax-progress-daily-title", "今日鸡腿"), make("span", "nsmax-progress-daily-total", "—"));
			const list = make("ul", "nsmax-progress-daily-list");
			for (const [key, label] of [["post", "发帖"], ["comment", "评论"], ["checkin", "签到"], ["feed", "免费投喂额度"]]) {
				const item = make("li", "nsmax-progress-item");
				item.dataset.key = key;
				const row = make("div", "nsmax-progress-item-row");
				row.append(make("span", "nsmax-progress-item-label", label), make("span", "nsmax-progress-item-num", "—"));
				const itemBar = bar(true);
				itemBar.setAttribute("aria-label", label);
				item.append(row, itemBar);
				list.append(item);
			}
			daily.append(dailyHead, list);
			panel.append(make("h2", "nsmax-progress-title", "等级进度"), counters, level, daily, make("p", "nsmax-progress-foot", "每天发帖、评论能得的鸡腿有上限；签到的鸡腿每天随机。"));
			const mount = left.querySelector(":scope > #progress-mount");
			if (mount) mount.before(panel);
			else left.append(panel);
		}
		nsmaxSetAttr(document.documentElement, "data-nsmax-progress-ready");
		// 站点画好的那块：h1「NodeSeek进度系统」+ 一组 h2 / 进度条
		const native = Array.from(left.children).find((el) => el !== panel && el.querySelector(":scope > h1")?.textContent.includes("进度系统"));
		if (!native) return;
		nsmaxSetAttr(native, "data-nsmax-progress-native");
		const sections = new Map();
		for (const h2 of native.querySelectorAll("h2")) {
			const wrapper = h2.nextElementSibling?.matches(".progress-wrapper") ? h2.nextElementSibling : null;
			const pair = wrapper?.querySelector(".progress-text")?.textContent.match(/(-?\d+)\s*\/\s*(-?\d+)/);
			if (!pair) continue;
			const ends = Array.from(wrapper.querySelectorAll(":scope > div:last-child > div"), (el) => el.textContent.trim());
			sections.set(h2.textContent.trim(), { current: Number(pair[1]), max: Number(pair[2]), left: ends[0] || "", right: ends[1] || "" });
		}
		if (!sections.size) return;
		const setBar = (track, ratio) => {
			const pct = Math.max(0, Math.min(100, Math.round(ratio * 1000) / 10));
			nsmaxSetAttr(track, "aria-valuenow", String(Math.round(pct)));
			const fill = track.querySelector(".nsmax-progress-fill");
			const width = pct + "%";
			if (fill.style.width !== width) fill.style.width = width;
			nsmaxFlag(track, "data-full", pct >= 100);
			return pct;
		};
		// 等级：站点按 min(等级, 5) 算上下限（Lv.6 是最高级，进度条会超过 100%），这里封顶，满级时说「已是最高等级」
		const rank = sections.get("等级进度");
		if (rank) {
			const from = Number(rank.left.match(/\d+/)?.[0] ?? NaN), to = Number(rank.right.match(/\d+/)?.[0] ?? NaN);
			const userRank = Number(unsafeWindow$1.__config__?.user?.rank);
			const levelNow = Number.isFinite(userRank) ? userRank : rank.current >= rank.max ? to : from;
			const top = levelNow >= 6;
			const min = Number.isFinite(from) ? from * from * 100 : 0;
			nsmaxSetText(panel.querySelector('[data-key="coin"] > .nsmax-progress-counter-value'), String(rank.current));
			const badge = panel.querySelector('[data-key="level"] > .nsmax-progress-counter-value');
			if (badge.getAttribute("data-nsmax-level") !== String(levelNow)) nsmaxApplyLevel(badge, levelNow);
			const pct = setBar(panel.querySelector(".nsmax-progress-level > .nsmax-progress-bar"), top ? 1 : (rank.current - min) / Math.max(1, rank.max - min));
			nsmaxSetText(panel.querySelector(".nsmax-progress-from"), top ? "Lv.6" : `Lv.${from}`);
			nsmaxSetText(panel.querySelector(".nsmax-progress-to"), top ? "最高等级" : `Lv.${to}`);
			nsmaxSetText(panel.querySelector(".nsmax-progress-pct"), `${Math.floor(pct)}%`);
			nsmaxSetText(panel.querySelector(".nsmax-progress-note"), top ? `已是最高等级 Lv.6（${rank.current} 个鸡腿）` : `距离 Lv.${to} 还差 ${Math.max(0, rank.max - rank.current)} 个鸡腿（${rank.current} / ${rank.max}）`);
		}
		let gained = 0;
		const item = (key, data, num) => {
			const el = panel.querySelector(`.nsmax-progress-item[data-key="${key}"]`);
			if (!el || !data) return;
			nsmaxSetText(el.querySelector(".nsmax-progress-item-num"), num);
			setBar(el.querySelector(".nsmax-progress-bar"), data.max > 0 ? data.current / data.max : 0);
		};
		const post = sections.get("今日发帖可得鸡腿");
		if (post) {
			gained += post.current;
			item("post", post, `${post.current / 5} / ${post.max / 5} 帖 · +${post.current} / ${post.max}`);
		}
		const comment = sections.get("今日评论可得鸡腿");
		if (comment) {
			gained += comment.current;
			item("comment", comment, `${comment.current} / ${comment.max} 条 · +${comment.current} / ${comment.max}`);
		}
		const checkin = sections.get("今日签到获得鸡腿");
		if (checkin) {
			gained += checkin.current;
			item("checkin", checkin, checkin.current > 0 ? `已签到 · +${checkin.current}` : "未签到");
		}
		const feed = sections.get("今日免费投喂鸡腿额度");
		if (feed) item("feed", feed, `${feed.current} / ${feed.max} 次`);
		nsmaxSetText(panel.querySelector(".nsmax-progress-daily-total"), `+${gained}`);
		nsmaxFlag(panel, "data-ready", true);
	}
	var nsmaxCheckinState = { loading: false, board: null };
	function nsmaxCheckinPage() {
		const board = document.querySelector("section#nsk-frame > .board");
		const head = board?.querySelector(":scope > .head-info");
		if (!board || !head) return;
		const make = (tag, className, text) => {
			const el = document.createElement(tag);
			if (className) el.className = className;
			if (text !== undefined) el.textContent = text;
			return el;
		};
		let card = board.querySelector(":scope > .nsmax-checkin");
		if (!card) {
			card = make("section", "nsmax-checkin");
			const top = make("div", "nsmax-checkin-top");
			const streak = make("div", "nsmax-checkin-streak");
			streak.append(make("b", "", "—"), make("span", "", "连续签到（天）"));
			const side = make("div", "nsmax-checkin-side");
			side.append(make("div", "nsmax-checkin-actions"), make("p", "nsmax-checkin-note"));
			top.append(streak, side);
			const stats = make("dl", "nsmax-checkin-stats");
			for (const [key, label] of [["gain", "今日获得"], ["order", "今日排名"], ["month", "本月签到"], ["total", "今日签到人数"]]) {
				const cell = make("div");
				cell.dataset.key = key;
				cell.append(make("dd", "", "—"), make("dt", "", label));
				stats.append(cell);
			}
			const month = make("div", "nsmax-checkin-month");
			const calendar = make("div", "nsmax-checkin-calendar");
			card.append(make("h2", "nsmax-checkin-title", "每日签到"), top, stats, month, calendar);
			board.prepend(card);
		}
		// 站点自己那一行（「今日签到获得鸡腿9个，当前排名第288」或「今日还未签到」+ 两个按钮）：文字放进卡片，按钮换成卡片里的同名按钮
		const text = head.textContent.replace(/\s+/g, " ").trim();
		// 没登录：站点那一行是「登录后签到」。卡片里只写一句说明和「登录后签到」，连续签到、统计、日历都是个人的，不显示（design.css 第 58 节）
		const guest = !unsafeWindow$1.__config__?.user && !!head.querySelector('a[href*="signIn"]');
		card.toggleAttribute("data-guest", guest);
		const done = !guest && /获得鸡腿\s*\d+\s*个|已签到/.test(text);
		const gain = Number(text.match(/获得鸡腿\s*(\d+)\s*个/)?.[1]);
		const order = Number(text.match(/排名第\s*(\d+)/)?.[1]);
		nsmaxSetText(card.querySelector(".nsmax-checkin-note"), guest ? "登录后才能签到。每天签到领鸡腿；「试试手气」随机 1–10 个。" : done ? text : "今天还没签到，签到领鸡腿；「试试手气」随机 1–10 个。");
		const actions = card.querySelector(".nsmax-checkin-actions");
		const nativeButtons = Array.from(head.querySelectorAll("button, a.btn, .pure-button")).filter((button) => button.textContent.trim());
		const signature = guest ? "guest" : done ? "done" : nativeButtons.map((button) => button.textContent.trim()).join("|");
		if (actions.dataset.signature !== signature) {
			actions.dataset.signature = signature;
			actions.replaceChildren();
			if (guest) {
				const login = make("a", "nsmax-checkin-button primary", "登录后签到");
				login.href = "/signIn.html";
				actions.append(login);
			} else if (done || !nativeButtons.length) {
				const button = make("button", "nsmax-checkin-button", done ? "今日已签到" : "签到");
				button.type = "button";
				button.disabled = done;
				if (!done) button.addEventListener("click", () => { location.href = "/board"; });
				actions.append(button);
			} else {
				nativeButtons.forEach((native, index) => {
					const button = make("button", "nsmax-checkin-button" + (index === 0 ? " primary" : ""), native.textContent.replace(/\s+/g, " ").trim());
					button.type = "button";
					button.addEventListener("click", () => native.click());
					actions.append(button);
				});
			}
		}
		card.toggleAttribute("data-done", done);
		// 站点那一行说今天签过了（账簿里那一条可能还没读到）：今天先记上，连续签到、本月签到、日历都算上今天
		const uidNow = unsafeWindow$1.__config__?.user?.member_id;
		if (done && uidNow && Number.isFinite(gain)) {
			const record = nsmaxCheckinRecord(uidNow);
			const today = nsmaxBeijingDay(Date.now());
			if (record.days[today] !== gain) {
				record.days[today] = gain;
				nsmaxCheckinSave(uidNow, record);
			}
		}
		const cell = (key) => card.querySelector(`.nsmax-checkin-stats > [data-key="${key}"] > dd`);
		const live = nsmaxCheckinState.board;
		nsmaxSetText(cell("gain"), Number.isFinite(gain) ? `${gain} 鸡腿` : live?.record?.gain ? `${live.record.gain} 鸡腿` : "—");
		nsmaxSetText(cell("order"), Number.isFinite(order) ? `第 ${order}` : live?.order ? `第 ${live.order}` : "—");
		if (live?.total) nsmaxSetText(cell("total"), String(live.total));
		nsmaxCheckinCalendar(card);
		const uid = unsafeWindow$1.__config__?.user?.member_id;
		if (uid && !nsmaxCheckinState.loading && document.readyState !== "loading") {
			nsmaxCheckinState.loading = true;
			nsmaxLoadCheckin(uid, card).catch(() => {});
		}
	}
	function nsmaxCheckinCalendar(card) {
		const uid = unsafeWindow$1.__config__?.user?.member_id;
		const record = uid ? nsmaxCheckinRecord(uid) : { days: {}, oldest: "" };
		const today = nsmaxBeijingDay(Date.now());
		const [year, month] = today.split("-").map(Number);
		const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
		const first = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
		const prefix = today.slice(0, 8);
		const signed = Object.keys(record.days).filter((day) => day.startsWith(prefix));
		const { streak, complete } = nsmaxCheckinStreak(record, today);
		nsmaxSetText(card.querySelector(".nsmax-checkin-streak > b"), uid && (record.newest || signed.length) ? `${streak}${complete || !streak ? "" : "+"}` : "—");
		nsmaxSetText(card.querySelector('.nsmax-checkin-stats > [data-key="month"] > dd'), uid && record.newest ? `${signed.length} 天` : "—");
		nsmaxSetText(card.querySelector(".nsmax-checkin-month"), `${year} 年 ${month} 月`);
		const calendar = card.querySelector(".nsmax-checkin-calendar");
		const signature = `${prefix}|${signed.sort().join(",")}|${today}`;
		if (calendar.dataset.signature === signature) return;
		calendar.dataset.signature = signature;
		const tiles = [];
		for (const label of ["一", "二", "三", "四", "五", "六", "日"]) {
			const head = document.createElement("span");
			head.className = "nsmax-checkin-weekday";
			head.textContent = label;
			tiles.push(head);
		}
		for (let i = 0; i < first; i++) tiles.push(Object.assign(document.createElement("span"), { className: "nsmax-checkin-blank" }));
		for (let d = 1; d <= days; d++) {
			const day = prefix + String(d).padStart(2, "0");
			const tile = document.createElement("span");
			tile.className = "nsmax-checkin-day";
			const number = document.createElement("b");
			number.textContent = String(d);
			tile.append(number);
			const gain = record.days[day];
			if (gain !== undefined) {
				tile.setAttribute("data-signed", "");
				const small = document.createElement("i");
				small.textContent = `+${gain}`;
				tile.append(small);
				tile.title = `${day} 签到获得 ${gain} 个鸡腿`;
			}
			if (day === today) tile.setAttribute("data-today", "");
			else if (day > today) tile.setAttribute("data-future", "");
			tiles.push(tile);
		}
		calendar.replaceChildren(...tiles);
	}
	async function nsmaxLoadCheckin(uid, card) {
		const json = (url) => nsmaxFetch(url, { credentials: "same-origin" }).then((res) => res.json());
		// 今日排名、今日签到人数
		json("/api/attendance/board?page=1").then((data) => {
			if (!data?.success && !Array.isArray(data?.list)) return;
			nsmaxCheckinState.board = { total: data.total, order: data.order, record: data.record };
			nsmaxCheckinPage();
		}).catch(() => {});
		// 哪天签过：从账簿第一页往后读，读到上次读过的那一天、并且本月和连续签到都数清楚了就停（最多 40 页）
		const record = nsmaxCheckinRecord(uid);
		const today = nsmaxBeijingDay(Date.now());
		const monthStart = today.slice(0, 8) + "01";
		const previous = record.newest;
		let oldestSeen = today;
		for (let page = 1; page <= 40; page++) {
			const data = await json(`/api/account/credit/page-${page}`);
			const rows = Array.isArray(data?.data) ? data.data : [];
			for (const row of rows) {
				const [, , reason, time] = Array.isArray(row) ? row : [];
				const at = Date.parse(time);
				if (!Number.isFinite(at)) continue;
				const day = nsmaxBeijingDay(at);
				if (day < oldestSeen) oldestSeen = day;
				const match = /签到收益\s*(\d+)\s*个鸡腿/.exec(reason || "");
				if (match) record.days[day] = Number(match[1]);
			}
			record.newest = today;
			if (!record.oldest || oldestSeen < record.oldest) record.oldest = oldestSeen;
			// 账簿读到头了（这一页不满 20 条）：以前的都读过了，连续签到是数清楚的
			if (rows.length < 20) record.oldest = "0000-00-00";
			nsmaxCheckinSave(uid, record);
			nsmaxCheckinCalendar(card);
			if (rows.length < 20) break;
			const overlap = previous && oldestSeen < previous;
			const monthDone = record.oldest < monthStart;
			const streakDone = nsmaxCheckinStreak(record, today).complete;
			if (monthDone && streakDone && (overlap || !previous)) break;
		}
	}
	// 发帖页（照 sb.sb /t/new/，2026-10-18 第七批）：「版块」下面一行弱化字说明，内容取站点「重要提醒」卡片里的几条规则
	// （那张卡片由主题收起，sb.sb 也是把规则写在版块下面）。卡片还没解析出来时先不加，免得只有半句
	function nsmaxNewPostHint() {
		const editor = document.querySelector("#editor > .md-editor");
		if (!editor || editor.querySelector(":scope > .nsmax-new-hint")) return;
		const card = document.querySelector("#nsk-body-left > .post-content");
		if (!card && document.readyState === "loading") return;
		const rules = Array.from(card?.querySelectorAll("li") || [], (li) => li.textContent.replace(/\s+/g, " ").trim().replace(/[。；;，,]$/, "")).filter(Boolean);
		const tail = card?.querySelector(":scope > p")?.textContent.replace(/\s+/g, " ").trim();
		const hint = document.createElement("p");
		hint.className = "nsmax-new-hint";
		hint.textContent = `请选择正确的版块${rules.length ? "：" + rules.join("；") + "。" : "。"}${tail ? tail.replace(/[。.]?$/, "。") : ""}`;
		editor.append(hint);
	}
	function nsmaxEarlyVisuals(parsed) {
		const nav = document.querySelector("ul.nav-menu");
		if (nav && (!parsed || parsed(nav))) nsmaxTry("early:nsmaxUpdateNavEssence", nsmaxUpdateNavEssence);
		const mnav = document.querySelector("body > header > ul.mobile-nav");
		if (mnav && (!parsed || parsed(mnav))) nsmaxTry("early:nsmaxSyncMobileNav", nsmaxSyncMobileNav);
		nsmaxTry("early:nsmaxEnsureNqEntry", () => nsmaxEnsureNqEntry(parsed));
		nsmaxTry("early:nsmaxTidyPagers", nsmaxTidyPagers);
		nsmaxTry("early:nsmaxTagStructure", nsmaxTagStructure);
		nsmaxTry("early:nsmaxBuildFooter", nsmaxBuildFooter);
		nsmaxTry("early:nsmaxCleanPostActions", nsmaxCleanPostActions);
		nsmaxTry("early:nsmaxMarkLevels", nsmaxMarkLevels);
		nsmaxTry("early:nsmaxApplyChineseTimes", () => nsmaxApplyChineseTimes(parsed));
		nsmaxTry("early:nsmaxTidySidebar", nsmaxTidySidebar);
		if (/^\/board(?:\/|$)/.test(location.pathname)) nsmaxTry("early:nsmaxCheckinPage", nsmaxCheckinPage);
		if (location.pathname === "/progress") nsmaxTry("early:nsmaxProgressPage", nsmaxProgressPage);
		// 「抽奖」页：首帧前一次同步并入已记住的抽奖帖、隐藏筛选、页码与状态行，避免先塌缩再整页撑开
		if (nsmaxIsLotteryView()) {
			for (const input of document.querySelectorAll("header input[name=q], #search-site2")) if (input.value.trim() === NSMAX_LOTTERY_QUERY) input.value = "";
			nsmaxTry("early:nsmaxSyncLotteryActiveFilter", nsmaxSyncLotteryActiveFilter);
			if (nsmaxTry("early:nsmaxMergeLotteryRows", () => nsmaxMergeLotteryRows(parsed))) {
				nsmaxTry("early:nsmaxApplySbSuiteAliases", nsmaxApplySbSuiteAliases);
				nsmaxTry("early:nsmaxProcessPostListRows", nsmaxProcessPostListRows);
				nsmaxTry("early:nsmaxApplyChineseTimes", () => nsmaxApplyChineseTimes(parsed));
				nsmaxTry("early:nsmaxPrizeBadges", () => nsmaxPrizeBadges(parsed));
			}
			nsmaxTry("early:nsmaxMarkLotteryPager", nsmaxMarkLotteryPager);
			nsmaxTry("early:nsmaxFilterLotteryRows", nsmaxFilterLotteryRows);
		}
		if (!/^\/post-\d+/.test(location.pathname)) {
			nsmaxTry("early:nsmaxEarlyMyReplies", () => nsmaxEarlyMyReplies(parsed));
			return;
		}
		nsmaxTry("early:nsmaxGroupFloorActions", () => nsmaxGroupFloorActions(parsed));
		nsmaxTry("early:nsmaxGroupNestedReplies", () => nsmaxGroupNestedReplies(parsed));
		nsmaxTry("early:nsmaxDecorateFloorBoxes", nsmaxDecorateFloorBoxes);
		nsmaxTry("early:nsmaxMarkPinnedReplies", nsmaxMarkPinnedReplies);
		nsmaxTry("early:nsmaxBuildAuthorColumns", () => nsmaxBuildAuthorColumns(parsed));
		nsmaxTry("early:nsmaxClassifyPostImages", () => nsmaxClassifyPostImages(parsed));
		nsmaxTry("early:nsmaxWrapCodeBlocks", () => nsmaxWrapCodeBlocks(parsed));
		nsmaxTry("early:nsmaxDecorateQuotes", () => nsmaxDecorateQuotes(parsed));
		nsmaxTry("early:nsmaxReserveMoreRow", () => nsmaxReserveMoreRow(parsed));
		nsmaxTry("early:nsmaxWatchPollMount", nsmaxWatchPollMount);
		nsmaxTry("early:nsmaxPreparePolls", () => nsmaxPreparePolls(document));
		nsmaxTry("early:nsmaxPrepareLottery", () => nsmaxPrepareLottery(parsed));
		// 统计（浏览数、回复数）要等评论区解析完才准，不然先显示一个偏小的回复数再变
		const comments = document.querySelector(".comment-container");
		if (!parsed || document.readyState !== "loading" || comments && parsed(comments)) {
			nsmaxTry("early:nsmaxDecoratePostDetail", nsmaxDecoratePostDetail);
			nsmaxTry("early:nsmaxPrizeBadges", () => nsmaxPrizeBadges(parsed));
		}
		nsmaxTry("early:nsmaxEarlyMyReplies", () => nsmaxEarlyMyReplies(parsed));
	}
	// 列表行在空闲时排好（2026-10-25，样式见主题第 72 节）：首屏照旧用 content-visibility:auto 先不排屏幕外的行
	// （CPU 4 倍降速下首帧早 0.6 秒多）；页面整理完 0.8 秒后，每次浏览器空闲排一批（打上 data-nsmax-cv-done，改成 visible），
	// 往下滚的时候这些行已经排好，不用在滚动的那一帧里现排——4 倍降速下一打开就往下滚，以前中位每帧 180ms 以上。
	// 自动接上来的下一页也照这样排（每轮整理时调用 nsmaxPrerenderKick）
	var nsmaxPrerenderKick = null;
	var NSMAX_PRERENDER_ROWS = "#nsk-body-left ul.post-list:not(.topic-carousel-panel) > li.post-list-item:not([data-nsmax-cv-done])";
	// 帖子页第 9 层以后的楼层（第 55 节，content-visibility:auto）在电脑上也这样排（2026-11-20，用户：「浏览的顺滑感」）：以前一直是 auto，
	// 往下滚时每露出一层就在滚动那一帧里现算样式、现排版（80 层的长帖 4 倍降速滚 40 下：样式 67ms、排版 49ms，不装脚本几乎为 0；排好以后 9 / 7ms）。
	// 楼层比列表行重、排出来的高度和预留的 240px 不一样，每排一批后面整页都要挪一次（预绘制、分层按整页算），
	// 一批至少 4 层：一层一批时 80 层空闲时合计 3.2 秒（4 倍降速），4 层一批 1.3 秒，最长一次 89ms
	var NSMAX_PRERENDER_FLOORS = "#nsk-body-left ul.comments > li.content-item:not([data-nsmax-cv-done])";
	// 页脚（第 72 节以后那条 content-visibility:auto）在电脑上也排在最后一批里（2026-11-23）：以前滚到页底附近才现排，
	// 4 倍降速下列表页滚到底那一帧排版 40–50ms（页脚约 90 个元素，第一次排字）。文档顺序里它在所有行、楼层后面，最后才轮到
	var NSMAX_PRERENDER_FOOTER = "body > footer:not([data-nsmax-cv-done])";
	// 手机（触屏布局）上楼层和页脚也这样排（2026-12-14，用户：「继续优化浏览体验顺畅度」）：以前手机上第 9 层以后一直是 auto，
	// 往下滚时每露出一层就在滚动那一帧里现算样式、排版、重画（60 层的帖子 4 倍降速下手指划 15 下：主线程 1.6 秒、掉 15–20 帧，
	// 不装脚本 0.4 秒）；滚到页底那一帧现排页脚（4 倍降速排版 18ms）。
	// 只排屏幕下面的：屏幕上面没画过的楼层（点楼号、从通知跳到后面某一层时跳过的）排出来的高度和预留的不一样，
	// iPhone Safari 没有滚动锚定，正在看的内容会跟着挪，这些照旧等滚回去时由 content-visibility:auto 现画
	function nsmaxPrerenderTargets() {
		return NSMAX_PRERENDER_ROWS + ", " + NSMAX_PRERENDER_FLOORS + ", " + NSMAX_PRERENDER_FOOTER;
	}
	// 趁空闲一批批做，返回「开始」（正在做时再叫没有用）；work(几个) 做这一批、返回做了几个，0 就是没有了。
	// 一批排几行按上一批实际花的时间调（2026-11-01）：打上标记很快，真正的活（算样式、排版、重画）在下一帧里做，空闲回调的 timeRemaining 管不到。
	// 2026-12-22 重调：每多一帧，整页的预绘制、绘制、分层就要多走一遍，这笔固定开销（4 倍降速约 25ms）和这一批排几行没关系。以前「超过 10ms 就减半」，
	// 稍慢的机器上固定开销就超了，每批都减到 1 行：手机首页 95 行要 90 多帧，打开 1.5 秒以后主线程接着忙 2 秒多，这时点什么都要等，
	// 紧跟着往下滑的时候大半的行也还没排好。现在一批至少 12 行（帖子 4 层），一帧不到 20ms 就加倍（最多 24），超过 48ms 再减回来
	function nsmaxIdleBatches(signal, least, work) {
		const idle = (fn) => typeof requestIdleCallback === "function" ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 200);
		let running = false, batch = least;
		nsmaxTrackScrollTime();
		const step = () => {
			// 正在滚动时先不排（电脑端和手机端列表 / 帖子页统一等滚动停稳 0.25 秒再继续，避免惯性滑动中插入大块排版）
			const wait = signal?.aborted ? 0 : nsmaxLastScrollAt + 250 - performance.now();
			if (wait > 0) {
				setTimeout(() => idle(step), wait);
				return;
			}
			const from = performance.now();
			if (signal?.aborted || !work(batch)) {
				running = false;
				return;
			}
			const spent = performance.now() - from;
			// 下一帧的 requestAnimationFrame 回调紧挨着算样式、排版；从那里到这一帧之后的第一个任务，加上 work 自己花的，就是这一批的开销
			requestAnimationFrame(() => {
				const start = performance.now();
				setTimeout(() => {
					const cost = spent + performance.now() - start;
					if (cost > 48) batch = Math.max(least, batch >> 1);
					else if (cost < 20) batch = Math.min(24, batch * 2);
					idle(step);
				}, 0);
			});
		};
		return () => {
			if (running || signal?.aborted) return;
			running = true;
			idle(step);
		};
	}
	function nsmaxPrerenderRows(ctx) {
		const root = document.documentElement;
		if (!root.hasAttribute("data-nsmax-cv") || nsmaxPrerenderKick) return;
		const post = /^\/post-\d+/.test(location.pathname);
		const touch = () => root.hasAttribute("data-nsmax-touch");
		const kick = nsmaxIdleBatches(ctx.signal, post ? 4 : 12, (batch) => {
			if (!root.hasAttribute("data-nsmax-cv")) return 0;
			let done = 0, below = !post && !touch();
			for (const row of document.querySelectorAll(nsmaxPrerenderTargets())) {
				// 跳过整个在屏幕上面的楼层（电脑与手机帖子页均不主动预排视口上方未画楼层，避免上方增高影响阅读锚点）。
				// 楼层按文档顺序从上往下，碰到第一个不在上面的就不用再量了（再往后量会把这一批刚打上的标记当场排一遍）
				if (!below) {
					if (row.localName === "li" && row.classList.contains("content-item") && row.getBoundingClientRect().bottom <= 0) continue;
					below = true;
				}
				row.setAttribute("data-nsmax-cv-done", "");
				if (++done >= batch) break;
			}
			return done;
		});
		// 总共只要几分之一秒，不用等 1.5 秒才开始，0.8 秒起（打开就往下滑的人赶得上）
		const timer = setTimeout(() => {
			nsmaxPrerenderKick = kick;
			kick();
		}, 800);
		ctx.signal.addEventListener("abort", () => {
			clearTimeout(timer);
			nsmaxPrerenderKick = null;
		}, { once: true });
	}
	// 楼号悬停预览（照 sb.sb .quote-hover）：帖子正文里指向这一帖某一层的链接——「#12」、引用卡片头上的「#0」、楼中楼里的「回复 某某」——
	// 鼠标停 0.14 秒弹出一张小卡片：头上「#楼号 作者」，下面那一层的正文（纯文字，最高 260px，长了可以滚）。这一页上有那一层就直接用；
	// 不在这一页的按楼号算出在第几页（链接里写的页码不算数：站点总按每页 10 楼拼），取那一页（同一页只取一次）；找不到写「这一层不存在或已被删除」。
	// 移开 0.18 秒收起（移进卡片里不收），Esc、滚动页面收起；键盘移到链接上也会弹出。2026-10-24
	var nsmaxFloorHoverBound = false;
	function nsmaxFloorHover(ctx) {
		if (nsmaxFloorHoverBound || !/^\/post-\d+/.test(location.pathname)) return;
		nsmaxFloorHoverBound = true;
		const postId = location.pathname.match(/^\/post-(\d+)/)[1];
		const pages = new Map();
		let card = null, timer = 0, loadingTimer = 0, current = null, pointerInside = false, pendingOver = false;
		const target = (node) => {
			const a = node instanceof Element ? node.closest("#nsk-body-left article.post-content a[href], #nsk-body-left .nsmax-fb-who > a.nsmax-fb-target") : null;
			if (!a || !(/^#\d+$/.test(a.textContent.trim()) || a.matches(".nsmax-fb-target, .nsmax-quote-floor"))) return null;
			let url;
			try { url = new URL(a.getAttribute("href"), location.href); } catch { return null; }
			if (url.origin !== location.origin || !/^#\d+$/.test(url.hash)) return null;
			const path = url.pathname.match(/^\/post-(\d+)(?:-(\d+))?/);
			if (path ? path[1] !== postId : url.pathname !== location.pathname) return null;
			return { a, no: Number(url.hash.slice(1)) };
		};
		const pick = (doc, no) => {
			const item = no === 0 ? doc.querySelector(".nsk-post > .content-item, .nsk-post .content-item") : doc.querySelector(`ul.comments li.content-item[id="${no}"]`);
			const body = item?.querySelector(":scope > article.post-content");
			if (!body) return null;
			const copy = body.cloneNode(true);
			for (const extra of copy.querySelectorAll(".nsmax-fb-who, [data-nsmax-fb-lead], .nsmax-quote-head, .nsmax-lottery, .nsmax-image-broken, script, style")) extra.remove();
			for (const br of copy.querySelectorAll("br")) br.replaceWith("\n");
			for (const block of copy.querySelectorAll("p, li, pre, blockquote, h1, h2, h3, h4, h5, h6, tr")) block.append("\n");
			for (const image of copy.querySelectorAll("img:not(.sticker, [class*=emoji])")) image.replaceWith("[图片]");
			const text = copy.textContent.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
			const author = item.querySelector(":scope > .nsk-content-meta-info .author-info > a.author-name, :scope > .nsk-content-meta-info .author-info > a[href*='/space/']")?.textContent.trim() || "";
			return { no, author, text: text.length > 1200 ? text.slice(0, 1200) + "……" : text };
		};
		const hide = () => {
			clearTimeout(timer);
			clearTimeout(loadingTimer);
			timer = 0;
			loadingTimer = 0;
			pointerInside = false;
			if (card) card.hidden = true;
			current = null;
		};
		const scheduleHide = () => {
			clearTimeout(timer);
			timer = setTimeout(hide, 180);
		};
		const show = (a, data) => {
			nsmaxTry("nsmaxEnsureOverlayCss", nsmaxEnsureOverlayCss);
			if (!card) {
				card = document.createElement("div");
				card.className = "nsmax-floor-hover";
				card.setAttribute("role", "tooltip");
				card.addEventListener("mouseenter", () => { pointerInside = true; clearTimeout(timer); timer = 0; });
				card.addEventListener("mouseleave", () => { pointerInside = false; scheduleHide(); });
				document.body.append(card);
			}
			const head = document.createElement("div");
			head.className = "nsmax-floor-hover-head";
			head.textContent = `#${data.no}${data.author ? " " + data.author : ""}`;
			const body = document.createElement("div");
			body.className = "nsmax-floor-hover-body";
			body.textContent = data.text || "（这一层没有文字）";
			card.replaceChildren(head, body);
			card.hidden = false;
			const link = a.getBoundingClientRect(), box = card.getBoundingClientRect();
			const width = document.documentElement.clientWidth, height = document.documentElement.clientHeight;
			const left = Math.min(Math.max(8, link.left + scrollX), scrollX + width - box.width - 8);
			const below = link.bottom + scrollY + 6, above = link.top + scrollY - box.height - 6;
			card.style.left = left + "px";
			card.style.top = (height - link.bottom < box.height + 16 && above > scrollY ? above : below) + "px";
		};
		const open = async (hit) => {
			current = hit.a;
			clearTimeout(loadingTimer);
			loadingTimer = 0;
			let data = pick(document, hit.no);
			if (!data) {
				const page = Math.max(1, Math.ceil(hit.no / nsmaxCommentsPerPage()));
				const href = `/post-${postId}-${page}`;
				if (!pages.has(href)) pages.set(href, ctx.request(href, { responseType: "text", signal: ctx.signal }).then((html) => ({ ok: true, doc: new DOMParser().parseFromString(html, "text/html") })).catch((err) => ({ ok: /\bHTTP\s*404\b/.test(String(err?.message || "")), doc: null })));
				loadingTimer = setTimeout(() => {
					loadingTimer = 0;
					if (current === hit.a && pointerInside) show(hit.a, { no: hit.no, author: "", text: "读取中…" });
				}, 120);
				const res = await pages.get(href);
				clearTimeout(loadingTimer);
				loadingTimer = 0;
				if (!res.ok) pages.delete(href);
				if (current !== hit.a || !pointerInside) return;
				if (!res.ok) {
					show(hit.a, { no: hit.no, author: "", text: "读取失败，移开再试" });
					return;
				}
				data = res.doc ? pick(res.doc, hit.no) : null;
			}
			if (current !== hit.a || !pointerInside) return;
			show(hit.a, data || { no: hit.no, author: "", text: "这一层不存在或已被删除" });
		};
		const options = { signal: ctx.signal };
		nsmaxHoverFromScroll();
		// 每次划过都要判断，媒体查询只建一次（以前每个 mouseover 都新建一个）
		const fine = matchMedia("(hover: hover) and (pointer: fine)");
		const onOver = (event) => {
			const hit = target(event.target);
			if (!hit) return;
			pointerInside = true;
			if (hit.a === current) {
				clearTimeout(timer);
				timer = 0;
				return;
			}
			clearTimeout(timer);
			// 鼠标停稳 0.14 秒才弹（一路划过正文里的楼号链接不弹，见 nsmaxPointerRestWait）
			nsmaxPointerRestWait(0);
			const rest = () => { const wait = nsmaxPointerRestWait(140); if (wait > 1) timer = setTimeout(rest, wait); else if (pointerInside) open(hit); };
			timer = setTimeout(rest, 140);
		};
		document.addEventListener("mouseover", (event) => {
			if (!fine.matches) return;
			pendingOver = nsmaxHoverFromScroll(event);
			if (!pendingOver) onOver(event);
		}, options);
		document.addEventListener("pointermove", (event) => {
			if (!pendingOver || !fine.matches || !(event.movementX || event.movementY)) return;
			pendingOver = false;
			onOver(event);
		}, { passive: true, signal: ctx.signal });
		document.addEventListener("mouseout", (event) => {
			if (!target(event.target)) return;
			pointerInside = false;
			scheduleHide();
		}, options);
		document.addEventListener("focusin", (event) => {
			if (!fine.matches) return;
			const hit = target(event.target);
			if (hit) { pointerInside = true; open(hit); }
		}, options);
		document.addEventListener("focusout", (event) => { if (target(event.target)) hide(); }, options);
		document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !event.isComposing && event.keyCode !== 229) hide(); }, options);
		window.addEventListener("scroll", (event) => {
			if (card && (event.target === card || (event.target instanceof Node && card.contains(event.target)))) return;
			if (current || card && !card.hidden) hide();
		}, { capture: true, passive: true, signal: ctx.signal });
		ctx.signal.addEventListener("abort", () => { clearTimeout(timer); clearTimeout(loadingTimer); card?.remove(); }, { once: true });
	}
	// 引用（站点「引用」按钮插进回复里的格式：> @某某 [#楼号](地址) 发布于 时间，编辑于 时间，下面是被引用的内容）排成引用卡片。
	// sb.sb 没有对应的东西：照它通知里的引用卡片（.notify-quote-card：次底色、左边 3px 细线、右边小圆角）和楼号悬停卡片的头
	// （.quote-hover-head：小字），头上一行「名字 · #楼号 · 时间 · 编辑过」，下面是被引用的内容（弱化字）；内容超过 8 行先收起，
	// 头上右边给「展开」（放在头里，量出来是长的才显示，不会把下面的内容往下推）。2026-10-24，用户：NS 的引用要好好设计
	var nsmaxQuoteSeen = new WeakSet();
	var nsmaxQuoteObserver = null;
	function nsmaxDecorateQuotes(parsed) {
		const pad = (n) => String(n).padStart(2, "0");
		for (const quote of document.querySelectorAll("#nsk-body-left article.post-content blockquote")) {
			if (nsmaxQuoteSeen.has(quote) || parsed && !parsed(quote)) continue;
			nsmaxQuoteSeen.add(quote);
			const first = quote.firstElementChild;
			const mention = first?.matches("p") ? first.firstElementChild : null;
			const floor = mention?.nextElementSibling;
			if (!mention?.matches("a") || !/^@/.test(mention.textContent.trim()) || mention.previousSibling?.textContent.trim()) continue;
			if (!floor?.matches("a") || !/^#\d+$/.test(floor.textContent.trim()) || mention.nextSibling !== floor && mention.nextSibling?.textContent.trim()) continue;
			// 楼号后面到第一个换行为止是「发布于 …，编辑于 …」
			const meta = [];
			let node = floor.nextSibling;
			while (node && node.nodeName !== "BR") {
				meta.push(node);
				node = node.nextSibling;
			}
			const text = meta.map((item) => item.textContent).join("").trim();
			if (!/^发布于/.test(text)) continue;
			const [posted, edited] = text.split(/[，,]\s*(?=编辑于)/).map((part) => part.replace(/^(发布于|编辑于)\s*/, "").trim());
			const when = Date.parse(posted);
			const head = document.createElement("div");
			head.className = "nsmax-quote-head";
			const name = document.createElement("a");
			name.className = "nsmax-quote-name";
			name.href = mention.getAttribute("href") || "#";
			name.textContent = mention.textContent.trim().replace(/^@/, "");
			const number = document.createElement("a");
			number.className = "nsmax-quote-floor";
			number.href = floor.getAttribute("href") || "#";
			number.textContent = floor.textContent.trim();
			const time = document.createElement("time");
			time.className = "nsmax-quote-time";
			if (Number.isFinite(when)) {
				const date = new Date(when);
				time.dateTime = date.toISOString();
				time.textContent = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
			} else time.textContent = posted;
			time.title = text;
			head.append(name, number, time);
			if (edited) {
				const mark = document.createElement("span");
				mark.className = "nsmax-quote-edited";
				mark.textContent = "编辑过";
				mark.title = "编辑于 " + edited;
				head.append(mark);
			}
			const toggle = document.createElement("button");
			toggle.type = "button";
			toggle.className = "nsmax-quote-toggle";
			toggle.textContent = "展开";
			toggle.setAttribute("aria-expanded", "false");
			toggle.addEventListener("click", () => {
				const open = !quote.hasAttribute("data-nsmax-quote-open");
				quote.toggleAttribute("data-nsmax-quote-open", open);
				toggle.textContent = open ? "收起" : "展开";
				toggle.setAttribute("aria-expanded", String(open));
			});
			head.append(toggle);
			// 原来那一行（@某某 #楼号 发布于…）拿掉，剩下的内容包进 .nsmax-quote-body（收起时限高）
			for (const item of [mention, floor, ...meta, node]) item?.remove();
			if (!first.textContent.trim() && !first.querySelector("img")) first.remove();
			else if (first.firstChild?.nodeType === 3) first.firstChild.data = first.firstChild.data.replace(/^\s+/, "");
			const body = document.createElement("div");
			body.className = "nsmax-quote-body";
			body.append(...quote.childNodes);
			quote.append(head, body);
			quote.setAttribute("data-nsmax-quote", "");
			// 长不长等它排好版、离屏幕不远时再量（不在打开页面时逼浏览器当场排版）
			if (typeof IntersectionObserver === "function") {
				nsmaxQuoteObserver ||= new IntersectionObserver((entries) => {
					for (const entry of entries) {
						if (!entry.isIntersecting) continue;
						nsmaxQuoteObserver.unobserve(entry.target);
						const box = entry.target.querySelector(":scope > .nsmax-quote-body");
						if (box && box.scrollHeight > box.clientHeight + 4) entry.target.setAttribute("data-nsmax-quote-long", "");
					}
				}, { rootMargin: "600px 0px" });
				nsmaxQuoteObserver.observe(quote);
			}
		}
	}
	// 评论自动翻页「加载下一页」那一行（模块启动后 infinite 才放到评论列表下面）：有下一页、开着评论自动翻页时，第一帧就把同样的按钮放好，
	// infinite 接着用它（2026-10-24，用户：进页面底下伸缩一下——以前第一帧之后才插进来，页脚往下一撑 45px）
	function nsmaxReserveMoreRow(parsed) {
		const list = document.querySelector("#nsk-body-left ul.comments");
		const pager = document.querySelector(".post-bottom-pager");
		if (!list || !pager || parsed && !parsed(pager) || !pager.querySelector("a.pager-next")) return;
		if (list.nextElementSibling?.matches("button.nspp-action")) return;
		let on = true;
		try {
			const options = GM_getValue$1(`nspp:settings:${location.hostname}`, {})?.["infinite-scroll"];
			on = options?.enabled !== false && options?.comments !== false;
		} catch {}
		if (!on) return;
		const button = document.createElement("button");
		button.type = "button";
		button.className = "nspp-action";
		button.setAttribute("data-nsmax-early", "");
		button.textContent = "加载下一页";
		// 翻页模块还没启动就点了：先记下，启动以后接着加载（2026-12-28，以前这一下没反应）
		button.addEventListener("click", () => button.setAttribute("data-nsmax-wanted", ""), { once: true });
		list.after(button);
	}
	// 正文、编辑器预览与个人主页介绍里的代码块包进 .nsmax-code（对应 sb.sb 的 .code-block）：「内容增强」的复制按钮放在外层右上角，
	// 代码横向滚动时按钮不跟着跑。页面解析阶段就包好，之后放进按钮不会让内容跳动。
	function nsmaxWrapCodeBlocks(parsed, scope = document) {
		if (!scope) return;
		let copy;
		for (const pre of scope.querySelectorAll(":is(article.post-content, .nsmax-editor-preview, .selector .readme) pre:not(.nsmax-code > pre)")) {
			if (scope === document && parsed && !parsed(pre)) continue;
			// NodeSeek 会把 ANSI 输出（code.language-ansi）整块换成 xterm 终端，这种不包
			if (pre.querySelector(":scope > code.language-ansi")) continue;
			const wrap = document.createElement("div");
			wrap.className = "nsmax-code";
			// 代码块顶上一条标题栏（2026-11-08）：左边写语言（code.language-xxx，没写就是「代码」），右边放「复制」
			wrap.setAttribute("data-nsmax-lang", nsmaxCodeLanguage(pre));
			const button = pre.querySelector(":scope > [data-nspp-copy]");
			pre.before(wrap);
			wrap.append(pre);
			if (button) wrap.append(button);
			// 「内容增强」的「复制」等会儿才加上（模块启动时），代码块顶上放按钮的那一条现在就留好（2026-10-23：以前加按钮时
			// 才留出来，后面的正文在第一帧之后被往下推一截）。站点偏好「一直显示复制按钮」要等站点读完偏好才知道，先按上次看到的
			copy ??= nsmaxEarlyCopyState();
			if (!copy.enabled) continue;
			if (!pre.hasAttribute("data-nsmax-copy")) pre.setAttribute("data-nsmax-copy", "");
			if (copy.always && !pre.hasAttribute("data-nsmax-copy-always")) pre.setAttribute("data-nsmax-copy-always", "");
		}
	}
	// 手机顶栏版块横条：首帧前同步标好当前页 aria-current 并恢复横向滚动位置，跨页切换版块时不跳回最左侧
	function nsmaxSyncMobileNav() {
		const nav = document.querySelector("body > header > ul.mobile-nav");
		if (!nav) return;
		for (const link of nav.querySelectorAll("a[href]")) {
			const path = new URL(link.href, location.href).pathname;
			const isCur = path === location.pathname || path !== "/" && location.pathname.startsWith(path + "/");
			if (isCur) nsmaxSetAttr(link, "aria-current", "page");
			else nsmaxDropAttr(link, "aria-current");
		}
		if (!nav._nsmaxMnavBound) {
			nav._nsmaxMnavBound = true;
			let saveTimer = 0;
			const saveScroll = () => {
				clearTimeout(saveTimer);
				saveTimer = 0;
				try { sessionStorage.setItem("nsmax:mnav-scroll", String(Math.round(nav.scrollLeft))); } catch {}
			};
			nav.addEventListener("scroll", () => {
				clearTimeout(saveTimer);
				saveTimer = setTimeout(saveScroll, 80);
			}, { passive: true });
			nav.addEventListener("pointerdown", saveScroll, { passive: true });
			nav.addEventListener("click", saveScroll, { passive: true });
		}
		if (nav._nsmaxMnavRestored || nav._nsmaxMnavQueued) return;
		// 恢复位置要读横条的宽度，会逼浏览器当场把整页算样式、排版。1.9.109 在解析途中就读：页面才解析了一半先排一遍，解析完再排一遍
		// （手机帖子页 4 倍降速下首帧前多花 60–90ms）。放到第一帧自己的 requestAnimationFrame 里读，那时反正要排这一遍，画出来之前位置已经对了
		nav._nsmaxMnavQueued = true;
		requestAnimationFrame(() => {
			nav._nsmaxMnavQueued = false;
			nsmaxTry("nsmaxRestoreMobileNav", () => nsmaxRestoreMobileNav(nav));
		});
	}
	function nsmaxRestoreMobileNav(nav) {
		const width = nav.clientWidth;
		if (!width) return;
		nav._nsmaxMnavRestored = true;
		try {
			const saved = Number(sessionStorage.getItem("nsmax:mnav-scroll"));
			if (Number.isFinite(saved) && saved > 0) nav.scrollLeft = saved;
		} catch {}
		const link = nav.querySelector("a[aria-current=page]");
		if (!link || nav.scrollWidth <= width) return;
		const navRect = nav.getBoundingClientRect();
		const linkRect = link.getBoundingClientRect();
		if (linkRect.left < navRect.left + 8 || linkRect.right > navRect.right - 28) {
			nav.scrollLeft = Math.max(0, nav.scrollLeft + (linkRect.left - navRect.left) - (navRect.width - linkRect.width) / 2);
		}
	}
	const NSMAX_CODE_LANG_NAMES = { js: "JavaScript", javascript: "JavaScript", ts: "TypeScript", typescript: "TypeScript", py: "Python", python: "Python", sh: "Shell", shell: "Shell", bash: "Bash", zsh: "Zsh", console: "Shell", powershell: "PowerShell", ps1: "PowerShell", json: "JSON", yaml: "YAML", yml: "YAML", toml: "TOML", ini: "INI", xml: "XML", html: "HTML", css: "CSS", sql: "SQL", go: "Go", golang: "Go", rust: "Rust", rs: "Rust", java: "Java", kotlin: "Kotlin", c: "C", cpp: "C++", "c++": "C++", csharp: "C#", cs: "C#", php: "PHP", ruby: "Ruby", rb: "Ruby", lua: "Lua", nginx: "Nginx", dockerfile: "Dockerfile", docker: "Dockerfile", diff: "Diff", markdown: "Markdown", md: "Markdown", plaintext: "文本", text: "文本", txt: "文本" };
	function nsmaxCodeLanguage(pre) {
		const code = pre.querySelector(":scope > code") || pre;
		for (const name of code.classList) {
			const match = /^(?:language|lang)-(.+)$/.exec(name);
			if (!match) continue;
			const key = match[1].toLowerCase();
			return NSMAX_CODE_LANG_NAMES[key] || (key.length <= 16 ? key : "代码");
		}
		return "代码";
	}
	// 「复制」按钮会不会加、站点的复制按钮上次是不是「一直显示」（内容增强看到站点的按钮时记在本机：nsmax:copy-always；
	// 还没见过时按站点的默认「一直显示」）
	function nsmaxEarlyCopyState() {
		let enabled = false;
		let always = true;
		try {
			const options = GM_getValue$1(SETTINGS_KEY, {})?.["reading-content"] || {};
			enabled = options.enabled !== false && options.copyCode !== false;
			always = localStorage.getItem("nsmax:copy-always") !== "0";
		} catch {}
		return { enabled, always };
	}
	var nsmaxEssenceMenus = new WeakMap();
	function nsmaxUpdateNavEssence() {
		// 手机版顶栏的 ul.nav-menu 是 ≡ / 标志 / 搜索 / 深浅色那一排，版块在 header > ul.mobile-nav：「精华」加进版块那一排
		const navMenus = [];
		nsmaxQueryEach(["ul.nav-menu", "header > ul.mobile-nav"], (menu) => { if (!navMenus.includes(menu) && !menu.querySelector(":scope > #toggle-left-panel")) navMenus.push(menu); });
		const menuSig = (menu) => `${menu.childElementCount}|${menu.lastElementChild?.className || ""}|${menu.querySelector(":scope > li:not([data-nsmax-own-hide]) a[href*='/categories/promotion']") ? 1 : 0}|${menu.querySelector(":scope > li.nsmax-essence-tab-item") ? 1 : 0}`;
		for (const navMenu of navMenus) {
			if (nsmaxEssenceMenus.get(navMenu) === menuSig(navMenu)) continue;
			for (const item of navMenu.querySelectorAll(":scope > li")) {
				const a = item.querySelector("a");
				if (!a) continue;
				if (a.textContent.includes("推广") || (a.getAttribute("href") || "").includes("/categories/promotion")) {
					nsmaxHideEl(item);
					nsmaxSetAttr(item, "data-nsmax-own-hide");
				}
			}
			// 「精华」挪到列表工具条（「抽奖」旁边，见 nsmaxKindTabs，2026-10-18）：以前加在顶栏的拿掉
			navMenu.querySelector(":scope > li.nsmax-essence-tab-item")?.remove();
			// NQ（NodeQuality 测机）入口排在最后
			let nqLi = navMenu.querySelector(":scope > li.nsmax-nq-tab-item");
			if (!nqLi) {
				nqLi = document.createElement("li");
				nqLi.className = "nsmax-nq-tab-item";
				nqLi.append(nsmaxNqLink("nsmax-nq-tab"));
			}
			if (nqLi.parentElement !== navMenu || nqLi.nextElementSibling) navMenu.append(nqLi);
			nsmaxEssenceMenus.set(navMenu, menuSig(navMenu));
		}
	}
	// 等级徽章：NodeSeek 只有 Lv1–Lv6。凡是只写着等级的小标签都打上 data-nsmax-level=N（主题按等级配色、配徽记），
	// 文字统一成 sb.sb 的「Lv.N」；Lv6 另外保留 data-nsmax-lv6（旧规则与外部样式在用）
	function nsmaxApplyLevel(el, level) {
		// NodeSeek 有 Lv 0（鸡腿不到 100）：以前一律从 1 起，个人主页名字旁写 Lv.1、下面统计格和等级条写 Lv.0，自相矛盾（2026-11-08 真站截图）
		const raw = level === null || level === undefined || level === "" ? NaN : Number(level);
		const n = Number.isFinite(raw) ? Math.max(0, Math.min(6, Math.floor(raw))) : 1;
		nsmaxSetAttr(el, "data-nsmax-level", String(n));
		if (n === 6) nsmaxSetAttr(el, "data-nsmax-lv6", "true");
		else nsmaxDropAttr(el, "data-nsmax-lv6");
		nsmaxSetText(el, `Lv.${n}`);
	}
	// 活跃度标签（2026-10-31，融合「NodeSeek 用户发帖与评论频率」v1.1.0，MIT）：主题数、回帖数按注册天数折成日均，
	// 按「主题 + 回帖」的日均分七档，名字后面只标两头（潜水、话痨及以上）和新号；个人主页统计格、悬停资料卡、帖子作者栏都用这一份。
	// 档位：潜水 <0.1（十天不到一次）· 佛系 0.1～0.5 · 正常 0.5～3 · 活跃 3～10 · 话痨 10～25 · 肝帝 25～50 ·
	// 人机 ≥50（天天每 20 分钟一条，挂机脚本的节奏）。注册不满 30 天的标「新号」，日均到话痨以上时改标档位
	var NSMAX_ACTIVITY_TIERS = [
		[50, "人机", "bot", "日均 50 条以上，天天每 20 分钟一条，像挂机脚本"],
		[25, "肝帝", "hot", "日均 25～50 条，几乎整天泡在论坛"],
		[10, "话痨", "warm", "日均 10～25 条，回帖很勤"],
		[3, "活跃", "active", "日均 3～10 条，常来常往"],
		[0.5, "正常", "normal", "日均 0.5～3 条，正常参与"],
		[0.1, "佛系", "calm", "日均 0.1～0.5 条，偶尔说两句"],
		[0, "潜水", "quiet", "日均不到 0.1 条，十天不到一次，基本只看不说"]
	];
	var nsmaxActivityEnabled;
	function nsmaxActivityOn() {
		if (nsmaxActivityEnabled === undefined) {
			try { nsmaxActivityEnabled = GM_getValue$1(SETTINGS_KEY, {})?.["sb-activity-tags"]?.enabled !== false; } catch { nsmaxActivityEnabled = true; }
		}
		return nsmaxActivityEnabled;
	}
	function nsmaxRateText(rate) {
		return rate > 0 && rate < 0.01 ? "<0.01" : rate.toFixed(2);
	}
	// info：{ nPost, nComment, days 或 created_at }。缺数字时返回 null（不猜）
	function nsmaxActivity(info) {
		if (!info) return null;
		const num = (value) => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? NaN : Number(value);
		const created = Date.parse(info.created_at || "");
		let days = num(info.days);
		if (!Number.isFinite(days) && Number.isFinite(created)) days = Math.floor((Date.now() - created) / 864e5);
		const posts = num(info.nPost), comments = num(info.nComment);
		if (!Number.isFinite(days) || !Number.isFinite(posts) || !Number.isFinite(comments) || days < 0) return null;
		const span = Math.max(1, days);
		const postRate = posts / span, commentRate = comments / span, rate = postRate + commentRate;
		const [, name, tone, hint] = NSMAX_ACTIVITY_TIERS.find(([min]) => rate >= min);
		const detail = `日均 ${nsmaxRateText(rate)} 条（主题 ${nsmaxRateText(postRate)} + 回帖 ${nsmaxRateText(commentRate)}），注册 ${days} 天`;
		// 2026-11-09 精简：只标两头。佛系、正常、活跃是大多数人，每个名字后面都挂一个没什么信息量，不再显示；
		// 「高产楼主 / 只发帖 / 只回帖」副标签也去掉。名字后面最多一个标签
		const tags = [];
		const loud = rate >= 10, quiet = rate < 0.1;
		if (days < 30) tags.push(loud ? { text: name, tone, tip: `注册不满 30 天。${hint}。${detail}` } : { text: "新号", tone: "new", tip: `注册不满 30 天，日均还不稳定。${detail}` });
		else if (loud || quiet) tags.push({ text: name, tone, tip: `${hint}。${detail}` });
		return { days, posts, comments, postRate, commentRate, rate, tags };
	}
	// 在 host 里放一组活跃度标签（class nsmax-activity-tag）；同样的内容不动 DOM。info 为 null 或功能关了时清掉
	function nsmaxRenderActivity(host, info, before = null) {
		if (!host) return;
		const activity = nsmaxActivityOn() ? nsmaxActivity(info) : null;
		const tags = activity?.tags || [];
		const existing = Array.from(host.querySelectorAll(":scope > .nsmax-activity-tag"));
		const signature = tags.map((tag) => tag.text + "|" + tag.tip).join("\n");
		if (existing.length === tags.length && existing.map((el) => el.textContent + "|" + el.title).join("\n") === signature) return activity;
		existing.forEach((el) => el.remove());
		for (const tag of tags) {
			const el = document.createElement("span");
			el.className = "nsmax-activity-tag";
			el.dataset.tone = tag.tone;
			el.textContent = tag.text;
			el.title = tag.tip;
			if (before && before.parentElement === host) host.insertBefore(el, before);
			else host.append(el);
		}
		return activity;
	}
	var activityTagsFeature = { id: "sb-activity-tags", defaults: { enabled: true }, mount() {} };
	// 站点头衔的英文名 → 中文显示名（2026-11-21 从 /api/account/getInfo 的 roles 里读到的 name / display_text）
	var NSMAX_ROLE_NAMES = { banned: "违规禁止", fraud: "骗子", suspend: "临时禁言", provider: "商家", admin: "管理" };
	var NSMAX_LEVEL_SELECTORS = [".role-tag", ".nspp-level", ".user-badge", ".badge", ".author-info > span", ".nsk-content-meta-info > span", ".nsmax-account-rank", ".nsmax-person-level", ".nsmax-space-vip"];
	function nsmaxMarkLevels(root) {
		const mark = (el) => {
			if (el.children.length) return;
			const cur = el.getAttribute("data-nsmax-level");
			const raw = el.textContent || "";
			if (cur !== null && raw === `Lv.${cur}`) return;
			const text = raw.replace(/\s+/g, "");
			const match = text.match(/^(?:Lv\.?|Level|等级)(\d)$/i);
			if (match) nsmaxApplyLevel(el, match[1]);
		};
		nsmaxQueryEach(NSMAX_LEVEL_SELECTORS, mark, root);
		if (root) return;
		for (const card of document.querySelectorAll(".hover-user-card")) for (const el of card.querySelectorAll("[class*='level']")) mark(el);
	}
	// 帖子的回复总数（标题栏右边、评论区标题、抽奖卡片里的「N 条回复」）。帖子页自己没有这个数（__config__.postData 只有总页数），
	// 以前在评论区文字里找第一个「N 条回复」：多页的帖子评论区标题写的是「全部回复 · 共 N 页」，找到的是楼中楼框底的「共 1 条回复」，
	// 标题栏就成了 1，抽奖卡片退回去数这一页的参与人（2026-10-19）。现在：
	// 1. 列表里看到过的，用列表上的回复数（记在本机，最多 1000 篇）；站点列表上的回复数就是最后一楼的楼号；
	// 2. 只有一页、或者就在最后一页（页面解析完）时，用这一页最大的楼号；
	// 3. 都没有、或者记下的数超过 10 分钟：后台打开最后一页看最大的楼号，拿到后把页面上这几处一起更新
	var NSMAX_REPLY_COUNTS_KEY = "nsmax:reply-counts";
	var nsmaxReplyCountsMap;
	function nsmaxReplyCounts() {
		if (nsmaxReplyCountsMap) return nsmaxReplyCountsMap;
		nsmaxReplyCountsMap = new Map();
		try {
			for (const [id, value] of Object.entries(JSON.parse(localStorage.getItem(NSMAX_REPLY_COUNTS_KEY) || "{}"))) if (Array.isArray(value) && Number.isFinite(value[0]) && Number.isFinite(value[1])) nsmaxReplyCountsMap.set(id, value);
		} catch {}
		return nsmaxReplyCountsMap;
	}
	var nsmaxReplyCountsSaving = 0;
	function nsmaxRememberReplyCount(id, count) {
		if (!id || !Number.isFinite(count) || count < 0) return;
		const map = nsmaxReplyCounts();
		const old = map.get(id);
		if (old && old[0] === count && Date.now() - old[1] < 60e3) return;
		map.delete(id);
		map.set(id, [count, Date.now()]);
		while (map.size > 1000) map.delete(map.keys().next().value);
		// 列表一页要记 50 篇：合在一起写一次
		if (!nsmaxReplyCountsSaving) nsmaxReplyCountsSaving = setTimeout(() => {
			nsmaxReplyCountsSaving = 0;
			try { localStorage.setItem(NSMAX_REPLY_COUNTS_KEY, JSON.stringify(Object.fromEntries(nsmaxReplyCounts()))); } catch {}
		}, 300);
	}
	// 列表上的回复数：<span title="699 comments" class="info-comments-count"><span title="700 comments">699</span></span>。
	// 每一行记下过就不再看（2026-10-23：以前每次扫描都把一页 95 行重新找一遍、解析一遍）
	var nsmaxReplyCountRows = new WeakSet();
	function nsmaxRememberListReplyCounts() {
		for (const item of document.querySelectorAll("ul.post-list > li.post-list-item")) {
			if (nsmaxReplyCountRows.has(item)) continue;
			const id = item.querySelector(".post-title a[href*='/post-']")?.getAttribute("href")?.match(/\/post-(\d+)/)?.[1];
			const box = item.querySelector(".info-comments-count");
			if (!id || !box) continue;
			const count = Number((box.getAttribute("title") || "").match(/^(\d+)\s*comments?/i)?.[1] ?? box.textContent.replace(/\D/g, ""));
			if (box.textContent.replace(/\D/g, "") === "" || !Number.isFinite(count)) continue;
			nsmaxRememberReplyCount(id, count);
			nsmaxReplyCountRows.add(item);
		}
	}
	var nsmaxReplyFetching = new Set();
	// 取最后一页失败的次数（按帖子）：失败后过一会儿再试，最多三次（2026-11-07：以前失败一次就记成「正在取」，整页都不再试，标题栏一直是「—」）
	var nsmaxReplyFetchFailures = new Map();
	// 这一帖有几页、现在是第几页。站点的 __config__ 写在页面最底下，画第一帧时还没读到；回复上面的页码条已经在了，最后一页的页码一定
	// 写在上面，先从那里认（2026-12-27：以前先当成只有一页，评论区标题先写「10 条回复」，读到 __config__ 再换成「共 5 页」）
	function nsmaxPostPages() {
		const data = unsafeWindow$1.__config__?.postData || {};
		let pages = Number(data.postPageCount) || 0;
		if (!pages) for (const item of document.querySelectorAll("#nsk-body-left .comment-container .nsk-pager .pager-pos")) pages = Math.max(pages, Number(item.textContent.match(/(\d+)\s*$/)?.[1]) || 0);
		return { pages: Math.max(1, pages), page: Number(data.postPage) || Number(location.pathname.match(/^\/post-\d+-(\d+)/)?.[1]) || 1 };
	}
	function nsmaxPostReplyCount() {
		const data = unsafeWindow$1.__config__?.postData || {};
		const id = String(data.postId || location.pathname.match(/^\/post-(\d+)/)?.[1] || "");
		if (!id) return null;
		const { pages, page } = nsmaxPostPages();
		const floors = Array.from(document.querySelectorAll("#nsk-body-left ul.comments li.content-item[id]"), (li) => Number(li.id)).filter(Number.isFinite);
		const here = floors.length ? Math.max(...floors) : 0;
		if (page >= pages && (document.readyState !== "loading" || Boolean(unsafeWindow$1.__config__?.postData))) {
			nsmaxRememberReplyCount(id, here);
			return here;
		}
		const cached = nsmaxReplyCounts().get(id);
		const failures = nsmaxReplyFetchFailures.get(id) || 0;
		// 不看「后台暂停」（2026-11-27）：这是正在看的帖子自己的回复数（只取一页），后台扫描被限流时也照取，没取到按上面的间隔再试
		if ((!cached || Date.now() - cached[1] > 10 * 60e3) && !nsmaxReplyFetching.has(id) && failures < 3 && page < pages) {
			nsmaxReplyFetching.add(id);
			let ok = false;
			// 等页面自己加载完再取（2026-10-24：不和正文图片抢网速）
			nsmaxPageLoaded().then(() => {
				nsmaxChargePage();
				return nsmaxFetch(`/post-${id}-${pages}`, { credentials: "same-origin", priority: "low" });
			}).then((response) => response.ok ? response.text() : "").then((html) => {
				if (!html) return;
				const doc = new DOMParser().parseFromString(html, "text/html");
				const last = Array.from(doc.querySelectorAll("ul.comments li.content-item[id]"), (li) => Number(li.id)).filter(Number.isFinite);
				if (!last.length) return;
				ok = true;
				nsmaxRememberReplyCount(id, Math.max(...last));
				nsmaxShowPostReplyCount();
			}).catch(() => {}).finally(() => {
				if (ok) {
					nsmaxReplyFetchFailures.delete(id);
					nsmaxReplyFetching.delete(id);
					return;
				}
				// 没取到（被拦、断网、页面改版）：隔 20s、40s 再试，下一轮整理时自动重发
				nsmaxReplyFetchFailures.set(id, failures + 1);
				setTimeout(() => {
					nsmaxReplyFetching.delete(id);
					nsmaxShowPostReplyCount();
				}, 20e3 * (failures + 1));
			});
		}
		return cached ? Math.max(cached[0], here) : null;
	}
	// 还不知道准确的回复数时的下限：前面每页都是满的，最后一页至少一层（显示成「151+」，比「—」有用）。
	// 最后一页还在解析时楼层一层层往上加，这时不写，解析完就有准确数
	function nsmaxPostReplyFloor() {
		const { pages, page } = nsmaxPostPages();
		if (page >= pages && document.readyState === "loading") return null;
		const floors = Array.from(document.querySelectorAll("#nsk-body-left ul.comments li.content-item[id]"), (li) => Number(li.id)).filter(Number.isFinite);
		const lower = Math.max(floors.length ? Math.max(...floors) : 0, pages > 1 ? (pages - 1) * nsmaxCommentsPerPage() + 1 : 0);
		return lower > 0 ? lower : null;
	}
	// 写标题栏的回复数。还不准时写下限（「41+」），多出来的「+」不占地方、伸到右边的留白里（design.css .nsmax-stat-more）：
	// 换成准确数（「43」）时左边的浏览数不挪，数字也一直和标题栏右边对齐（2026-12-27）
	function nsmaxSetReplyStat(stat, text) {
		if (!stat || stat.textContent.trim() === text) return;
		const more = text.endsWith("+");
		stat.textContent = more ? text.slice(0, -1) : text;
		if (!more) return;
		const plus = document.createElement("span");
		plus.className = "nsmax-stat-more";
		plus.textContent = "+";
		stat.append(plus);
	}
	// 把回复总数写到标题栏、评论区标题上（拿到最后一页的数以后也调一次）
	function nsmaxShowPostReplyCount() {
		const configViews = unsafeWindow$1.__config__?.postData?.views;
		if (configViews !== undefined && configViews !== null && Number.isFinite(Number(configViews))) {
			const viewsStat = document.querySelector("#nsk-body-left .nsk-post .nsmax-post-stats .nsmax-post-stat-item:first-child > span");
			const viewsText = String(Number(configViews));
			if (viewsStat && viewsStat.textContent !== viewsText) viewsStat.textContent = viewsText;
		}
		const count = nsmaxPostReplyCount();
		const stat = document.querySelector("#nsk-body-left .nsk-post .nsmax-post-stats .nsmax-post-stat-item:last-child > span");
		const heading = document.querySelector("#nsk-body-left .comment-container .nsmax-reply-title");
		if (count === null) {
			// 准确数还没拿到：标题栏先显示下限（「151+」），评论区标题和抽奖卡片只写准确数
			const lower = nsmaxPostReplyFloor();
			if (lower !== null && stat && /^(—|\d+\+)$/.test(stat.textContent)) nsmaxSetReplyStat(stat, `${lower}+`);
			return;
		}
		nsmaxSetReplyStat(stat, String(count));
		if (heading && heading.textContent !== `${count} 条回复`) heading.textContent = `${count} 条回复`;
	}
	function nsmaxDecoratePostDetail() {
		if (!/^\/post-\d+/.test(location.pathname)) return;

		// 0. 底部分页器移出评论卡片容器，直接落在页面底色上（所有页数均生效，即使没有 OP 主帖）
		const commentContainer = document.querySelector("#nsk-body-left .comment-container, .comment-container");
		if (commentContainer) {
			const bottomPager = commentContainer.querySelector(".post-bottom-pager, .nsk-pager:not(.post-top-pager):not(.pager-top)");
			if (bottomPager) {
				const pagerWrapper = bottomPager.closest(".comment-container > div") || bottomPager;
				// 外观（透明底、无框）由主题 CSS 的 .nsmax-detached-pager 负责，这里只打标记、只移动一次
				if (!pagerWrapper.classList.contains("nsmax-detached-pager")) pagerWrapper.classList.add("nsmax-detached-pager");
				if (pagerWrapper.parentElement === commentContainer) {
					commentContainer.after(pagerWrapper);
				}
			}
		}

		// 主帖：.nsk-post，没有时找楼号 0 的那层。id 以数字开头不能写成 #0（选择器不合法会直接抛错：站点出错页、帖子不存在时
		// 页面上没有 .nsk-post，走到这里整轮整理就断了，2026-10-20），用属性选择器
		const opPost = document.querySelector(".nsk-post") || document.querySelector('#nsk-body-left .content-item[id="0"]') || document.querySelector('.content-item[id="0"]');
		if (!opPost) return;

		// 1. 彻底隐藏 OP 主帖 #0 楼号
		for (const floor of opPost.querySelectorAll(".floor-link-wrapper, a.floor-link, [href='#0'], [href*='#0']")) {
			if (!floor.hasAttribute("hidden")) {
				floor.style.setProperty("display", "none", "important");
				floor.setAttribute("hidden", "");
			}
		}

		// 2. 标题栏右侧浏览量与回复数统计 (👁️ 浏览量  💬 回复数)，对齐 sb.sb
		const postTitle = opPost.querySelector(".post-title") || document.querySelector(".nsk-post .post-title");
		if (postTitle) {
			let stats = postTitle.querySelector(".nsmax-post-stats");
			if (!stats || !stats.querySelector(".nsmax-post-stat-item")) {
				if (!stats) {
					stats = document.createElement("div");
					stats.className = "nsmax-post-stats";
					postTitle.append(stats);
				}
				// 浏览数用站点给的 __config__.postData.views（以前还会拿页面上第一个 .info-views、在全文里找「N 浏览」，都可能是别的数）
				let views = "";
				const configViews = unsafeWindow$1.__config__?.postData?.views;
				if (configViews !== undefined && configViews !== null && Number.isFinite(Number(configViews))) views = String(Number(configViews));
				const viewsEl = views ? null : postTitle.querySelector(".views, [title*='views'], [title*='浏览']");
				if (viewsEl) views = viewsEl.textContent.replace(/[^\d.,kKwW万千]/g, "").trim();
				if (!views) views = "—";

				// 回复总数见 nsmaxPostReplyCount
				const replyCount = nsmaxPostReplyCount();
				const replyFloor = replyCount === null ? nsmaxPostReplyFloor() : null;
				const replies = replyCount !== null ? String(replyCount) : replyFloor !== null ? `${replyFloor}+` : "—";

				stats.innerHTML = `
				<span class="nsmax-post-stat-item" title="浏览量">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
					<span>${views}</span>
				</span>
				<span class="nsmax-post-stat-item" title="回复数">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
					<span>${replies}</span>
				</span>
			`;
				for (const oldViews of postTitle.querySelectorAll(".views, [title*='views'], [title*='浏览'], span")) {
					if (oldViews.closest(".nsmax-post-stats")) continue;
					if (oldViews.tagName === "SPAN" && !oldViews.matches(".views, [title*='views'], [title*='浏览']") && !Array.from(oldViews.children).some((child) => child.localName === "svg" && !child.classList.contains("meta-icon"))) continue;
					oldViews.style.setProperty("display", "none", "important");
				}
				if (stats.parentElement !== postTitle) postTitle.append(stats);
			} else {
				nsmaxShowPostReplyCount();
			}
		}

		// 3. 在 OP 楼主信息右侧添加小字操作栏（引用、回复、举报）
		const metaInfo = opPost.querySelector(".nsk-content-meta-info") || opPost.querySelector(".author-info")?.parentElement;
		if (metaInfo && !metaInfo.querySelector(".nsmax-op-actions")) {
			const actions = document.createElement("div");
			actions.className = "nsmax-op-actions";
			actions.innerHTML = `
				<a class="nsmax-op-action nsmax-op-quote" role="button" title="引用正文">引用</a>
				<a class="nsmax-op-action nsmax-op-reply" role="button" title="回复本帖">回复</a>
				<a class="nsmax-op-action nsmax-op-report" role="button" title="举报本帖">举报</a>
			`;

			const getEditor = () => {
				const editor = document.querySelector(".md-editor");
				const cm = editor?.querySelector(".CodeMirror")?.CodeMirror;
				const input = editor?.querySelector("textarea:not(.CodeMirror textarea)");
				const submit = editor?.querySelector("button.submit, button[type=submit], .submit-row button, .topic-select button");
				return { editor, cm, input, submit };
			};

			// 三个都先把前面点别的楼层「回复」留下、还没写字的「@某某 #楼号」去掉：这次对的是楼主
			actions.querySelector(".nsmax-op-quote").addEventListener("click", nsmaxAsReply(() => {
				nsmaxComposer?.restore(true, true);
				const nativeQuote = opPost.querySelector(".comment-menu [title='引用'], .comment-menu [data-nsmax-compact-action][title='引用']");
				if (nativeQuote) {
					nativeQuote.click();
				} else {
					const postBody = nsmaxPostText(opPost.querySelector("article.post-content, .post-content")).trim();
					const quoteText = postBody ? `> ${postBody.slice(0, 300).split("\n").join("\n> ")}\n\n` : "";
					const { editor, cm, input } = getEditor();
					if (cm) {
						const cur = cm.getValue();
						cm.setValue(cur ? `${cur}\n\n${quoteText}` : quoteText);
						cm.refresh();
					} else if (input) {
						const cur = input.value || "";
						input.value = cur ? `${cur}\n\n${quoteText}` : quoteText;
						input.dispatchEvent(new Event("input", { bubbles: true }));
					}
				}
				// 引用的内容已经在编辑器里：去最后一页最下面的回复框（还不在最后一页时打开最后一页，内容带过去）
				nsmaxGoReplyEnd();
			}));

			actions.querySelector(".nsmax-op-reply").addEventListener("click", nsmaxAsReply(() => {
				nsmaxComposer?.restore(true);
				nsmaxGoReplyEnd();
			}));

			// 「举报」：在这一页的回复框里写上「@admin 」、光标放在后面，别的都不做（不自动发出去、不跳到别的页，2026-10-18）。
			// 已经写了别的内容时加在最前面
			actions.querySelector(".nsmax-op-report").addEventListener("click", nsmaxAsReply(() => {
				const md = getEditor().editor;
				if (!md) return;
				nsmaxComposer?.restore(true);
				const value = nsmaxEditorValue(md);
				// 开头是引用、列表、标题这些的另起一段：接在「@admin」后面它们就不成格式了（2026-12-29）
				if (!/(^|\s)@admin\b/.test(value)) nsmaxSetEditorValue(md, value.trim() ? `@admin ${/^\s*(?:[>#*+|\`-]|\d+[.)])/.test(value) ? "\n\n" : ""}${value}` : "@admin ");
				nsmaxFocusReplyBox();
			}));

			metaInfo.append(actions);
		}

		// 自己的主帖：NodeSeek 的「编辑」在主帖下方的按钮里（没有标题也没有图标，只剩一个色块）。sb.sb 把编辑放在楼主信息右侧的
		// 小字操作里（回复 编辑 …），这里照做：小字操作栏里补一个「编辑」，点它就是点原站的编辑按钮；补上以后原站那个按钮隐藏
		const opBar = metaInfo?.querySelector(".nsmax-op-actions");
		if (opBar) {
			const nativeEdit = opPost.querySelector(".content-item > .comment-menu > .menu-item[data-nsmax-action='edit']");
			let editLink = opBar.querySelector(".nsmax-op-edit");
			if (nativeEdit && !editLink) {
				editLink = document.createElement("a");
				editLink.className = "nsmax-op-action nsmax-op-edit";
				editLink.setAttribute("role", "button");
				editLink.title = "编辑本帖";
				editLink.textContent = "编辑";
				editLink.addEventListener("click", () => opPost.querySelector(".content-item > .comment-menu > .menu-item[data-nsmax-action='edit']")?.click());
				const reply = opBar.querySelector(".nsmax-op-reply");
				if (reply) reply.after(editLink);
				else opBar.append(editLink);
			} else if (!nativeEdit && editLink) editLink.remove();
			if (nativeEdit) nsmaxSetAttr(nativeEdit, "data-nsmax-op-moved");
			// 站点在楼主信息行里还留了一个纯文字「编辑」链接（和上面补的胶囊重复）：收起来，只保留胶囊里的那个
			if (editLink) for (const link of opPost.querySelectorAll(".content-info a, .nsk-content-meta-info a")) {
				if (link === editLink || link.classList.contains("nsmax-op-edit")) continue;
				if (/^编辑$/.test(link.textContent.trim())) nsmaxSetAttr(link, "data-nsmax-op-moved");
			}
			// 楼主那一行在真站上常比测试页长（「管理」这类头衔、「编辑于 N天前」、自己帖子多一个「编辑」胶囊）：手机经典布局下
			// 右边的胶囊只剩七八十像素宽，挤成两三行（2026-12-01 真站核对）。这种时候胶囊整排放到时间下面一行，和长日期的楼层一样
			const item = opBar.closest(".content-item");
			if (item) nsmaxFlag(item, "data-nsmax-op-long", !!metaInfo.querySelector(".date-updated") || opBar.children.length > 3);
		}

		// 4. 清理主帖底部 comment-menu 内的“引用”和“回复”
		const opMenu = opPost.querySelector(".comment-menu");
		if (opMenu) {
			for (const item of opMenu.querySelectorAll(".menu-item")) {
				const text = item.title || item.getAttribute("aria-label") || item.textContent || "";
				if (/引用|回复/.test(text)) item.remove();
			}
		}
	}
	// 一层楼自己写的字。脚本放进正文里的不算（2026-12-27）：图片没加载出来的说明（「重试」「原图」「链接」）、楼中楼的「回复 某某」、引用的标题栏、
	// 抽奖卡、代码块的「复制」。按关键词屏蔽、引用主帖时用
	function nsmaxPostText(content) {
		if (!content) return "";
		const added = ".nsmax-image-broken, .nsmax-fb-who, .nsmax-quote-head, .nsmax-lottery, [data-nspp-copy]";
		if (!content.querySelector(added)) return content.textContent;
		const walker = document.createTreeWalker(content, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (node) => node.nodeType === 1 ? node.matches(added) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP : NodeFilter.FILTER_ACCEPT });
		let text = "";
		while (walker.nextNode()) text += walker.currentNode.data;
		return text;
	}
	function nsmaxSetupMarkdownTabs() {
		// 分开查再去重（article.post-content 两段都命中，以前同一块正文要翻两遍）
		const postContainers = new Set();
		nsmaxQueryEach([".post-content", ".markdown-body", ".comment-content", "article"], (el) => postContainers.add(el));
		if (!postContainers.size) return;

		for (const container of postContainers) {
			// 不用 div:has(...)：每次扫描都要对正文里每个 div（终端一行就是一个 div）做一遍子元素匹配，太重。
			// 先找标签头元素，再取它的父元素作为分组。NodeSeek 自己的 .nsk-magic-tabs 由站点脚本处理，不碰。
			const tabGroups = new Set(container.querySelectorAll(".tabs, .tabset, .markdown-tabs, .tab-container, .tabs-container, [class*='tab-set'], [class*='tabs-component']"));
			for (const head of container.querySelectorAll(".tab-item, [class*='tab-nav'], ul.nav-tabs")) if (head.parentElement?.matches("div")) tabGroups.add(head.parentElement);
			for (const group of tabGroups) {
				if (group.hasAttribute("data-nsmax-tabs-ready") || group.closest(".xterm, .nsk-magic-tabs")) continue;
				group.setAttribute("data-nsmax-tabs-ready", "true");
				group.classList.add("nsmax-tabs-container");

				let tabHeaders = Array.from(group.querySelectorAll(":scope > .tabs-nav > *, :scope > .tab-nav > *, :scope > .tab-list > *, :scope > .tabs-header > *, :scope > ul > li, :scope > .nav-tabs > li, :scope > div:first-child > .tab-item, :scope > div:first-child > button, :scope > div:first-child > [role='tab']"));
				if (!tabHeaders.length) {
					const firstChild = group.firstElementChild;
					if (firstChild && firstChild.childElementCount > 1) {
						tabHeaders = Array.from(firstChild.children).filter(el => /tab/i.test(el.className) || el.tagName === "BUTTON" || el.tagName === "A" || el.tagName === "LI" || el.getAttribute("role") === "tab");
					}
				}
				if (!tabHeaders.length) {
					tabHeaders = Array.from(group.querySelectorAll("[role='tab'], .tab-item, .tab-btn, .tab-button, [data-tab]")).filter(el => el.closest(".tabs, .tabset, .nsmax-tabs-container") === group);
				}
				if (!tabHeaders.length) continue;

				const headerContainer = tabHeaders[0].parentElement;
				if (headerContainer && headerContainer !== group) {
					headerContainer.classList.add("nsmax-tabs-nav");
				}

				let panels = Array.from(group.querySelectorAll(":scope > .tab-content > *, :scope > .tabs-content > *, :scope > .tab-panels > *, :scope > .tab-pane, :scope > .tab-panel, :scope > [role='tabpanel']"));
				if (!panels.length) {
					panels = Array.from(group.children).filter(el => el !== headerContainer && !el.contains(tabHeaders[0]));
				}
				if (!panels.length) continue;

				let activeIndex = tabHeaders.findIndex(t => t.classList.contains("active") || t.classList.contains("is-active") || t.getAttribute("aria-selected") === "true");
				if (activeIndex < 0) activeIndex = 0;

				const activateTab = (index) => {
					tabHeaders.forEach((tab, i) => {
						const isActive = i === index;
						tab.classList.toggle("active", isActive);
						tab.classList.toggle("is-active", isActive);
						tab.setAttribute("aria-selected", String(isActive));
						if (tab.tagName === "BUTTON" || tab.tagName === "A") {
							tab.setAttribute("tabindex", isActive ? "0" : "-1");
						}
					});

					panels.forEach((panel, i) => {
						const isActive = i === index;
						panel.classList.toggle("active", isActive);
						panel.classList.toggle("is-active", isActive);
						if (isActive) {
							panel.removeAttribute("hidden");
							panel.style.removeProperty("display");
						} else {
							panel.setAttribute("hidden", "");
							panel.style.setProperty("display", "none", "important");
						}
					});
				};

				activateTab(activeIndex);

				(headerContainer || group).addEventListener("click", (e) => {
					if (!(e.target instanceof Element)) return;
					let clickedIndex = tabHeaders.findIndex(tab => tab === e.target || tab.contains(e.target));
					if (clickedIndex < 0) {
						const anchor = e.target.closest("a, button, [data-tab]");
						const panelId = anchor?.getAttribute("data-tab") || anchor?.getAttribute("href")?.replace(/^#/, "");
						if (panelId) clickedIndex = panels.findIndex(p => p.id === panelId);
					}
					if (clickedIndex >= 0) {
						e.preventDefault();
						e.stopPropagation();
						activateTab(clickedIndex);
					}
				});
			}
		}
	}
	// 我的关注 / 我的粉丝（/fans）：按 sb.sb /u/<id>/following/ 的成员列表重排。
	// 原站结构：.member-list > .fans-switcher（两个切换链接）+ .user-card-wrapper-container > .user-card-wrapper > .user-card
	// （.user-head 头像与名字 / 加入天数或签名，.user-stat 等级、鸡腿、星辰、主题帖、评论数、粉丝，.usercard-button-group 转账 / 取关 / 私信）。
	// 每张卡片里追加一块 sb.sb .member-row 版式（原有子元素用 CSS 收起），三个按钮挪进来，保留原站的点击逻辑；只在值变化时写 DOM。
	// 账簿（/credit）、星辰账簿（/stardust/list）、管理记录（/ruling）：这三页都是站点前端（Vue）画的一条条记录，翻页、加载更多时会接着画
	function nsmaxLedgerPage() {
		return /^\/(?:credit|ruling|stardust\/list)(?:\/|$)/.test(location.pathname);
	}
	// 站点（Vue）管着的文字：只改它的文字节点，不换节点——换掉以后站点下次更新写到的是已经摘掉的旧节点，页面上就停在老内容
	function nsmaxSetSiteText(el, text) {
		const node = el?.firstChild;
		if (node?.nodeType === 3 && el.childNodes.length === 1 && node.data !== text) node.data = text;
	}
	// 「2026/12/26 下午3:54:33」（站点用 toLocaleString 写的）改成和别处一样的「2026-12-26 15:54」，秒数放在悬停提示里
	function nsmaxLedgerTime(el) {
		const match = /^\s*(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})[ ,]\s*(凌晨|早上|上午|中午|下午|晚上)?\s*(\d{1,2}):(\d{2}):(\d{2})\s*$/.exec(el?.textContent || "");
		if (!match) return;
		const [, year, month, day, half, hour, minute, second] = match;
		const pad = (n) => String(n).padStart(2, "0");
		let h = Number(hour);
		if (/下午|晚上/.test(half || "") && h < 12) h += 12;
		else if (/凌晨|早上|上午/.test(half || "") && h === 12) h = 0;
		const text = `${year}-${pad(month)}-${pad(day)} ${pad(h)}:${minute}`;
		nsmaxSetAttr(el, "title", `${text}:${second}`);
		nsmaxSetSiteText(el, text);
	}
	// 账簿：鸡腿变动按正负上色（sb.sb .points-ledger .num.plus / .minus）；翻页时原站复用同一批单元格，只在值变化时写
	function nsmaxPrepareCredit() {
		if (!nsmaxLedgerPage()) return;
		for (const td of document.querySelectorAll(".credit-table table > tbody > tr > td:first-child")) {
			const n = Number(td.textContent.trim().replace(/^\+/, ""));
			nsmaxFlag(td, "data-nsmax-num", Number.isFinite(n) && n !== 0, n > 0 ? "plus" : "minus");
		}
		for (const td of document.querySelectorAll(":is(.credit-table, .ruling-log) table > tbody > tr > td:last-child, .stardust-card .created-time")) nsmaxLedgerTime(td);
		nsmaxPrepareStardust();
	}
	// 星辰账簿（2026-12-26）：站点只给了英文标题「Stardust Record」和一堆带逗号的英文编号。照鸡腿账簿排：标题、编号写成中文，
	// 每条左边是「谁 → 谁」和种类、下面是编号和时间，右边是变动和余额。编号、种类点了是按它筛选（站点自己的功能），节点不动
	function nsmaxPrepareStardust() {
		const list = document.querySelector("#nsk-body-left .stardust-list");
		if (!list) return;
		nsmaxSetAttr(list.parentElement, "data-nsmax-stardust");
		const title = list.parentElement.querySelector(":scope > h1");
		const name = title && Array.from(title.childNodes).find((node) => node.nodeType === 3 && node.data.trim());
		if (name && name.data.trim() === "Stardust Record") name.data = "星辰账簿";
		for (const [selector, label, tip] of [[".id", "编号", "这条记录的编号"], [".ref-id", "关联", "关联编号"], [".comment-id", "评论", "评论的编号"]]) {
			for (const el of list.querySelectorAll(`.stardust-meta > ${selector}`)) {
				const id = /^\s*(?:Ref |Comment )?ID:\s*(\S+)\s*,?\s*$/.exec(el.textContent)?.[1];
				if (!id) continue;
				nsmaxSetSiteText(el, `${label} ${id}`);
				nsmaxSetAttr(el, "title", tip);
			}
		}
		for (const el of list.querySelectorAll(".stardust-card .change")) {
			const n = Number(el.textContent.trim());
			nsmaxFlag(el, "data-nsmax-num", Number.isFinite(n) && n !== 0, n > 0 ? "plus" : "minus");
		}
	}
	var nsmaxCreditWatching = false;
	function nsmaxWatchCredit(ctx) {
		if (nsmaxCreditWatching || !nsmaxLedgerPage() || !document.body) return;
		nsmaxCreditWatching = true;
		let observer;
		const run = () => {
			nsmaxTry("nsmaxPrepareCredit", nsmaxPrepareCredit);
			observer?.takeRecords();
		};
		observer = new MutationObserver((records) => {
			if (!records.some((record) => {
				const el = record.target instanceof Element ? record.target : record.target?.parentElement;
				return !!el?.closest(".credit-table, .ruling-log, #nsk-body-left");
			})) return;
			run();
		});
		observer.observe(document.body, { childList: true, subtree: true, characterData: true });
		ctx.signal.addEventListener("abort", () => { observer.disconnect(); nsmaxCreditWatching = false; }, { once: true });
		run();
	}
	// 设置页（/setting）按 sb.sb「个人资料」页：卡片标题用当前分页名；英文字段名改成中文并补一行说明；
	// 存储位置 Local / Remote 改成「仅本机 / 同步到账号」；和卡片标题重复的分页小标题隐藏；只放了按钮的一行标成操作行。只在值不同时才写 DOM
	var NSMAX_SETTING_FIELDS = {
		Bio: ["简介", "一句话介绍自己"],
		签名: ["签名", "显示在你的帖子和回复正文下方，支持 Markdown"],
		Readme: ["主页介绍", "显示在你的个人主页，支持 Markdown"],
		"自定义style": ["自定义样式", "填 CSS，用来改论坛的外观"]
	};
	// 设置页里的英文占位文字、大小写不对的小标题；和卡片标题说的是同一件事的小标题不再显示（卡片标题就是当前分页名）
	var NSMAX_SETTING_PLACEHOLDERS = { Email: "邮箱地址", "Validation Code": "邮件里的验证码", "Verification Code": "邮件里的验证码", "自定义css": "CSS 代码" };
	var NSMAX_SETTING_SAME = { "自定义首页版块": "首页版块", "双因素认证": "双因素验证" };
	// 登录、邮箱 / 短信验证登录、注册页按 sb.sb 登录页（.auth-split）排：左边黄底品牌区（站名、站标、说明），右边「登录 / 注册」标签 + 表单。
	// 表单是站点的 Vue 应用渲染的，不动它里面的节点；品牌区和标签插在 Vue 挂载容器外面那一层（登录页 #nsk-body-left-block、注册页 #nsk-frame-block、
	// 短信登录页 #nsk-body-left），只在缺少时插入。说明文字只写页面上本来就有的信息。
	var NSMAX_AUTH_PAGES = {
		"/signIn.html": ["signIn", "登录说明", ["用户名或注册邮箱都可以登录。", "也可以用邮箱或短信动态验证码登录。", "使用公共设备后请退出登录。"]],
		"/emailSignIn.html": ["signIn", "邮箱验证码登录", ["填写注册邮箱，点「发送验证码」，再填收到的验证码。", "想用用户名和密码登录，点上面的「登录」。", "使用公共设备后请退出登录。"]],
		"/smsSignIn.html": ["signIn", "短信验证登录", ["按页面上的提示，用绑定的手机号发送短信完成验证。", "想用用户名和密码登录，点上面的「登录」。", "使用公共设备后请退出登录。"]],
		"/register.html": ["register", "注册说明", ["用户名 2–15 个字符，密码 6–18 个字符。", "用邮箱或手机号接收验证码。", "提交前请先阅读服务条款。"]]
	};
	function nsmaxAuthShell() {
		const own = (child) => !child.matches(".nsmax-auth-hero, .nsmax-auth-tabs, script, style");
		const block = document.querySelector("#nsk-body-left > #nsk-body-left-block");
		const blockApp = block && Array.from(block.children).find(own);
		if (blockApp) return [block, blockApp];
		const frame = document.querySelector("#nsk-frame > #nsk-frame-block");
		const frameApp = frame && Array.from(frame.children).find(own);
		if (frameApp?.querySelector("form")) return [frame, frameApp];
		const left = document.querySelector("#nsk-body-left");
		const form = left?.querySelector(":scope > form");
		return form ? [left, form] : [];
	}
	function nsmaxPrepareAuth() {
		const page = NSMAX_AUTH_PAGES[location.pathname];
		if (!page) return;
		const [shell, app] = nsmaxAuthShell();
		if (!shell) return;
		const [kind, title, notes] = page;
		nsmaxSetAttr(shell, "data-nsmax-auth-card", kind);
		nsmaxSetAttr(app, "data-nsmax-auth-app", "");
		let hero = shell.querySelector(":scope > .nsmax-auth-hero");
		if (!hero) {
			hero = document.createElement("aside");
			hero.className = "nsmax-auth-hero";
			const name = document.createElement("div");
			name.className = "nsmax-auth-hero-name";
			name.textContent = "NodeSeek";
			const art = document.createElement("div");
			art.className = "nsmax-auth-hero-art";
			const logo = document.createElement("span");
			logo.className = "nsmax-auth-hero-logo";
			logo.setAttribute("aria-hidden", "true");
			art.append(logo);
			const box = document.createElement("div");
			box.className = "nsmax-auth-hero-notes";
			const head = document.createElement("span");
			head.className = "nsmax-auth-hero-notes-title";
			head.textContent = title;
			const list = document.createElement("ul");
			for (const text of notes) {
				const item = document.createElement("li");
				item.textContent = text;
				list.append(item);
			}
			box.append(head, list);
			hero.append(name, art, box);
			shell.prepend(hero);
		}
		if (!shell.querySelector(":scope > .nsmax-auth-tabs")) {
			const tabs = document.createElement("nav");
			tabs.className = "nsmax-auth-tabs";
			tabs.setAttribute("aria-label", "登录或注册");
			for (const [label, href, key] of [["登录", "/signIn.html", "signIn"], ["注册", "/register.html", "register"]]) {
				const link = document.createElement("a");
				link.href = href;
				link.textContent = label;
				if (key === kind) link.setAttribute("aria-current", "page");
				tabs.append(link);
			}
			hero.after(tabs);
		}
		// 输入框后面紧跟「发送验证码」的一组排成一行；后面是提交按钮的不算，它本来就另起一行，排成两列只会让输入框短 8px
		for (const set of app.querySelectorAll("fieldset")) nsmaxFlag(set, "data-nsmax-auth-row", !!set.querySelector(":scope > input + button[type=button], :scope > input + span + button[type=button]"));
		nsmaxPasswordToggles(app);
	}
	// 登录 / 注册页密码框右侧的「显示 / 隐藏」：sb.sb 登录页在密码框里放了同款文字按钮（2026-10-21）。
	// 不动表单结构（站点样式里有 fieldset > input 这类直接子元素选择器），按钮挂在最近的 fieldset 上绝对定位，
	// 竖向位置按密码框自己的 offsetTop 算，窗口缩放 / 字体加载完再量一次。
	const nsmaxPasswordFields = new Map();
	// 以「top:0 时按钮落在哪儿」为原点自己量：fieldset 的 <legend> 会把绝对定位的包含块往下推，
	// 用 input.offsetTop 算会和实际差一个 legend 的高度（注册页两个密码框的量出来差 28px）
	const nsmaxPlacePasswordToggle = (input, toggle) => {
		const field = input.closest("fieldset") || input.parentElement;
		if (!field || !toggle.isConnected || !input.isConnected) return;
		toggle.style.top = "0px";
		const origin = toggle.getBoundingClientRect().top;
		const inputRect = input.getBoundingClientRect();
		toggle.style.top = `${Math.max(0, Math.round(inputRect.top + (inputRect.height - toggle.offsetHeight) / 2 - origin))}px`;
	};
	function nsmaxPasswordToggles(app) {
		for (const input of app.querySelectorAll('input[type="password"]')) {
			if (nsmaxPasswordFields.has(input)) continue;
			const field = input.closest("fieldset") || input.parentElement;
			if (!field) continue;
			const toggle = document.createElement("button");
			toggle.type = "button";
			toggle.className = "nsmax-password-toggle";
			toggle.textContent = "显示";
			toggle.setAttribute("aria-label", "显示密码");
			toggle.setAttribute("aria-pressed", "false");
			toggle.addEventListener("click", () => {
				const show = input.type === "password";
				input.type = show ? "text" : "password";
				toggle.textContent = show ? "隐藏" : "显示";
				toggle.setAttribute("aria-label", show ? "隐藏密码" : "显示密码");
				toggle.setAttribute("aria-pressed", String(show));
				input.focus({ preventScroll: true });
			});
			field.append(toggle);
			input.setAttribute("data-nsmax-password", "");
			nsmaxPasswordFields.set(input, toggle);
			nsmaxPlacePasswordToggle(input, toggle);
			requestAnimationFrame(() => nsmaxPlacePasswordToggle(input, toggle));
		}
		document.fonts?.ready?.then(() => {
			for (const [input, toggle] of nsmaxPasswordFields) nsmaxPlacePasswordToggle(input, toggle);
		}).catch(() => {});
	}
	window.addEventListener("resize", () => {
		for (const [input, toggle] of nsmaxPasswordFields) nsmaxPlacePasswordToggle(input, toggle);
	}, { passive: true });
	// 签到排行（/board）、管理记录（/ruling）是没有右栏的独立页面：照列表页补一个右栏（资料卡、今日热门、最近浏览），
	// 主栏和右栏一起放进 1600px 版心，左右和顶栏的站标、齿轮对齐。资料卡用页面配置里的当前用户信息拼出原生资料卡的结构，交给 nsmaxBuildAccountCard 排版
	// 个人主页也补（2026-10-24，照 sb.sb /u/…/：资料卡下面是主栏，右边资料卡、今日热门、最近浏览）
	function nsmaxSidePage(path = location.pathname) {
		return /^\/(?:board|ruling)(?:\/|$)|^\/space\/\d+/.test(path);
	}
	// 发帖页也有右栏（照 sb.sb /t/new/：表单 + 右边资料卡、今日热门、最近浏览，2026-10-18 第七批）
	function nsmaxNewPostPage(path = location.pathname) {
		return /^\/new-discussion(?:\/|$)/.test(path);
	}
	// 自己的资料（名字、头像、等级、鸡腿、星辰、主题帖、评论数）：站点只在有右栏的页面给资料卡，在那些页面上记一份；
	// 签到、管理记录、发帖这些脚本自己补右栏的页面先按记下的画（页面解析阶段站点配置还没出来），站点配置里有的数字再盖上去
	var NSMAX_ACCOUNT_KEY = "nsmax:account";
	function nsmaxStoredAccount() {
		try {
			const value = JSON.parse(localStorage.getItem(NSMAX_ACCOUNT_KEY) || "null");
			return value && typeof value === "object" ? value : {};
		} catch {
			return {};
		}
	}
	function nsmaxRememberAccount(data) {
		const clean = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined && value !== null && value !== "" && !Number.isNaN(value)));
		if (!Number.isSafeInteger(Number(clean.id))) return;
		const stored = nsmaxStoredAccount();
		const next = { ...(String(stored.id) === String(clean.id) ? stored : {}), ...clean };
		if (Object.keys(next).every((key) => next[key] === stored[key])) return;
		try { localStorage.setItem(NSMAX_ACCOUNT_KEY, JSON.stringify(next)); } catch {}
	}
	function nsmaxPrepareSidePage(early = false) {
		const newPost = nsmaxNewPostPage();
		if (!nsmaxSidePage() && !newPost) return;
		const existing = document.getElementById("nsk-right-panel-container");
		if (existing) {
			if (!early && existing.classList.contains("nsmax-side-panel") && !existing.hasAttribute("data-nsmax-side-refreshed")) {
				const config = unsafeWindow$1.__config__?.user;
				const stored = nsmaxStoredAccount();
				const id = Number(config?.member_id ?? stored.id);
				if (Number.isSafeInteger(id) && id > 0) {
					existing.setAttribute("data-nsmax-side-refreshed", "");
					nsmaxRefreshSideAccount(id);
				}
			}
			return;
		}
		const frame = document.querySelector("section#nsk-frame");
		if (!frame) return;
		let host;
		if (newPost) {
			host = document.getElementById("nsk-body");
			if (!host || document.getElementById("nsk-body-left")?.parentElement !== host) return;
		} else {
			if (frame.querySelector(":scope > #nsk-body")) return;
			nsmaxSetAttr(frame, "data-nsmax-side-page", "");
			host = frame;
		}
		const config = unsafeWindow$1.__config__?.user;
		const live = { id: config?.member_id, name: config?.member_name, rank: config?.rank, coin: config?.coin, stardust: config?.stardust, nPost: config?.nPost, nComment: config?.nComment };
		const stored = nsmaxStoredAccount();
		const user = { ...(live.id === undefined || String(stored.id) === String(live.id) ? stored : {}), ...Object.fromEntries(Object.entries(live).filter(([, value]) => value !== undefined && value !== null)) };
		const id = Number(user.id);
		const known = Number.isSafeInteger(id) && id > 0 && typeof user.name === "string" && !!user.name;
		// 页面解析阶段只在记过资料时先画（站点配置在页面最后才有）；没记过的等页面解析完再补
		if (early && !known) return;
		const side = document.createElement("div");
		side.id = "nsk-right-panel-container";
		nsmaxThemeRequire("side");
		side.className = "nsmax-side-panel";
		if (known) {
			const card = document.createElement("div");
			card.className = "user-card";
			const head = document.createElement("div");
			head.className = "user-head";
			const picture = document.createElement("a");
			picture.href = `/space/${id}`;
			const avatar = document.createElement("img");
			avatar.className = "avatar-normal";
			avatar.src = user.avatar || `/avatar/${id}.png`;
			avatar.alt = user.name;
			picture.append(avatar);
			const menu = document.createElement("div");
			menu.className = "menu";
			const name = document.createElement("a");
			name.className = "Username";
			name.href = `/space/${id}`;
			name.textContent = user.name;
			menu.append(name);
			head.append(picture, menu);
			const stats = document.createElement("div");
			stats.className = "user-stat";
			const number = (value) => Number.isFinite(Number(value)) && value !== null && value !== "" ? String(Number(value)) : "—";
			// 和站点自己的资料卡一样分两列，最后一格是「通知」链接：未读消息模块（notification-categories）认的就是这个结构，
			// 缺了它这几页的「我的通知」后面一直没有未读数（2026-12-26）
			const columns = [document.createElement("div"), document.createElement("div")];
			for (const column of columns) column.className = "stat-block";
			for (const [label, value] of [["等级", `Lv ${number(user.rank)}`], ["鸡腿", number(user.coin)], ["星辰", number(user.stardust)], ["主题帖", number(user.nPost)], ["评论数", number(user.nComment)]]) {
				const cell = document.createElement("div");
				const text = document.createElement("span");
				text.dataset.nsmaxStat = label;
				text.textContent = `${label} ${value}`;
				cell.append(text);
				columns[/^(?:主题帖|评论数)$/.test(label) ? 1 : 0].append(cell);
			}
			const notice = document.createElement("div");
			const noticeLink = document.createElement("a");
			noticeLink.href = "/notification";
			noticeLink.textContent = "通知";
			notice.append(noticeLink);
			columns[1].append(notice);
			stats.append(...columns);
			card.append(head, stats);
			const box = document.createElement("div");
			const post = document.createElement("a");
			post.className = "btn new-discussion";
			post.href = "/new-discussion";
			post.textContent = "发帖";
			box.append(post);
			side.append(card, box);
		}
		host.append(side);
		// 今日热门、最近浏览也在这里一起放好（有缓存按缓存画，没有画同样高的骨架），模块挂载后原地接管（2026-11-01）：
		// 以前这几页要等模块挂载才插进来，资料卡下面突然多出两块，整页一下子变长一截（发帖页、个人主页都能看到）
		if (location.hostname === "www.nodeseek.com") try {
			const hot = featureEnabled(hotRankings);
			if (hot.enabled && hot.sidebar) nsmaxEarlyHotPanel(side, hot);
		} catch (error) { nsmaxRecordError("early:side-hot", error); }
		try { nsmaxEarlyRecentPanel(side); } catch (error) { nsmaxRecordError("early:side-recent", error); }
		// 站点配置里没有主题帖、评论数（签到、管理记录、发帖页都没有）：页面解析完读一次自己的资料补上
		if (known && !early) {
			side.setAttribute("data-nsmax-side-refreshed", "");
			nsmaxRefreshSideAccount(id);
		}
	}
	function nsmaxRefreshSideAccount(id) {
		// 自己的个人主页上，主页资料卡已经在读同一个人的资料（nsmaxSpaceInfo）：共用那一次，不再多发一个请求
		const own = location.pathname.match(/^\/space\/(\d+)/)?.[1] === String(id);
		(own ? nsmaxSpaceInfo(String(id)).then((detail) => ({ detail })) : nsmaxFetch(`/api/account/getInfo/${id}`, { credentials: "same-origin" }).then((res) => res.json())).then((json) => {
			const data = json?.detail || json?.data;
			if (!data || json?.success === false) return;
			const values = { "等级": data.rank !== undefined ? `Lv ${data.rank}` : undefined, "鸡腿": data.coin, "星辰": data.stardust, "主题帖": data.nPost, "评论数": data.nComment };
			let changed = false;
			for (const span of document.querySelectorAll("#nsk-right-panel-container .user-card .user-stat [data-nsmax-stat]")) {
				const value = values[span.dataset.nsmaxStat];
				if (value === undefined || value === null) continue;
				const text = `${span.dataset.nsmaxStat} ${value}`;
				if (span.textContent !== text) { span.textContent = text; changed = true; }
			}
			nsmaxRememberAccount({ id, name: data.member_name, rank: data.rank, coin: data.coin, stardust: data.stardust, nPost: data.nPost, nComment: data.nComment });
			if (changed) nsmaxBuildAccountCard();
		}).catch(() => {});
	}
	function nsmaxPrepareSetting() {
		if (!/^\/setting(?:\/|$)/.test(location.pathname)) return;
		const right = document.querySelector("#user-setting-panel .selector-right-side");
		if (!right) return;
		const current = document.querySelector("#user-setting-panel .selector-left-side a.select-item.selected")?.textContent.trim() || "";
		nsmaxFlag(right, "data-nsmax-setting-title", !!current, current);
		for (const h2 of right.querySelectorAll("fieldset > h2")) {
			const key = h2.getAttribute("data-nsmax-field") || h2.textContent.trim();
			const entry = NSMAX_SETTING_FIELDS[key];
			if (!entry) continue;
			nsmaxSetAttr(h2, "data-nsmax-field", key);
			nsmaxSetText(h2, entry[0]);
			let hint = h2.nextElementSibling;
			if (!hint?.classList.contains("nsmax-setting-hint")) {
				hint = document.createElement("p");
				hint.className = "nsmax-setting-hint";
				h2.after(hint);
			}
			nsmaxSetText(hint, entry[1]);
		}
		for (const tip of right.querySelectorAll(".storage-tip")) {
			const raw = tip.getAttribute("data-nsmax-storage") || tip.textContent.trim();
			nsmaxSetAttr(tip, "data-nsmax-storage", raw);
			nsmaxSetText(tip, raw === "Local" ? "仅本机" : raw === "Remote" ? "同步到账号" : raw);
			nsmaxSetAttr(tip, "title", raw === "Local" ? "只保存在这个浏览器里" : raw === "Remote" ? "保存在账号上，换设备也生效" : raw);
		}
		for (const title of right.querySelectorAll(":scope > div > h2, :scope > form > h2, .twofa-title")) {
			const text = title.textContent.trim();
			nsmaxFlag(title, "data-nsmax-dup-title", !!current && (NSMAX_SETTING_SAME[text] || text) === current);
		}
		for (const title of right.querySelectorAll("h2")) if (title.textContent.trim() === "最近登录的ip地址") nsmaxSetSiteText(title, "最近登录的 IP 地址");
		for (const row of right.querySelectorAll("form > div")) nsmaxFlag(row, "data-nsmax-setting-actions", row.children.length > 0 && Array.from(row.children).every((child) => child.matches("button, .btn")));
		// 解除绑定这类收不回来的操作：站点写的是红底按钮，主题把它和「确定」画成了一样的墨色，标出来单独给红字
		for (const button of right.querySelectorAll("button.btn")) nsmaxFlag(button, "data-nsmax-danger", /^解除绑定/.test(button.textContent.trim()));
		for (const input of right.querySelectorAll("input[placeholder], textarea[placeholder]")) {
			const text = NSMAX_SETTING_PLACEHOLDERS[input.placeholder];
			if (text) input.placeholder = text;
		}
		// 最近登录：「8min ago」「2h 35min ago」改成中文
		for (const time of right.querySelectorAll(".ip-list > .ip-item > p")) nsmaxSetSiteText(time, nsmaxChineseAgo(time.textContent.trim()));
	}
	var nsmaxSettingWatching = false;
	function nsmaxWatchSetting(ctx) {
		if (nsmaxSettingWatching || !/^\/setting(?:\/|$)/.test(location.pathname) || !document.body) return;
		nsmaxSettingWatching = true;
		let observer;
		const run = () => {
			nsmaxTry("nsmaxPrepareSetting", nsmaxPrepareSetting);
			observer?.takeRecords();
		};
		observer = new MutationObserver((records) => {
			if (!records.some((record) => {
				const el = record.target instanceof Element ? record.target : record.target.parentElement;
				return el && !!el.closest("#user-setting-panel");
			})) return;
			run();
		});
		observer.observe(document.body, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["class"] });
		window.addEventListener("hashchange", run, { signal: ctx.signal });
		ctx.signal.addEventListener("abort", () => { observer.disconnect(); nsmaxSettingWatching = false; }, { once: true });
		run();
	}
	// 关注 / 粉丝页第一帧：数据是站点前端画的（先是一张转圈 gif + 英文 Loading，整块换掉）。
	// 照列表骨架放 4 行占位（头像圆 + 两行灰条），比一张大空卡片中间一个小转圈好看，数据到了自然消失
	// 2026-11-21 在用户 Chrome 里逐帧记录：站点先把 #fans-mount（连骨架）换成空的列表（标签栏 + 空的 .user-card-wrapper-container），
	// 约 0.3 秒后卡片才进来，中间一段主栏只剩标签栏。空档里在空列表后面接着放骨架（.nsmax-fans-hold），卡片一来同一轮撤掉；
	// 真的没有人（列表一直空着）时最多留 2.5 秒
	var nsmaxFansHoldSince = new WeakMap();
	function nsmaxFansHold() {
		if (location.pathname !== "/fans") return;
		const box = document.querySelector("#nsk-frame .member-list > .user-card-wrapper-container");
		const hold = document.querySelector("#nsk-frame .member-list > .nsmax-fans-hold");
		// 没登录时下面是「登录后才能查看」的卡片，不会再有人进来，不用占位
		if (!box || box.childElementCount || box.parentElement.querySelector(":scope > .nsmax-guest-empty")) {
			hold?.remove();
			if (box) nsmaxFansHoldSince.delete(box);
			return;
		}
		if (!nsmaxFansHoldSince.has(box)) {
			nsmaxFansHoldSince.set(box, Date.now());
			setTimeout(() => { if (!box.childElementCount) box.parentElement?.querySelector(":scope > .nsmax-fans-hold")?.remove(); }, 2500);
		} else if (Date.now() - nsmaxFansHoldSince.get(box) >= 2500) {
			hold?.remove();
			return;
		}
		if (hold) return;
		const el = document.createElement("div");
		el.className = "nsmax-fans-hold";
		el.setAttribute("aria-hidden", "true");
		box.after(el);
		nsmaxFansSkeleton(el);
	}
	function nsmaxFansSkeleton(target) {
		const mount = target || document.querySelector("#nsk-frame #fans-mount");
		if (!mount || mount.querySelector(":scope > .nsmax-fans-skeleton")) return;
		if (!target && !mount.querySelector(":scope > .loading-img, :scope > span")) return;
		const list = document.createElement("div");
		list.className = "nsmax-fans-skeleton";
		for (let i = 0; i < 6; i++) {
			const row = document.createElement("div");
			row.className = "nsmax-fans-skeleton-row";
			const avatar = document.createElement("span");
			avatar.className = "nsmax-skeleton-line nsmax-fans-skeleton-avatar";
			const body = document.createElement("span");
			body.className = "nsmax-fans-skeleton-body";
			const line = document.createElement("span");
			line.className = "nsmax-skeleton-line";
			const short = document.createElement("span");
			short.className = "nsmax-skeleton-line nsmax-fans-skeleton-short";
			body.append(line, short);
			row.append(avatar, body);
			list.append(row);
		}
		mount.replaceChildren(list);
	}
	// 个人主页第一帧（2026-11-01 反馈：打开别人的主页先闪一下 loading 再出内容）：站点只给 #user-space-mount（一张转圈 gif + 英文 Loading），
	// 拿到资料后整块换成 .nsk-container。照换上来以后的样子放骨架——资料卡（头像、名字、九格统计、等级条）和下面的标签 + 列表，
	// 同样的卡片、同样的高度，内容到了直接接上，不再是左上角一个小图加一行 Loading
	// 2026-11-21（Yiheng：从首页点「我的收藏 / 我的回帖 / 我的主题」进去闪一下）：在用户 Chrome 里逐帧记录，站点先把 #user-space-mount
	// （连同骨架）整块拿掉，过了约 0.5 秒才放上 .nsk-container，中间主栏是空的——第一帧往往正好画在这段空白里，
	// 看到的是「空白 → 整页内容一下子出来」。这段空档里在 #nsk-frame 里放一个同样的骨架（.nsmax-space-hold），内容一到就在同一轮里撤掉
	function nsmaxSpaceHold() {
		const frame = document.querySelector("#nsk-frame");
		if (!frame || !/^\/space\/\d+/.test(location.pathname)) return;
		const hold = frame.querySelector(":scope > .nsmax-space-hold");
		const content = frame.querySelector(":scope > .nsk-container, :scope > #user-space-mount");
		if (content) { hold?.remove(); return; }
		if (hold || document.documentElement.getAttribute("data-nsmax-page") !== "space") return;
		const el = document.createElement("div");
		el.className = "nsmax-space-hold";
		frame.prepend(el);
		nsmaxSpaceSkeleton(el);
	}
	function nsmaxSpaceSkeleton(target) {
		const mount = target || document.querySelector("#nsk-frame #user-space-mount");
		if (!mount || mount.querySelector(":scope > .nsmax-space-skeleton, .head-container")) return;
		const line = (className = "") => {
			const el = document.createElement("span");
			el.className = "nsmax-skeleton-line" + (className ? " " + className : "");
			return el;
		};
		const box = (className, ...children) => {
			const el = document.createElement("div");
			el.className = className;
			el.append(...children);
			return el;
		};
		const grid = box("nsmax-space-skel-stats");
		for (let i = 0; i < 9; i++) grid.append(box("nsmax-space-skel-stat", line("nsmax-space-skel-label"), line("nsmax-space-skel-value")));
		const head = box("nsmax-space-skel-head",
			box("nsmax-space-skel-top", line("nsmax-space-skel-avatar"), box("nsmax-space-skel-id", line("nsmax-space-skel-name"), line("nsmax-space-skel-meta"))),
			grid,
			line("nsmax-space-skel-bar"));
		const list = box("nsmax-space-skel-list", box("nsmax-space-skel-tabs", line(), line()));
		for (const width of ["62%", "48%", "70%", "55%", "40%", "66%"]) {
			const row = box("nsmax-space-skel-row", line());
			row.firstChild.style.width = width;
			list.append(row);
		}
		const skeleton = box("nsmax-space-skeleton", head, list);
		skeleton.setAttribute("aria-hidden", "true");
		mount.prepend(skeleton);
	}
	// 查找用户的标题栏：站点只有一个居中的 30px「查找用户🔍」大标题，想换个词还得改地址栏。换成和关注页标签栏一样的卡片：
	// 左边「查找用户」，右边一个搜索框（回车或点「搜索」跳到 /member?q=新词），站点的大标题藏掉（2026-11-08 Yiheng：「太丑了，重新优化」）
	function nsmaxFindUserBar() {
		if (!nsmaxIsFindUser()) return;
		const list = document.querySelector("#nsk-frame .member-list");
		const heading = list?.querySelector(":scope > h1");
		if (!list || !heading || list.querySelector(":scope > .nsmax-find-user")) return;
		const bar = document.createElement("form");
		bar.className = "nsmax-find-user";
		bar.setAttribute("role", "search");
		const title = document.createElement("span");
		title.className = "nsmax-find-user-title";
		title.textContent = "查找用户";
		const input = document.createElement("input");
		input.type = "search";
		input.name = "q";
		input.className = "nsmax-find-user-input";
		input.placeholder = "输入用户名的一部分";
		input.setAttribute("aria-label", "用户名");
		input.autocomplete = "off";
		input.value = new URLSearchParams(location.search).get("q") || "";
		// 搜索框和顶栏的「搜索关键词」一个样子：8px 圆角、细线框、右边一个放大镜（2026-11-09 Yiheng：白框 + 白底「搜索」按钮在深色下怪）
		const field = document.createElement("span");
		field.className = "nsmax-find-user-field";
		const submit = document.createElement("button");
		submit.type = "submit";
		submit.className = "nsmax-find-user-submit";
		submit.setAttribute("aria-label", "搜索");
		submit.title = "搜索";
		submit.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg>';
		field.append(input, submit);
		bar.append(title, field);
		bar.addEventListener("submit", (event) => {
			event.preventDefault();
			const q = input.value.trim();
			if (q) location.assign(`/member?q=${encodeURIComponent(q)}`);
			else input.focus();
		});
		heading.setAttribute("data-nsmax-find-heading", "");
		heading.after(bar);
	}
	function nsmaxPrepareFans() {
		if (!nsmaxIsMemberList()) return;
		nsmaxFansSkeleton();
		nsmaxFindUserBar();
		// 「取关」：站点给这个按钮写了行内的 background-color: gray !important（压过所有样式表），灰底灰字很怪；
		// 去掉这条行内样式，按 sb.sb 的细线按钮排（悬停时浅红，提示是取消关注）
		// 2026-11-08：「关注」在深色下是站点的亮蓝实心按钮，旁边私信、转账是细线按钮，很扎眼（Yiheng 截图）。三个按钮一律去掉站点
		// 写在行内的底色 / 字色 / 边框色，统一按 sb.sb 的细线按钮排；「关注」只在悬停时变黄
		for (const btn of document.querySelectorAll(":is(.nsmax-member-actions, .usercard-button-group) > .btn")) {
			// 站点真实写法（2026-11-08 在 Yiheng 的 Chrome 里取的）：关注是 style="background-color: rgb(0, 157, 255) !important;"，
			// 行内 !important 压过所有样式表，只能把这条行内样式拿掉。点了关注 / 取关以后站点会重画字和行内样式，见 nsmaxWatchFans
			const label = btn.textContent.trim();
			if (label === "取关") nsmaxSetAttr(btn, "data-nsmax-unfollow");
			else if (btn.hasAttribute("data-nsmax-unfollow")) btn.removeAttribute("data-nsmax-unfollow");
			if (label === "关注") nsmaxSetAttr(btn, "data-nsmax-follow");
			else if (btn.hasAttribute("data-nsmax-follow")) btn.removeAttribute("data-nsmax-follow");
			for (const prop of ["background", "background-color", "color", "border", "border-color", "box-shadow"]) if (btn.style.getPropertyValue(prop)) btn.style.removeProperty(prop);
		}
		for (const tab of document.querySelectorAll(".fans-switcher > a.switcher-item")) {
			const label = (tab.textContent || "").replace(/[^\u4e00-\u9fa5A-Za-z0-9 ]/g, "").trim();
			if (label && tab.getAttribute("data-nsmax-label") !== label) {
				tab.setAttribute("data-nsmax-label", label);
				nsmaxSetText(tab, label);
			}
		}
		for (const card of document.querySelectorAll(".user-card-wrapper > .user-card")) {
			const text = card.querySelector(":scope > .user-stat")?.textContent || "";
			const num = (re) => text.match(re)?.[1];
			const stats = { level: num(/等级\s*(?:Lv\.?\s*)?(\d+)/i), coin: num(/鸡腿\s*(\d+)/), star: num(/星辰\s*(\d+)/), post: num(/主题帖?\s*(\d+)/), comment: num(/评论数?\s*(\d+)/), fans: num(/粉丝\s*(\d+)/) };
			const signature = JSON.stringify(stats) + "|" + (card.querySelector(".user-head .menu")?.textContent || "");
			let row = card.querySelector(":scope > .nsmax-member");
			if (row && row.getAttribute("data-nsmax-sig") === signature) {
				// 原站重新渲染了按钮（点了关注 / 取关）：照着改我们这排
				const slot = row.querySelector(".nsmax-member-actions");
				if (slot) nsmaxSyncMemberActions(card, slot);
				continue;
			}
			// 数字变了（点关注后粉丝数 +1）：只换中间那块字，头像和按钮这排留着原来的节点——整排重建的话，正按着的按钮被换掉、
			// 键盘焦点掉回页面开头，头像也换成新的 <img>，可能空一帧
			const head = card.querySelector(":scope > .user-head");
			const nameLink = head?.querySelector(".Username") || Array.from(head?.querySelectorAll("a[href*='/space/']") || []).find((a) => !a.querySelector("img")) || head?.querySelector("a[href*='/space/']");
			const href = nameLink?.getAttribute("href") || head?.querySelector("a[href]")?.getAttribute("href") || "#";
			const img = head?.querySelector("img");
			const oldAvatar = row?.querySelector(":scope > .nsmax-member-avatar");
			const keep = !!(oldAvatar && row.querySelector(":scope > .nsmax-member-body") && row.querySelector(":scope > .nsmax-member-actions") && oldAvatar.getAttribute("href") === href && (oldAvatar.querySelector("img")?.src || "") === (img?.src || ""));
			if (!keep) {
				row?.remove();
				row = null;
			}
			const avatarLink = keep ? oldAvatar : document.createElement("a");
			if (!keep) {
				avatarLink.className = "nsmax-member-avatar";
				avatarLink.href = href;
				if (img) { const copy = document.createElement("img"); copy.src = img.src; copy.alt = ""; copy.loading = "lazy"; avatarLink.append(copy); }
			}
			const body = document.createElement("div");
			body.className = "nsmax-member-body";
			const title = document.createElement("div");
			title.className = "nsmax-member-title";
			const name = document.createElement("a");
			name.className = "nsmax-member-name";
			name.href = href;
			name.textContent = (nameLink?.textContent || "").trim();
			title.append(name);
			if (stats.level) { const badge = document.createElement("span"); nsmaxApplyLevel(badge, stats.level); title.append(badge); }
			// 签名或加入天数：原站写的是英文「Joined 1316days ago」
			const metaText = Array.from(head?.querySelector(".menu")?.children || []).filter((el) => el !== nameLink).map((el) => el.textContent.trim()).find(Boolean) || "";
			const joined = metaText.match(/Joined\s*(\d+)\s*days?\s*ago/i);
			const bio = document.createElement("span");
			bio.className = "nsmax-member-bio";
			bio.textContent = joined ? `加入 ${joined[1]} 天` : metaText;
			if (metaText) bio.title = metaText;
			// 统计一行等宽小字（sb.sb .member-row-value），一行放不下就省略：鸡腿 · 粉丝 · 主题（2026-10-24：以前五项各占一格，
			// 窄的卡片折成两行，一排卡片高矮不齐）。五项全的写在悬停提示里
			const line = document.createElement("span");
			line.className = "nsmax-member-stats";
			const pairs = [["鸡腿", stats.coin], ["粉丝", stats.fans], ["主题", stats.post], ["评论", stats.comment], ["星辰", stats.star]].filter(([, value]) => value !== undefined);
			line.textContent = pairs.slice(0, 3).map(([label, value]) => `${label} ${value}`).join(" · ");
			line.title = pairs.map(([label, value]) => `${label} ${value}`).join("　");
			body.append(title);
			if (bio.textContent) body.append(bio);
			body.append(line);
			if (keep) {
				row.querySelector(":scope > .nsmax-member-body").replaceWith(body);
				row.setAttribute("data-nsmax-sig", signature);
				nsmaxSyncMemberActions(card, row.querySelector(":scope > .nsmax-member-actions"));
				continue;
			}
			row = document.createElement("div");
			row.className = "nsmax-member";
			row.setAttribute("data-nsmax-sig", signature);
			const actions = document.createElement("div");
			actions.className = "nsmax-member-actions";
			nsmaxSyncMemberActions(card, actions);
			row.append(avatarLink, body, actions);
			card.append(row);
			card.setAttribute("data-nsmax-fan-rebuilt", "true");
		}
	}
	// 成员卡片的按钮（关注 / 取关、私信、转账）：以前把站点（Vue）的按钮节点直接挪进我们这排。点了关注以后站点重画按钮、粉丝数也变了，
	// 我们整排重建时连同挪进来的按钮一起删掉，新排从已经空了的原按钮组里什么也拿不到——按钮全没了；站点往原位置插新按钮、
	// 我们又挪走，来回打架，按钮一闪一闪（2026-11-21 Yiheng：「关注完其他按钮都消失了」「那几个按钮一直在跳动」）。
	// 现在站点的按钮原地不动（藏着），我们这排放自己的按钮，字跟着原按钮，点的时候转给对应的原按钮
	function nsmaxSyncMemberActions(card, slot) {
		const group = card.querySelector(":scope > .usercard-button-group");
		// 顺序：关注 / 取关、私信、转账（关注状态最常用放最前）
		const rank = (label) => /关注|取关/.test(label) ? 0 : /私信/.test(label) ? 1 : 2;
		const originals = (group ? Array.from(group.querySelectorAll(":scope > .btn")) : []).map((btn) => ({ btn, label: btn.textContent.trim() })).filter((item) => item.label).sort((a, b) => rank(a.label) - rank(b.label));
		const current = Array.from(slot.children, (el) => el.textContent);
		if (current.length === originals.length && current.every((text, i) => text === originals[i].label)) return;
		// 个数没变（关注 ↔ 取关）：原地改字，不换节点——换掉的话正按着的按钮没了，悬停样式闪一下，用键盘按的焦点也丢了
		if (current.length === originals.length) {
			Array.from(slot.children).forEach((proxy, index) => {
				const label = originals[index].label;
				nsmaxSetText(proxy, label);
				proxy.toggleAttribute("data-nsmax-unfollow", label === "取关");
				proxy.toggleAttribute("data-nsmax-follow", label === "关注");
			});
			return;
		}
		slot.replaceChildren(...originals.map(({ label }, index) => {
			const proxy = document.createElement("button");
			proxy.type = "button";
			proxy.className = "btn";
			proxy.textContent = label;
			if (label === "取关") proxy.setAttribute("data-nsmax-unfollow", "");
			if (label === "关注") proxy.setAttribute("data-nsmax-follow", "");
			proxy.addEventListener("click", (event) => {
				event.preventDefault();
				event.stopPropagation();
				// 站点可能已经换了按钮节点：按字找现在的那个，找不到再按位置
				const live = Array.from(card.querySelectorAll(":scope > .usercard-button-group > .btn"));
				(live.find((btn) => btn.textContent.trim() === proxy.textContent) || live.sort((a, b) => rank(a.textContent.trim()) - rank(b.textContent.trim()))[index])?.click();
			});
			return proxy;
		}));
	}
	function nsmaxCleanNotifications() {
		if (!/^\/notifications?(?:\/|$)/.test(location.pathname)) return;
		const hasMessages = !!document.querySelector(".nspp-messages, #nspp-messages");
		if (hasMessages) {
			for (const sw of document.querySelectorAll(".nsk-notification > .app-switch, #nsk-body-left > .nsk-notification > .app-switch, .app-switch")) {
				if (!sw.matches(".nsk-notification > .app-switch, #nsk-body-left > .nsk-notification > .app-switch") && !sw.querySelector("a[href*='#/atMe']")) continue;
				sw.style.setProperty("display", "none", "important");
			}
		}
	}
	// 帖子页的编辑器在「回复 / 编辑主帖 / 编辑回复」之间切换：NodeSeek 只改提交按钮上的字（发布评论 / 编辑帖子 / 编辑评论），
	// 编辑主帖时最上面多一个标题框（.title-input）、提交行多一组「阅读限制」。卡片标题跟着改成「编辑帖子 / 编辑回复」；
	// 编辑主帖时把脚本自己的标题栏挪到标题框上面（标题栏是脚本建的，挪它不碰站点 Vue 管的节点），标题框就排在卡片里、标题栏下面
	function nsmaxSyncEditorMode() {
		if (!/^\/post-\d+/.test(location.pathname)) return;
		for (const editor of document.querySelectorAll(".md-editor")) {
			const head = editor.querySelector(".nsmax-editor-head");
			const heading = head?.querySelector(".nsmax-editor-heading");
			// 提交行一般直接在编辑器下面（真站），有的结构在 #editor-body 里面：不限层级
			const button = editor.querySelector(":is(.topic-select, .submit-row) > button.submit");
			const text = (button?.textContent || "").trim();
			// 提交中按钮换成灰色的另一个按钮、字也不同：认不出的字沿用上一次的模式，标题栏不跟着闪
			const replyText = /^(?:发布评论|回复|回复楼主|回复层主)$/.test(text) || /^回复 \S/.test(text);
			const lastMode = editor.getAttribute("data-nsmax-editor-mode");
			const mode = { "编辑帖子": "edit-discussion", "编辑评论": "edit-comment" }[text] || (replyText ? "reply" : "") || lastMode || "reply";
			nsmaxSetAttr(editor, "data-nsmax-editor-mode", mode);
			// 手机上编辑主帖时正文框从 150px 变成约半屏（主题 mobile.css）：CodeMirror 只画了原来那么高的几行，框变高以后让它按新高度重画一次
			if (lastMode !== mode && (lastMode === "edit-discussion" || mode === "edit-discussion")) {
				const cm = editor.querySelector(".CodeMirror")?.CodeMirror;
				if (cm) requestAnimationFrame(() => cm.refresh());
			}
			if (heading) nsmaxSetText(heading, mode === "edit-discussion" ? "编辑帖子" : mode === "edit-comment" ? "编辑回复" : "发表回复");
			const value = mode === "reply" ? nsmaxEditorValue(editor) : "";
			if (button && replyText) nsmaxSetText(button, nsmaxReplyLabel(editor, value));
			// 编辑时「清空草稿」换成「取消编辑」（见 cancelEdit），框里删空了也留着
			const clear = editor.querySelector(".nsmax-draft-clear");
			if (clear) {
				nsmaxSetText(clear, mode === "reply" ? "清空草稿" : "取消编辑");
				const empty = mode === "reply" && !value.trim();
				if (clear.hidden !== empty) clear.hidden = empty;
			}
			const title = editor.querySelector(":scope > .title-input");
			const body = editor.querySelector(":scope > #editor-body");
			if (head && title) {
				if (head.nextElementSibling !== title) editor.insertBefore(head, title);
			} else if (head && body && head.parentElement !== body) body.prepend(head);
		}
		nsmaxSyncReplyTarget();
	}
	// 一句话提示：照 sb.sb showToast——屏幕下方居中的深色小条（出错时红底），停留 4 秒，字多时每多一个字多 0.16 秒
	// （最多 10 秒，出错至少 6 秒）；连续触发时换文字、重新计时。2026-10-18 起脚本所有提示（各模块的通知、站点的提示框）都走这里。
	// 用 popover 放进顶层：设置面板、确认框这些模态框开着时也在它们上面。出现时先画一帧透明的再淡入（不当场量版面）
	var nsmaxToastTimer = 0;
	var nsmaxToastFrame = 0;
	function nsmaxToast(text, options = {}) {
		if (!document.body) return;
		// toast 的样式在按需注入的 overlay 段里：弹提示前先确保注入（自动签到之类的提示可能早于第一次交互）
		nsmaxTry("nsmaxEnsureOverlayCss", nsmaxEnsureOverlayCss);
		let toast = document.querySelector("body > .nsmax-toast");
		if (!toast) {
			toast = document.createElement("div");
			toast.className = "nsmax-toast";
			toast.setAttribute("role", "status");
			toast.setAttribute("aria-live", "polite");
			if (typeof toast.showPopover === "function") toast.setAttribute("popover", "manual");
			document.body.append(toast);
		}
		const error = !!options.error;
		toast.textContent = text;
		if (nsmaxTouchLayout()) nsmaxSyncOverlayViewport(true);
		toast.classList.toggle("is-error", error);
		toast.removeAttribute("data-nsmax-shown");
		if (toast.hasAttribute("popover")) {
			try {
				if (toast.matches(":popover-open")) toast.hidePopover();
				toast.showPopover();
			} catch {}
		}
		cancelAnimationFrame(nsmaxToastFrame);
		nsmaxToastFrame = requestAnimationFrame(() => {
			nsmaxToastFrame = requestAnimationFrame(() => {
				// 排队的这两帧里键盘可能弹出，这期间的视口变化被跳过了，显示前再对一次
				if (nsmaxTouchLayout()) nsmaxSyncOverlayViewport(true);
				toast.setAttribute("data-nsmax-shown", "");
			});
		});
		clearTimeout(nsmaxToastTimer);
		const millis = Math.min(1e4, 4e3 + Math.max(0, [...String(text || "")].length - 12) * 160);
		nsmaxToastTimer = setTimeout(() => toast.removeAttribute("data-nsmax-shown"), error ? Math.max(6e3, millis) : millis);
	}
	// 点赞 / 加鸡腿 / 反对 / 收藏：NodeSeek 成功后什么也不说，只给这一项加上 .clicked（原站变红）。
	// 点了以后盯住这一项，它变成「已点」（加鸡腿、反对要先在确认框里点确定，所以最多等 30 秒）就弹一条 toast
	const NSMAX_ACTION_DONE = { "点赞": ["已点赞"], "加鸡腿": ["已投喂鸡腿"], "反对": ["已反对"], "收藏": ["已收藏", "已取消收藏"] };
	function nsmaxActionFeedback(ctx) {
		document.addEventListener("click", (event) => {
			const item = event.target instanceof Element ? event.target.closest(".comment-menu > .menu-item[title]") : null;
			const texts = item && NSMAX_ACTION_DONE[item.title];
			if (!texts || item.__nsmaxWatch) return;
			const was = item.classList.contains("clicked");
			const observer = new MutationObserver(() => {
				const now = item.classList.contains("clicked");
				if (now === was) return;
				stop();
				const text = now ? texts[0] : texts[1];
				if (text) nsmaxToast(text);
			});
			const timer = setTimeout(() => stop(), 30e3);
			const stop = () => { observer.disconnect(); clearTimeout(timer); item.__nsmaxWatch = null; };
			item.__nsmaxWatch = stop;
			observer.observe(item, { attributes: true, attributeFilter: ["class"] });
		}, { capture: true, signal: ctx.signal });
	}
	// NodeSeek 的提示框（msc-confirm，mscAlert / mscConfirm 每次新建一个加到 body 末尾，点按钮后移除）：
	// 只有一个按钮、一句话的提示（「您已进行过点赞操作」「您未登录……」）改成 toast，原提示框在画出来之前就替用户点掉；
	// 要确认的（有「取消」，如「是否投喂鸡腿……」）留着，排成 sb.sb 的弹窗（见主题 37 节），按钮改成「确定 / 取消」
	function nsmaxWatchMsc(ctx) {
		const handle = (box) => {
			const ok = box.querySelector(".msc-ok");
			const cancel = box.querySelector(".msc-cancel");
			if (ok && ok.textContent.trim() === "OK") ok.textContent = "确定";
			if (cancel && /^cancel$/i.test(cancel.textContent.trim())) cancel.textContent = "取消";
			const title = (box.querySelector(".msc-title")?.textContent || "").trim();
			const sub = (box.querySelector(".msc-sub")?.textContent || "").trim();
			// 没登录打开通知、设置、关注页时站点弹「提示：用户未登录」：页面里已经有一张「登录后才能……」+「去登录」的卡片（nsmaxGuestPlaceholder），
			// 不再挡在页面中间，改成 toast
			if (!cancel && ok && !box.querySelector(".msc-input") && (sub || title) === "用户未登录") {
				nsmaxToast("用户未登录");
				ok.click();
				return;
			}
			if (cancel || box.querySelector(".msc-input") || sub || !title || title.length > 40 || !ok) return;
			nsmaxToast(title);
			ok.click();
		};
		const observer = new MutationObserver((records) => {
			for (const record of records) for (const node of record.addedNodes) if (node instanceof HTMLElement && node.classList.contains("msc-confirm")) handle(node);
		});
		observer.observe(document.body, { childList: true });
		ctx.signal.addEventListener("abort", () => observer.disconnect(), { once: true });
		// 脚本装好之前就弹出来的（页面一打开站点就弹的提示）也处理一遍
		for (const box of document.querySelectorAll("body > .msc-confirm")) handle(box);
	}
	// 我的关注 / 粉丝：列表是站点前端画的（先是一个 Loading，拿到数据后整块画出来）。页面整理要在页面变化后 100ms 以上才跑，
	// 站点画出来的原版卡片会先在屏幕上露一下，再变成 sb.sb 成员卡片、整块跳一下。这里单独盯着：站点一画出卡片，
	// 就在同一轮微任务里（浏览器画下一帧之前）改好，屏幕上不出现原版。nsmaxPrepareFans 只在需要时改 DOM，改完那次变化不会再引起改动
	// 站点 Vue 页面里的报错框（行内写死的红框、2rem 大红字，如管理记录页的「用户未登录」「Not allowed to search」）：
	// 主题排成 sb.sb 空状态（见 design.css 第 57 节）；未登录的加一个「去登录」按钮，英文的换成中文
	// 出错页（404 / 502 / 503 / 504）：照 sb.sb 的分栏卡片——左边黄底站名 + 站标 + 大号状态码，
	// 右边标题 / 说明 / 两个按钮 / 「搜一下」/「也可以去」。和登录页共用同一套分栏尺寸（980px、1:1、--r 圆角）
	function nsmaxErrorCard({ code, title, message }) {
		const card = document.createElement("div");
		card.className = "nsmax-error-split";
		const hero = document.createElement("aside");
		hero.className = "nsmax-error-hero";
		const name = document.createElement("div");
		name.className = "nsmax-error-name";
		name.textContent = "NodeSeek";
		const art = document.createElement("div");
		art.className = "nsmax-error-art";
		art.setAttribute("aria-hidden", "true");
		const codeEl = document.createElement("p");
		codeEl.className = "nsmax-error-code";
		codeEl.textContent = code;
		hero.append(name, art, codeEl);
		const main = document.createElement("div");
		main.className = "nsmax-error-main";
		const heading = document.createElement("h1");
		heading.className = "nsmax-error-title";
		heading.textContent = title;
		const text = document.createElement("p");
		text.className = "nsmax-error-message";
		text.textContent = message;
		const actions = document.createElement("div");
		actions.className = "nsmax-error-actions";
		const home = document.createElement("a");
		home.className = "nsmax-error-primary";
		home.href = "/";
		home.textContent = "回到首页";
		const back = document.createElement("button");
		back.type = "button";
		back.className = "nsmax-error-secondary";
		back.textContent = "返回上一页";
		back.addEventListener("click", () => history.back());
		actions.append(home, back);
		const search = document.createElement("div");
		search.className = "nsmax-error-search";
		const searchLabel = document.createElement("span");
		searchLabel.className = "nsmax-error-label";
		searchLabel.textContent = "搜一下";
		const form = document.createElement("form");
		form.className = "nsmax-error-form";
		form.action = "/search";
		form.method = "get";
		const input = document.createElement("input");
		input.className = "nsmax-error-input";
		input.type = "search";
		input.name = "q";
		input.placeholder = "搜索帖子标题";
		input.autocomplete = "off";
		input.required = true;
		const submit = document.createElement("button");
		submit.type = "submit";
		submit.className = "nsmax-error-submit";
		submit.textContent = "搜索";
		form.append(input, submit);
		search.append(searchLabel, form);
		const places = document.createElement("div");
		places.className = "nsmax-error-places";
		const placesLabel = document.createElement("span");
		placesLabel.className = "nsmax-error-label";
		placesLabel.textContent = "也可以去";
		const list = document.createElement("ul");
		for (const [label, href] of [["全部主题", "/"], ["精华", "/award"], ["排行榜", "/board"], ["合作商家", "/providers"]]) {
			const item = document.createElement("li");
			const link = document.createElement("a");
			link.href = href;
			link.textContent = label;
			item.append(link);
			list.append(item);
		}
		places.append(placesLabel, list);
		main.append(heading, text, actions, search, places);
		card.append(hero, main);
		return card;
	}
	// 站点整页出错（nginx 的 502 / 503 / 504 只回一个 h1，没有 #nsk-frame）：整页换成分栏卡片
	function nsmaxErrorPage() {
		if (document.querySelector(".nsmax-error-split") || document.getElementById("nsk-frame")) return;
		const heading = document.querySelector("h1");
		const code = (heading?.textContent.trim().match(/^([45]\d\d)\b/) || document.title.match(/\b([45]\d\d)\b/) || [])[1];
		if (!code) return;
		const wrap = document.createElement("div");
		wrap.className = "nsmax-error-page";
		wrap.append(nsmaxErrorCard({ code, title: "出错了", message: `页面暂时打不开（${code}）。可以稍后刷新重试，或者回首页看看别的帖子。` }));
		document.body.replaceChildren(wrap);
		nsmaxSetAttr(document.documentElement, "data-nsmax-page", "error");
	}
	// 站点对不存在的帖子直接回 text/plain 的「not found」（9 个字节），浏览器里只有一行灰字，也没有站点样式。
	// 这种文档进不了主题那套流程（入口发现不是 HTML 就退出），所以自己铺：设好主题属性、注入编译好的主题样式，再放出错卡片
	function nsmaxPlainTextErrorPage() {
		if (!/^text\/plain/i.test(document.contentType || "")) return;
		const text = (document.body?.textContent || "").trim();
		if (text && !/^not found\.?$/i.test(text)) return;
		const render = () => {
			try {
				const root = document.documentElement;
				root.setAttribute("data-nsmax-theme", "");
				root.setAttribute("data-nsmax-page", "error");
				root.setAttribute("data-nsmax-palette", "claude");
				if (window.matchMedia?.("(prefers-color-scheme: dark)")?.matches) root.setAttribute("data-nsmax-dark", "");
				document.title = "页面不存在 - NodeSeek";
				if (!document.querySelector("style[data-nsmax-error-style]")) {
					const style = document.createElement("style");
					style.setAttribute("data-nsmax-error-style", "");
					style.textContent = nsmaxThemeCss("error");
					(document.head || root).append(style);
				}
				const wrap = document.createElement("div");
				wrap.className = "nsmax-error-page";
				wrap.append(nsmaxErrorCard({ code: "404", title: "页面不存在", message: "这个地址没有对应的页面。它可能已被删除、改过地址，或者从来就不存在。" }));
				document.body.replaceChildren(wrap);
			} catch (error) {
				nsmaxRecordError("error-page", error);
			}
		};
		if (document.body) render();
		else document.addEventListener("DOMContentLoaded", render, { once: true });
	}
	function nsmaxTidySiteErrors() {
		// 邀请好友页没登录时是 .invite-panel 里单独一个 h2「用户未登录」
		const boxes = new Set();
		nsmaxQueryEach(['#nsk-frame div[style*="solid red"]', "#nsk-frame .invite-panel > h2:only-child"], (el) => boxes.add(el));
		// 别的页面没登录时只是一个写着「用户未登录」的空元素（账簿页是 .credit-table 里一个 div，2026-10-19）：没登录时按文字认。
		// 列表、帖子正常显示出来的页面不是这种出错页，不用把整页的字拼出来找（以前没登录时每次扫描都拼一遍）
		const frame = document.getElementById("nsk-frame");
		if (frame && !unsafeWindow$1.__config__?.user && !frame.querySelector("ul.post-list > li.post-list-item, .nsk-post > .content-item") && frame.textContent.includes("用户未登录")) {
			const walker = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT);
			while (walker.nextNode()) {
				const node = walker.currentNode;
				if (node.data.trim() !== "用户未登录") continue;
				const box = node.parentElement;
				if (!box || box.children.length && !box.hasAttribute("data-nsmax-site-error") || box.closest("#nsk-left-panel-container, #nsk-right-panel-container, [class*='nsmax-']")) continue;
				boxes.add(box);
			}
		}
		for (const box of boxes) {
			nsmaxSetAttr(box, "data-nsmax-site-error");
			const text = box.firstChild?.nodeType === 3 ? box.firstChild.data.trim() : box.textContent.trim();
			if (/^not allowed to search$/i.test(text)) nsmaxSetText(box, "站点只给管理员按用户名搜索管理记录");
			if (text === "用户未登录" && !box.querySelector(".nsmax-site-error-login")) {
				const link = document.createElement("a");
				link.className = "nsmax-site-error-login";
				link.href = "/signIn.html";
				link.textContent = "去登录";
				box.append(link);
			}
		}
	}
	// 没登录时打开通知、设置、关注 / 粉丝：站点只弹一个「用户未登录」提示，点掉之后整页空白（关注页只剩两个标签）。
	// 放一张和别处一样的空状态卡片：一句话 + 「去登录」（2026-10-19）
	function nsmaxGuestPlaceholder() {
		if (unsafeWindow$1.__config__?.user) return;
		const path = location.pathname;
		const fans = /^\/fans(?:\/|$)/.test(path);
		const text = /^\/notification(?:\/|$)/.test(path) ? "登录后才能查看通知和私信" : /^\/setting(?:\/|$)/.test(path) ? "登录后才能修改个人设置" : fans ? "登录后才能查看关注和粉丝" : "";
		if (!text) return;
		const host = fans ? document.querySelector("#nsk-frame .member-list") : document.getElementById("nsk-frame");
		if (!host || host.querySelector(":scope > .nsmax-guest-empty")) return;
		const box = document.createElement("div");
		box.className = "nsmax-guest-empty";
		box.setAttribute("data-nsmax-site-error", "");
		box.append(text);
		const link = document.createElement("a");
		link.className = "nsmax-site-error-login";
		link.href = "/signIn.html";
		link.textContent = "去登录";
		box.append(link);
		const mount = host.querySelector(":scope > #search-panel-mount");
		if (mount) mount.before(box);
		else host.append(box);
		host.querySelector(":scope > .nsmax-fans-hold")?.remove();
	}
	// 友站链接页（/friends）照 sb.sb .link-card：名字下面一行写网址的域名（主题排版见 design.css 第 58 节）；
	// 头像图挂了的（站点上有几个外链图已经失效，显示成破图加「头像」两个字）换成名字首字的占位块
	function nsmaxPrepareFriends() {
		const list = document.querySelector("#nsk-frame > .nsk-friends > .friends-container");
		if (!list) return;
		for (const link of list.querySelectorAll(":scope > div > a[href]")) {
			if (!link.querySelector(":scope > .nsmax-friend-host")) {
				let host = "";
				try { host = new URL(link.href, location.href).hostname.replace(/^www\./, ""); } catch {}
				if (host) {
					const meta = document.createElement("span");
					meta.className = "nsmax-friend-host";
					meta.textContent = host;
					link.append(meta);
				}
			}
			const image = link.querySelector(":scope > img");
			if (!image || image.hasAttribute("data-nsmax-watched")) continue;
			image.setAttribute("data-nsmax-watched", "");
			const broken = () => {
				if (image.hidden) return;
				image.hidden = true;
				const name = link.querySelector(":scope > p")?.textContent.trim() || link.title || "";
				const badge = document.createElement("span");
				badge.className = "nsmax-friend-avatar";
				badge.setAttribute("aria-hidden", "true");
				badge.textContent = Array.from(name)[0] || "?";
				image.before(badge);
			};
			if (image.complete && !image.naturalWidth) broken();
			else image.addEventListener("error", broken, { once: true });
		}
	}
	// 页面解析阶段（脚本注入得早时）就装上，模块挂载时再调一次不重复装
	var nsmaxFansWatching = false;
	function nsmaxWatchFans(ctx) {
		if (nsmaxFansWatching || !nsmaxIsMemberList() || !document.body) return;
		nsmaxFansWatching = true;
		const relevant = (node) => node instanceof Element && (node.matches(".member-list, .user-card-wrapper-container, .user-card-wrapper, .user-card, .usercard-button-group, .fans-switcher, .switcher-item, .btn") || !!node.querySelector(".user-card, .fans-switcher"));
		// 按钮自己变了（点关注 / 取关后站点改字、重新写行内底色）也要再整理一次
		const inButton = (record) => { const el = record.target instanceof Element ? record.target : record.target.parentElement; return !!el?.closest(":is(.nsmax-member-actions, .usercard-button-group) > .btn"); };
		const observer = new MutationObserver((records) => {
			if (records.some((record) => record.type === "childList")) {
				nsmaxTry("nsmaxFansHold", nsmaxFansHold);
				observer.takeRecords();
			}
			if (!records.some((record) => Array.from(record.addedNodes).some(relevant) || inButton(record))) return;
			nsmaxTry("nsmaxPrepareFans", nsmaxPrepareFans);
		});
		observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["style"] });
		ctx.signal.addEventListener("abort", () => { observer.disconnect(); nsmaxFansWatching = false; }, { once: true });
		nsmaxTry("nsmaxPrepareFans", nsmaxPrepareFans);
	}
	// 个人主页：资料卡是站点前端画的（页面解析完以后才画，切「主题帖 / 评论」或水合时整块重画）。页面整理要在页面变化后 100ms 以上才跑，
	// 原版资料卡会先在屏幕上露一下，再变成 sb.sb 的资料卡，页脚跟着跳一截（2026-10-23，真站重放 4 倍降速下露 0.3 秒）。
	// 和关注页一样单独盯着：站点一画出来，就在同一轮微任务里（浏览器画下一帧之前）改好。自己改出来的那些变化不再处理
	// 资料卡画出来之前主栏是空的，页脚紧贴在顶栏下面，资料卡一出来页脚被推下去一大截：先给主栏留一屏高（data-nsmax-space-pending），
	// 画出来就撤掉；最多留 4 秒
	var nsmaxSpaceWatching = false;
	function nsmaxWatchSpace(ctx) {
		const uid = location.pathname.match(/^\/space\/(\d+)/)?.[1];
		if (nsmaxSpaceWatching || !uid || !document.body) return;
		nsmaxSpaceWatching = true;
		nsmaxTry("nsmaxSpaceInfo", () => nsmaxSpaceInfo(uid));
		const root = document.documentElement;
		const drawn = () => !!document.querySelector(".head-container");
		if (!drawn()) {
			root.setAttribute("data-nsmax-space-pending", "");
			setTimeout(() => root.removeAttribute("data-nsmax-space-pending"), 4e3);
		}
		const relevant = (node) => node instanceof Element && (node.matches(".nsk-container, .head-container, .card-block, .readme, .selector, .discussion-wrapper, .discussion-item, .comments-list, .nsk-pager") || !!node.querySelector(".head-container, .card-block, .readme, .discussion-wrapper, .discussion-item, .comments-list, .nsk-pager"));
		const needsFull = (node) => node instanceof Element && (node.matches(".nsk-container, .head-container") || !!node.querySelector(".head-container"));
		const inSelectorContent = (record) => {
			const el = record.target instanceof Element ? record.target : record.target?.parentElement;
			return !!el?.closest(".selector .readme, .selector .discussion-wrapper, .selector .comments-list, .selector .nsk-pager");
		};
		const observer = new MutationObserver((records) => {
			if (records.some((record) => record.target.id === "nsk-frame")) {
				nsmaxTry("nsmaxSpaceHold", nsmaxSpaceHold);
				observer.takeRecords();
			}
			let hit = false, full = !document.querySelector(".head-container > .nsmax-space-top");
			for (const record of records) {
				if (inSelectorContent(record)) hit = true;
				for (const node of record.addedNodes) {
					if (relevant(node)) {
						hit = true;
						if (needsFull(node)) full = true;
					}
				}
			}
			if (!hit) return;
			if (full) {
				nsmaxTry("nsmaxPrepareSpace", nsmaxPrepareSpace);
				nsmaxTry("nsmaxTagStructure", nsmaxTagStructure);
				nsmaxTry("nsmaxMarkLevels", nsmaxMarkLevels);
				nsmaxTry("nsmaxTidyPagers", nsmaxTidyPagers);
			} else {
				const sel = document.querySelector(".selector");
				if (sel) nsmaxTry("nsmaxSyncSpaceSelector", () => nsmaxSyncSpaceSelector(sel));
			}
			if (drawn()) root.removeAttribute("data-nsmax-space-pending");
			observer.takeRecords();
		});
		observer.observe(document.body, { childList: true, subtree: true });
		ctx.signal.addEventListener("abort", () => { observer.disconnect(); nsmaxSpaceWatching = false; }, { once: true });
		nsmaxTry("nsmaxPrepareSpace", nsmaxPrepareSpace);
		// 切换「介绍 / 主题 / 回帖 / 收藏」标签或点底部页码（2026-11-09 & 2026-11-26）：站点先把旧列表清空再去拿新内容，
		// 中间 0.3–0.4 秒卡片塌缩、先闪「还没有……」且页码往上跳。点标签 / 页码 / 顶部统计快捷入口的那一刻同时撑住
		// .selector 整块和内容卡片高度（--nsmax-space-card-min-h），新列表、页码原地刷新、空状态插图或 .readme 正文到达立即放开
		// 返回 / 前进键在标签、页码之间来回时站点也一样先清空再取（2026-11-28），popstate 时同样撑住（见下面）。
		// 撑住的只是清空了的列表和加载中的介绍（design.css），高度先量列表卡片、没有列表才量介绍：「.selector-right-side」结构里
		// 介绍排在列表上面，以前量到的是介绍的高度、又给每张卡片都撑上，列表反而长高、页码往下推（2026-11-28）
		let release = null;
		const listCardSelector = ":scope > .discussion-wrapper, :scope > .selector-right-side > .discussion-wrapper, :scope > .selector-right-side > .comments-list, :scope > div > div > .discussion-wrapper, .comments-list";
		const readmeCardSelector = ":scope > .readme:not([data-nsmax-empty-readme]), :scope > .selector-right-side > .readme:not([data-nsmax-empty-readme])";
		const listSigOf = (box) => {
			const items = box.querySelectorAll(".discussion-wrapper > *, .comments-list > *");
			if (!items.length) return "";
			let sig = String(items.length);
			for (let i = 0; i < Math.min(items.length, 5); i++) {
				const el = items[i];
				const a = el.tagName === "A" ? el : el.querySelector("a[href]");
				sig += "|" + (a?.getAttribute("href") || "") + ":" + (el.textContent || "").trim().slice(0, 32);
			}
			return sig;
		};
		const hold = (box) => {
			// 连续快切标签时先记住当前已撑住的高度，不撤掉再量（免得空档里量成塌缩高度）
			const boxH = box.offsetHeight;
			const card = box.querySelector(listCardSelector) || box.querySelector(readmeCardSelector);
			const cardH = card ? Math.round(card.getBoundingClientRect().height) : parseFloat(box.style.getPropertyValue("--nsmax-space-card-min-h")) || 0;
			release?.(true);
			box.style.setProperty("min-height", boxH + "px", "important");
			if (cardH > 0) box.style.setProperty("--nsmax-space-card-min-h", cardH + "px");
			root.setAttribute("data-nsmax-space-switching", "");
			let watch = null, timer = 0, released = false;
			const done = (handover = false) => {
				if (released || release !== done) return;
				released = true;
				release = null;
				watch?.disconnect();
				clearTimeout(timer);
				if (handover) return;
				box.style.removeProperty("min-height");
				box.style.removeProperty("--nsmax-space-card-min-h");
				root.removeAttribute("data-nsmax-space-switching");
				// 如果介绍仍为空（例如切过去才发现确实没写），撤掉 switching 后再收起占位
				const emptyLoadingReadme = box.querySelector(".readme:not([data-nsmax-empty-readme])");
				if (emptyLoadingReadme && !nsmaxSpaceReadmeState(emptyLoadingReadme, nsmaxSpaceIntro.get(uid)).hasContent) {
					nsmaxTry("nsmaxSyncSpaceSelector", () => nsmaxSyncSpaceSelector(box));
				}
			};
			release = done;
			// 点下去的时候已经在的行、签名、以及当前已可见的 .readme 记下来；
			// 新行插入 / Vue 原地复用节点改了链接或文字 / 空状态插图 / .readme 出现正文或确认无介绍，任一满足就立刻放开
			const old = new WeakSet();
			const fresh = '.discussion-wrapper > *, .comments-list > *, img[src*="/static/image/empty.svg"]';
			for (const row of box.querySelectorAll(fresh)) old.add(row);
			const oldSig = listSigOf(box);
			const oldReadmes = new Map();
			for (const rm of box.querySelectorAll(".readme")) {
				oldReadmes.set(rm, { visible: rm.offsetHeight > 0 && !rm.hasAttribute("data-nsmax-empty-readme"), text: (rm.textContent || "").trim() });
			}
			const arrived = () => {
				if ([...box.querySelectorAll(fresh)].some((row) => !old.has(row))) return true;
				const curSig = listSigOf(box);
				if (curSig && curSig !== oldSig) return true;
				const intro = nsmaxSpaceIntro.get(uid);
				for (const rm of box.querySelectorAll(".readme")) {
					const state = nsmaxSpaceReadmeState(rm, intro);
					const prev = oldReadmes.get(rm);
					if (state.hasContent && (!prev || !prev.visible || prev.text !== state.text)) return true;
					if (state.placeholder && (!prev || prev.text !== state.text)) return true;
				}
				return false;
			};
			watch = new MutationObserver(() => {
				if (arrived()) {
					// 同步确保新到的 .readme 在释放前已经显示出来，避免下一帧才取消 display:none
					nsmaxTry("nsmaxSyncSpaceSelector", () => nsmaxSyncSpaceSelector(box));
					requestAnimationFrame(() => done(false));
				}
			});
			watch.observe(box, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["href", "style", "class"] });
			timer = setTimeout(() => done(false), 1500);
		};
		document.addEventListener("click", (event) => {
			const target = event.target instanceof Element ? event.target : null;
			const tab = target?.closest(".selector > a.select-item");
			const pagerLink = !tab && target?.closest(".selector .nsk-pager a:is(.pager-pos, .pager-next, .pager-prev)");
			const statLink = !tab && !pagerLink && target?.closest('.head-container > .card-block > a.nsmax-user-stat[href^="#/"]');
			const sideLinkRaw = !tab && !pagerLink && !statLink && target?.closest('.nsmax-sb-account a[href*="#/"]');
			let sideLink = null;
			if (sideLinkRaw) {
				try {
					const u = new URL(sideLinkRaw.href, location.href);
					if (u.origin === location.origin && u.pathname === location.pathname && u.hash && u.hash !== (location.hash || "#/general")) sideLink = sideLinkRaw;
				} catch {}
			}
			const trigger = tab || pagerLink || statLink || sideLink;
			if (!trigger) return;
			const curHash = location.hash || "#/general";
			if (tab) {
				const href = tab.getAttribute("href") || "";
				const isCurrentTab = tab.classList.contains("active") || tab.classList.contains("router-link-exact-active");
				if (isCurrentTab && (!href || curHash === href || tab.getAttribute("data-nsmax-tab") === "general" && /^#\/?(?:general|info|profile)?$/.test(curHash))) return;
			}
			if (pagerLink && (pagerLink.getAttribute("aria-disabled") === "true" || pagerLink.hasAttribute("data-nsmax-pg-off") || pagerLink.classList.contains("pager-cur") || pagerLink.hasAttribute("data-nsmax-pg-cur") || pagerLink.classList.contains("active") || pagerLink.classList.contains("current"))) return;
			if (statLink && statLink.getAttribute("href") === curHash) return;
			const box = trigger.closest(".selector") || document.querySelector("#nsk-frame > .nsk-container > .selector");
			if (box) hold(box);
		}, { capture: true, signal: ctx.signal });
		// 返回 / 前进键：没有点击，站点（Vue）在 popstate 之后才清空列表，这时量到的还是切换前的高度
		window.addEventListener("popstate", () => {
			if (!/^\/space\/\d+/.test(location.pathname)) return;
			const box = document.querySelector("#nsk-frame > .nsk-container > .selector") || document.querySelector(".selector");
			if (box) hold(box);
		}, { signal: ctx.signal });
	}
	// 每层的操作菜单（点赞、加鸡腿、引用、回复……）是站点的 Vue 实例，挂在元素的 __vue__ 上，只有页面自己的世界读得到。
	// 这个函数不引用外面的任何东西：脚本在隔离世界里时随页面桥放进页面跑，脚本本来就在页面里时直接调（见 nsmaxFloorMenus）
	function nsmaxPageFloorMenus(getConfig) {
		// 站点还没换掉的占位（.comment-menu-mount，见 nsmaxReserveMenus）不算菜单
		const all = () => document.querySelectorAll("#nsk-body-left .content-item .comment-menu:not(.comment-menu-mount)");
		const native = (menu) => typeof menu.__vue__?.setIndex === "function" ? menu.__vue__ : null;
		const seen = new WeakSet();
		let sample = null;
		return {
			available: true,
			// 站点按楼层在页面上的先后配数据：排第几就取 comments 的第几条。脚本在那之前已经把楼中楼收进框里、先后变了的话，
			// 菜单就配到别的楼层上，点赞、投鸡腿、回复都落错地方（2026-12-27）。站点一挂完就按楼号重新对上。
			// 站点改了菜单里的名字、读不到配的是哪一层时，刚挂上那一刻排第几就是第几条；对不上、又改不过来的打上记号，点了不算（2026-12-28）
			rebind() {
				const rows = getConfig()?.postData?.comments, result = { moved: 0, lost: 0 };
				if (!Array.isArray(rows)) return result;
				const order = new Map(Array.from(document.querySelectorAll("#nsk-body-left .content-item"), (floor, at) => [floor, at]));
				for (const menu of all()) {
					const floor = menu.closest(".content-item"), id = floor.id || "0", vm = native(menu), readable = vm?.floorIndex != null, fresh = !seen.has(menu);
					seen.add(menu);
					if (readable ? String(vm.floorIndex) === id : !fresh || String(rows[order.get(floor)]?.floorIndex) === id) continue;
					const index = rows.findIndex((row) => String(row.floorIndex) === id);
					if (index < 0) continue;
					try { vm.setIndex(index); } catch {}
					if (readable && String(vm.floorIndex) === id) result.moved++;
					else {
						menu.setAttribute("data-nsmax-menu-lost", "");
						result.lost++;
					}
				}
				return result;
			},
			// 自动接上来的楼层照站点的菜单建一份，在原地就能点。真站帖子页每层菜单是 new Vue({ 菜单选项 }) 直接建的（2026-12-21 查到），
			// 构造器就是空的 Vue，要把菜单选项一起传；构造器自己带菜单方法时（组件写法）不用
			mount(item, record) {
				const rows = getConfig()?.postData?.comments;
				if (!sample?.$el?.isConnected) {
					sample = null;
					for (const menu of all()) if ((sample = native(menu))) break;
				}
				if (!sample || !Array.isArray(rows)) return false;
				let index = rows.findIndex((row) => row.commentId === record.commentId);
				const added = index < 0;
				if (added) index = rows.push(record) - 1;
				const slot = item.querySelector(".comment-menu-mount, .comment-menu") || item.appendChild(document.createElement("div"));
				const Menu = sample.constructor;
				const vm = new Menu(Menu.options?.methods?.setIndex ? { parent: sample.$parent } : { ...sample.$options, el: undefined, parent: sample.$parent });
				try {
					vm.setIndex(index);
					vm.$mount(slot);
					seen.add(vm.$el);
				} catch (error) {
					if (added) rows.splice(index, 1);
					vm.$destroy();
					throw error;
				}
				return true;
			}
		};
	}
	var nsmaxFloorMenuApi = null;
	function nsmaxFloorMenus() {
		return nsmaxFloorMenuApi ||= nsmaxUserscriptsBridge ? nsmaxUserscriptsBridge.menus : nsmaxPageFloorMenus(() => unsafeWindow$1.__config__);
	}
	// 有认不出楼层的菜单：点了拦下、说一声；记一个星期，这段时间打开帖子先等站点按原来的先后配完菜单，再收楼中楼，每一层就都是对的
	var nsmaxMenusWaiting;
	function nsmaxMenusWait() {
		if (nsmaxMenusWaiting === undefined) try { nsmaxMenusWaiting = Date.now() - Number(localStorage.getItem("nsmax:menus-wait") || 0) < 7 * 864e5; } catch { nsmaxMenusWaiting = false; }
		return nsmaxMenusWaiting;
	}
	function nsmaxRebindFloorMenus() {
		const { moved = 0, lost = 0 } = nsmaxFloorMenus().rebind() || {};
		if (lost && !nsmaxMenusWait()) {
			nsmaxMenusWaiting = true;
			try { localStorage.setItem("nsmax:menus-wait", String(Date.now())); } catch {}
		}
		if (lost) window.addEventListener("click", nsmaxStopLostMenu, true);
		return moved > 0;
	}
	function nsmaxStopLostMenu(event) {
		if (!(event.target instanceof Element) || !event.target.closest("[data-nsmax-menu-lost] .menu-item")) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		nsmaxToast("站点改版了，这一层的按钮和楼层对不上，刷新页面以后再点", { error: true });
	}
	// Userscripts 的 content world 不能直接读页面 expando。桥只访问论坛配置、编辑器（包括它的状态）和楼层的操作菜单；不暴露任何 GM API 或存储。
	function nsmaxCreateUserscriptsBridge() {
		const token = "nsmax-us-" + Math.random().toString(36).slice(2), requestEvent = token + "-request", changeEvent = token + "-change", confirmEvent = token + "-confirm", scrollEvent = token + "-scroll";
		let node = null, config = null, configAt = 0, parsedText = "", parsedConfig = null, sequence = 0;
		// 站点自己的确认框（mscConfirm）在页面里：选项传过去，点了哪个按钮再用事件传回来
		const confirms = new Map();
		const confirm = (options = {}) => {
			const id = token + "-c" + (++sequence), plain = {};
			for (const [name, value] of Object.entries(options)) if (typeof value !== "function") plain[name] = value;
			confirms.set(id, options);
			let shown = false;
			try { shown = !!call({ op: "confirm", id, options: plain }); } catch {}
			if (shown) return;
			confirms.delete(id);
			if (window.confirm([options.title, options.subtitle].filter(Boolean).join("\n"))) options.onOk?.();
			else options.onCancel?.();
		};
		const methods = new Set(["getValue","setValue","getSelection","getCursor","setCursor","setSelection","replaceSelection","replaceRange","lineCount","getLine","getRange","indexFromPos","posFromIndex","getOption","setOption","refresh","focus","somethingSelected","getScrollInfo"]);
		const call = payload => {
			if (!node?.isConnected || node.getAttribute("data-ready") !== "1") return undefined;
			node.setAttribute("data-request", JSON.stringify(payload)); node.removeAttribute("data-result"); node.dispatchEvent(new Event(requestEvent));
			const raw = node.getAttribute("data-result"); if (!raw) return undefined;
			const result = JSON.parse(raw); if (!result.ok) throw new Error(result.error || "无法读取论坛编辑器");
			return result.value;
		};
		const bindEditors = () => {
			for (const element of document.querySelectorAll(".CodeMirror")) {
				if (element.CodeMirror) continue;
				let id = element.getAttribute("data-nsmax-cm-id"); if (!id) { id = token + "-" + (++sequence); element.setAttribute("data-nsmax-cm-id",id); }
				try { if (!call({op:"probe",id})) continue; } catch { continue; }
				const handlers = new Map(), keyMaps = new Map(); let proxy;
				element.addEventListener(changeEvent,event=>{try{const data=JSON.parse(event.detail);for(const callback of [...(handlers.get(data.type)||[])])callback(proxy,data.change);}catch{}});
				proxy = new Proxy({}, {get(_,name) {
					if(name==="getWrapperElement")return()=>element;
					if(name==="getInputField")return()=>element.querySelector("textarea");
					if(name==="getScrollerElement")return()=>element.querySelector(".CodeMirror-scroll");
					if(name==="getDoc")return()=>proxy;
					if(name==="on")return(type,callback)=>{let list=handlers.get(type);if(!list)handlers.set(type,list=new Set());list.add(callback);};
					if(name==="off")return(type,callback)=>handlers.get(type)?.delete(callback);
					if(name==="addKeyMap")return keys=>{const listener=event=>{const key=(event.altKey?"Alt-":"")+(event.ctrlKey?"Ctrl-":"")+(event.metaKey?"Cmd-":"")+(event.shiftKey&&event.key.length>1?"Shift-":"")+(event.key.length===1?event.key.toUpperCase():event.key);if(typeof keys[key]==="function"){event.preventDefault();keys[key](proxy);}};keyMaps.set(keys,listener);element.addEventListener("keydown",listener,true);};
					if(name==="removeKeyMap")return keys=>{const listener=keyMaps.get(keys);if(listener)element.removeEventListener("keydown",listener,true);keyMaps.delete(keys);};
					if(methods.has(name))return(...args)=>call({op:"cm",id,method:name,args});
				}});
				try{Object.defineProperty(element,"CodeMirror",{configurable:true,value:proxy});}catch{}
			}
		};
		whenRoot(root=>{
			node=document.createElement("script");node.id=token;
			const nonce=document.querySelector("script[nonce]")?.nonce;if(nonce)node.nonce=nonce;
			node.addEventListener(confirmEvent,event=>{try{const data=JSON.parse(event.detail),options=confirms.get(data.id);if(!options)return;confirms.delete(data.id);(data.type==="ok"?options.onOk:options.onCancel)?.();}catch{}});
			try { node.textContent="("+function(node,requestEvent,changeEvent,confirmEvent,scrollEvent,floorMenus){
				const methods=new Set(["getValue","setValue","getSelection","getCursor","setCursor","setSelection","replaceSelection","replaceRange","lineCount","getLine","getRange","indexFromPos","posFromIndex","getOption","setOption","refresh","focus","somethingSelected","getScrollInfo"]);
				const bound=new WeakSet();
				const config=()=>typeof __config__!=="undefined"?__config__:window.__config__;
				const menus=floorMenus(config);
				node.addEventListener(requestEvent,()=>{try{
					const p=JSON.parse(node.getAttribute("data-request")||"{}"),element=[...document.querySelectorAll(".CodeMirror")].find(e=>e.getAttribute("data-nsmax-cm-id")===p.id),cm=element?.CodeMirror;
					let value;
					if(p.op==="config")value=config();
					else if(p.op==="confirm"){
						value=typeof window.mscConfirm==="function";
						const reply=type=>()=>node.dispatchEvent(new CustomEvent(confirmEvent,{detail:JSON.stringify({id:p.id,type})}));
						if(value)window.mscConfirm({...p.options,onOk:reply("ok"),onCancel:reply("cancel")});
					}
					// 站点在页面里调元素的 scrollIntoView()：隔离世界里给元素换的方法页面看不到，这里在页面那边接住、交回脚本处理（见 calmScroll）
					else if(p.op==="calm-scroll"){
						const target=document.querySelector("[data-nsmax-calm-scroll=\""+p.id+"\"]");value=!!target;
						if(target&&!Object.prototype.hasOwnProperty.call(target,"scrollIntoView")){const base=Element.prototype.scrollIntoView;target.scrollIntoView=function(...args){if(args.length||this.dispatchEvent(new CustomEvent(scrollEvent,{cancelable:true})))return base.apply(this,args);};}
					}
					else if(p.op==="editor-state"){value=typeof window.editor?.setMode==="function";if(value&&p.mode)window.editor.setMode(p.mode);}
					else if(p.op==="menus-rebind")value=menus.rebind();
					else if(p.op==="menus-mount"){const item=document.querySelector("[data-nsmax-menu-slot=\""+p.id+"\"]");value=!!item&&menus.mount(item,p.record);}
					else if(p.op==="probe"){
						value=!!cm;
						if(cm&&typeof cm.on==="function"&&!bound.has(cm)){bound.add(cm);for(const type of ["change","focus","blur","cursorActivity"])cm.on(type,(_,change)=>element.dispatchEvent(new CustomEvent(changeEvent,{detail:JSON.stringify({type,change:change?{from:change.from,to:change.to,text:change.text,removed:change.removed,origin:change.origin}:undefined})})));}
					}else if(p.op==="cm"&&cm&&methods.has(p.method)&&typeof cm[p.method]==="function"&&Array.isArray(p.args))value=cm[p.method](...p.args);
					node.setAttribute("data-result",JSON.stringify({ok:true,value}));
				}catch(error){node.setAttribute("data-result",JSON.stringify({ok:false,error:String(error?.message||error)}));}});
				node.setAttribute("data-ready","1");
			}.toString()+")(document.currentScript,"+JSON.stringify(requestEvent)+","+JSON.stringify(changeEvent)+","+JSON.stringify(confirmEvent)+","+JSON.stringify(scrollEvent)+","+nsmaxPageFloorMenus.toString()+");";
			(document.head||root).append(node); } catch {}
			bindEditors();
			new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches?.(".CodeMirror")||n.querySelector?.(".CodeMirror")))||r.target.closest?.(".CodeMirror")&&!r.target.closest(".CodeMirror").CodeMirror))bindEditors();}).observe(root,{childList:true,subtree:true});
		});
		document.addEventListener("DOMContentLoaded",bindEditors,{once:true});window.addEventListener("load",bindEditors,{once:true});
		return {get available(){return node?.getAttribute("data-ready")==="1";},get confirm(){return this.available?confirm:undefined;},
		// 楼层的操作菜单（见 nsmaxPageFloorMenus）：同样两个方法，活在页面那边干。要接菜单的楼层用一个属性认，干完就去掉
		menus:{
			get available(){return node?.getAttribute("data-ready")==="1";},
			rebind(){return call({op:"menus-rebind"});},
			mount(item,record){
				const id=token+"-m"+(++sequence);item.setAttribute("data-nsmax-menu-slot",id);
				try{return call({op:"menus-mount",id,record})===true;}finally{item.removeAttribute("data-nsmax-menu-slot");}
			}
		},
		// 站点编辑器换状态（见 nsmaxSetEditorState）
		editorState(mode){try{return call({op:"editor-state",mode})===true;}catch{return false;}},
		// 站点（页面世界）对 element 调不带参数的 scrollIntoView() 时改由 handler 处理；页面桥不可用时返回 false，站点照原样滚
		calmScroll(element,handler){
			let id=element.getAttribute("data-nsmax-calm-scroll");
			if(!id){id=token+"-s"+(++sequence);element.setAttribute("data-nsmax-calm-scroll",id);element.addEventListener(scrollEvent,event=>{event.preventDefault();handler();});}
			try{return !!call({op:"calm-scroll",id});}catch{return false;}
		},
		config(){
			if(config&&performance.now()-configAt<1000)return config;
			try{const value=call({op:"config"});if(value&&typeof value==="object"){config=value;configAt=performance.now();return config;}}catch{}
			const text=document.getElementById("temp-script")?.textContent?.trim();if(!text)return config;
			if(text===parsedText)return parsedConfig;
			try{parsedConfig=JSON.parse(text.startsWith("{")?text:new TextDecoder().decode(Uint8Array.from(atob(text),c=>c.charCodeAt(0))));parsedText=text;}catch{}
			return parsedConfig||config;
		}};
	}
	// 帖子页返回时按哪一层楼对齐（2026-12-13）：只记 scrollY 的话，返回后上面的图片、楼层还没排好，按旧高度滚过去差出几百像素，
	// 等它们排好又整页一跳（iPhone 实测先跳 150px、再跳 840px，最后还差 314px）。记下视口顶上那一层楼和它离视口顶多远，恢复时对齐这一层
	function nsmaxTouchScrollAnchor() {
		if (!/^\/post-/.test(location.pathname)) return null;
		const el = document.elementFromPoint(innerWidth / 2, Math.min(120, innerHeight / 3))?.closest("#nsk-body-left .content-item[id]");
		return el?.id ? { id: el.id, top: Math.round(el.getBoundingClientRect().top) } : null;
	}
	// 手机历史条目各自保存位置；原生回退偶尔会按重排前的锚点上移 80px，等主布局就绪后校正一次。
	function nsmaxKeepTouchScroll(ctx, media) {
		if (!media.matches) return () => {};
		const key = "__nsmaxTouchScroll", root = document.documentElement;
		const navigation = performance.getEntriesByType("navigation")[0]?.type;
		let storageKey, previous;
		try {
			const state = history.state;
			if (state !== null && (typeof state !== "object" || Array.isArray(state))) return () => {};
			let id = navigation !== "navigate" && typeof state?.[key] === "string" ? state[key] : null;
			if (!id) {
				id = crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
				history.replaceState({ ...state, [key]: id }, "");
			}
			storageKey = "nsmax:touch-scroll:" + id;
			previous = JSON.parse(sessionStorage.getItem(storageKey) || "null");
			const indexKey = "nsmax:touch-scroll:index";
			const stored = JSON.parse(sessionStorage.getItem(indexKey) || "[]");
			const ids = [...(Array.isArray(stored) ? stored : []).filter(value => typeof value === "string" && value !== id), id];
			for (const old of ids.slice(0, -80)) sessionStorage.removeItem("nsmax:touch-scroll:" + old);
			sessionStorage.setItem(indexKey, JSON.stringify(ids.slice(-80)));
		} catch { return () => {}; }
		let restoring = media.matches && performance.getEntriesByType("navigation")[0]?.type === "back_forward" && previous?.href === location.href && previous.width === innerWidth && Number.isFinite(previous.y) && previous.y >= 0;
		let cancelled = false, frame = 0, timer = 0, lastSaved = 0, trail = 0;
		// 离页（pagehide）那一刻浏览器已经不排版了，取不到屏幕上的楼层：沿用同一位置上次量到的
		let lastAnchor = null;
		const save = (leaving = false) => {
			if ((!leaving && !media.matches) || restoring || root.hasAttribute("data-nsmax-mobile-lock")) return;
			try {
				let anchor = leaving ? null : nsmaxTouchScrollAnchor();
				if (anchor) lastAnchor = { y: scrollY, anchor };
				else if (lastAnchor && Math.abs(lastAnchor.y - scrollY) < 2) anchor = lastAnchor.anchor;
				// history.state 只保存条目标识；滚动位置更新单独写入会话缓存。
				sessionStorage.setItem(storageKey, JSON.stringify({ href: location.href, x: scrollX, y: scrollY, width: innerWidth, anchor }));
				lastSaved = Date.now();
			} catch {}
		};
		nsmaxKeepTouchScroll.save = save;
		const observer = new MutationObserver(() => schedule());
		// 要滚到哪：记下的那一层楼还在就按它对齐，否则（自动翻页接上来的楼层，返回后没有了）按原来的 scrollY
		const anchored = () => {
			const id = previous?.anchor?.id, el = id ? document.getElementById(id) : null;
			// 藏起来的楼层（返回前拉黑了作者、切到只看楼主）量出来是 0，跟着它会一路往上滚
			return el?.matches(".content-item") && el.getClientRects().length ? el : null;
		};
		const targetY = () => {
			const el = anchored();
			return el ? scrollY + el.getBoundingClientRect().top - previous.anchor.top : previous.y;
		};
		const jump = (y) => {
			const old = root.style.getPropertyValue("scroll-behavior"), priority = root.style.getPropertyPriority("scroll-behavior");
			root.style.setProperty("scroll-behavior", "auto", "important");
			window.scrollTo(Number(previous.x) || 0, y);
			if (old) root.style.setProperty("scroll-behavior", old, priority); else root.style.removeProperty("scroll-behavior");
		};
		// 对齐以后钉住那一层：页面加载完以后再钉 1 秒（晚到的图片、楼层排好变高时跟着补），人一动就撒手，最多 10 秒。
		// 点 iPhone 的状态栏回到顶上、页内查找、读屏滚页面都不给网页发输入事件（2026-12-27）：那一层在页面里没挪、页面却滚开了，就是它们滚的，
		// 也撒手，以前会一帧一帧拽回来。浏览器自己恢复位置也是这样滚一下，所以钉住后先等 0.3 秒再认
		let pinFrame = 0, pinUntil = 0, pinSince = 0, pinY = 0, pinTop = 0;
		const pin = () => {
			cancelAnimationFrame(pinFrame);
			const el = cancelled || performance.now() > pinUntil ? null : anchored();
			if (!el) return;
			const top = el.getBoundingClientRect().top + scrollY;
			if (performance.now() - pinSince > 300 && Math.abs(scrollY - pinY) >= 1 && Math.abs(top - pinTop) < 1) return;
			const y = targetY();
			if (Math.abs(y - scrollY) >= 1) jump(y);
			pinY = scrollY;
			pinTop = top;
			pinFrame = requestAnimationFrame(pin);
		};
		const restore = () => {
			if (!restoring || cancelled || root.hasAttribute("data-nsmax-mounting")) return;
			jump(targetY());
			if (document.readyState === "complete") {
				restoring = false; observer.disconnect(); save();
				if (anchored()) { pinSince = performance.now(); pinUntil = Math.min(pinSince + 1000, pinStarted + 1e4); pin(); }
			}
		};
		const pinStarted = performance.now();
		const schedule = () => {
			if (!restoring || cancelled || root.hasAttribute("data-nsmax-mounting")) return;
			cancelAnimationFrame(frame); clearTimeout(timer);
			frame = requestAnimationFrame(() => { frame = requestAnimationFrame(restore); });
			timer = setTimeout(restore, 160);
		};
		// 手指按下时 pointerdown、touchstart 前后脚各来一次：同一下只记一次（2026-12-14：记一次要量屏幕上是哪一层，两次一样）
		let pressedAt = -1e9;
		const cancel = event => {
			cancelled = true; restoring = false; observer.disconnect(); cancelAnimationFrame(frame); cancelAnimationFrame(pinFrame); clearTimeout(timer);
			if (event.type === "pointerdown" || event.type === "touchstart" || event.type === "keydown" && (event.key === "Enter" || event.key === " ")) {
				if (event.timeStamp - pressedAt > 100) save();
				pressedAt = event.timeStamp;
			}
		};
		for (const type of ["pointerdown", "touchstart", "wheel", "keydown"]) window.addEventListener(type, cancel, { capture: true, passive: true, signal: ctx.signal });
		// 停下 0.3 秒记一次（离页时用的就是停下那一刻的位置和楼层），滚动途中不记；切到后台时也记一次。
		// 「停下 0.3 秒」不再每个滚动事件都清掉重设一次定时器（一秒六十次，2026-12-14）：记下最后一次滚动的时间，到点时还在滚就往后顺延
		let lastScroll = 0;
		const settle = () => {
			const wait = lastScroll + 300 - performance.now();
			if (wait > 1) trail = setTimeout(settle, wait);
			else { trail = 0; save(); }
		};
		window.addEventListener("scroll", () => {
			lastScroll = performance.now();
			if (!trail) trail = setTimeout(settle, 300);
		}, { passive: true, signal: ctx.signal });
		document.addEventListener("visibilitychange", () => {
			if (document.hidden) save();
		}, { signal: ctx.signal });
		if (restoring) {
			observer.observe(root, { attributes: true, attributeFilter: ["data-nsmax-mounting"] });
			window.addEventListener("load", schedule, { once: true, signal: ctx.signal });
			schedule();
		}
		return () => { if (nsmaxKeepTouchScroll.save === save) delete nsmaxKeepTouchScroll.save; observer.disconnect(); cancelAnimationFrame(frame); cancelAnimationFrame(pinFrame); clearTimeout(timer); clearTimeout(trail); };
	}
	function nsmaxMountTouchUi(ctx) {
		const root = document.documentElement;
		const media = matchMedia("(pointer: coarse) and (max-width: 700px), (pointer: coarse) and (max-width: 960px) and (max-height: 600px)");
		const stopScroll = nsmaxKeepTouchScroll(ctx, media);
		const bound = new WeakSet();
		let panel = null, panelMask = null, nativeSearch = null, drawerDrag = false;
		// 切到别的标签时回到顶部。第一次搭侧栏时不写 scrollTop：侧栏刚建好、还没滚过，写它会让浏览器当场把整页样式和排版算一遍（手机首页首帧刚画完时约 50–80ms，4 倍降速）
		const drawerView = (view, resetScroll = true) => {
			if (!panel) return;
			nsmaxSetAttr(panel, "data-nsmax-drawer-view", view);
			for (const button of panel.querySelectorAll(".nsmax-drawer-tabs button")) nsmaxSetAttr(button, "aria-pressed", String(button.dataset.view === view));
			for (const host of panel.querySelectorAll(":scope > [data-drawer-pane]")) host.hidden = host.dataset.drawerPane !== view;
			if (resetScroll) panel.scrollTop = 0;
		};
		const openRow = event => {
			if (!media.matches || event.button !== 0 || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || getSelection()?.isCollapsed === false) return;
			const target = event.target instanceof Element ? event.target : null;
			if (!target || target.closest("a,button,input,textarea,select,[role=button],[contenteditable=true]")) return;
			event.currentTarget.querySelector(".post-title > a")?.click();
		};
		const closeSearch = (focusBack = false) => {
			root.removeAttribute("data-nsmax-search-open");
			if (focusBack) document.getElementById("search-site2")?.blur();
		};
		const closeMenu = () => {
			const mask = panelMask;
			mask?.click();
			if (panel && parseFloat(panel.style.left) === 0) panel.style.left = "-100%";
			if (mask) mask.style.display = "none";
			sync();
			document.querySelector("#toggle-left-panel > a")?.focus({ preventScroll: true });
		};
		const sync = () => {
			if (media.matches) nsmaxThemeRequire("touch");
			if (root.hasAttribute("data-nsmax-touch") !== media.matches) root.toggleAttribute("data-nsmax-touch", media.matches);
			if (!media.matches) {
				closeSearch();
				for (const owner of [...nsmaxMobileScrollOwners]) nsmaxMobileLock(owner, false);
				return;
			}
			nsmaxSyncOverlayViewport();
			for (const owner of [...nsmaxMobileScrollOwners]) if (!owner?.isConnected) nsmaxMobileLock(owner, false);
			const nextPanel = document.getElementById("left-slide-panel");
			if (panel && panel !== nextPanel) { drawerDrag = false; nsmaxMobileLock(panel, false); if (panelMask?.isConnected) { panelMask.style.display = "none"; nsmaxDropAttr(panelMask, "data-nsmax-drawer-mask"); } }
			panel = nextPanel;
			panelMask = panel?.parentElement?.querySelector(".global-mask") || null;
			if (panel && !panel.querySelector(":scope > .nsmax-drawer-head")) {
				panel.tabIndex = -1;
				const head = document.createElement("div"); head.className = "nsmax-drawer-head";
				const label = document.createElement("strong"); label.textContent = "菜单";
				const close = document.createElement("button"); close.type = "button"; close.setAttribute("aria-label", "关闭菜单"); close.append(toolIcon("close"));
				close.addEventListener("click", closeMenu, { signal: ctx.signal });
				head.append(label, close); panel.prepend(head);
				panel.addEventListener("click", event => { if (event.target.closest("a[href]")) closeMenu(); }, { signal: ctx.signal });
				const tabs = document.createElement("div"); tabs.className = "nsmax-drawer-tabs"; tabs.setAttribute("role", "group"); tabs.setAttribute("aria-label", "侧栏内容");
				const config = GM_getValue$1(SETTINGS_KEY, {});
				const views = [["navigation", "导航"]];
				if (location.hostname === "www.nodeseek.com" && config["hot-rankings"]?.enabled !== false && config["hot-rankings"]?.sidebar !== false) views.push(["hot", "热榜"]);
				if (config["sb-recent-visits"]?.enabled !== false) views.push(["recent", "最近浏览"]);
				for (const [view, title] of views) {
					const button = document.createElement("button"); button.type = "button"; button.textContent = title; button.dataset.view = view;
					button.addEventListener("click", () => drawerView(view), { signal: ctx.signal }); tabs.append(button);
					if (view === "navigation") continue;
					const host = document.createElement("div"); host.className = "nsmax-drawer-" + view; host.dataset.drawerPane = view; host.hidden = true;
					if (view === "recent") { const empty = document.createElement("p"); empty.className = "nsmax-drawer-empty"; empty.textContent = "还没有浏览记录，打开帖子后会保存在这里。"; host.append(empty); }
					panel.append(host);
				}
				head.after(tabs); drawerView("navigation", false);
				const boards = panel.querySelector(":scope > .category-mobile");
				if (boards) tabs.after(boards);
				const account = panel.querySelector(":scope > .user-card-container");
				if (account) { const title = document.createElement("h2"); title.className = "nsmax-drawer-section-title"; title.textContent = account.classList.contains("welcome-new") ? "账号" : "我的菜单"; account.prepend(title); }
				const category = panel.querySelector(".category-mobile > div");
				if (category && !category.querySelector('a[href="/"]')) { const all = document.createElement("a"); all.href = "/"; const text = document.createElement("p"); text.textContent = "全部帖子"; all.append(text); category.prepend(all); }
				const tools = document.createElement("div"); tools.className = "nsmax-drawer-tools";
				const settings = document.createElement("button"); settings.type = "button"; settings.textContent = "脚本设置"; settings.append(toolIcon("gear"));
				settings.addEventListener("click", () => { closeMenu(); document.querySelector('[aria-label="NodeSeek Max 设置"]')?.click(); }, { signal: ctx.signal }); tools.append(settings); panel.append(tools);
				panel.addEventListener("keydown", event => {
					if (nsmaxLayers.some(layer => layer.open)) return;
					if (event.key === "Escape" && !event.isComposing && event.keyCode !== 229) { event.preventDefault(); event.stopPropagation(); closeMenu(); }
					if (event.key !== "Tab") return;
					const focusable = [...panel.querySelectorAll('a[href],button:not(:disabled),input,select,textarea,[tabindex="0"]')].filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");
					const first = focusable[0], last = focusable.at(-1);
					if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) { event.preventDefault(); last?.focus(); }
					else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel)) { event.preventDefault(); first?.focus(); }
				}, { signal: ctx.signal });
				// 左右划：面板跟着手指走、遮罩跟着变淡，松手时划得够远或够快就关、不然弹回去（以前要划完松手才一下子收走）。
				// 跟手时写的是 important 的行内 transform，松手撤掉，剩下的一段由样式里的过渡走完
				let swipe = null;
				const drag = (shift) => {
					drawerDrag = true;
					panel.style.setProperty("transition", "none", "important");
					panel.style.setProperty("transform", `translateX(${Math.round(shift)}px)`, "important");
					if (!panelMask) return;
					panelMask.style.setProperty("transition", "none", "important");
					panelMask.style.opacity = String(Math.max(0, 1 + shift / swipe.width));
				};
				const drop = () => {
					swipe = null;
					if (!drawerDrag) return;
					drawerDrag = false;
					for (const element of [panel, panelMask]) for (const name of ["transition", "transform", "opacity"]) element?.style.removeProperty(name);
				};
				panel.addEventListener("touchstart", event => {
					const touch = event.touches[0];
					drop();
					if (event.touches.length === 1 && !event.target.closest("input,textarea,select,[contenteditable=true]")) swipe = { x: touch.clientX, y: touch.clientY, at: event.timeStamp, from: null, width: 300 };
				}, { passive: true, signal: ctx.signal });
				panel.addEventListener("touchmove", event => {
					if (!swipe) return;
					const touch = event.touches[0];
					if (event.touches.length !== 1) { drop(); return; }
					if (swipe.from === null) {
						const dx = touch.clientX - swipe.x, dy = touch.clientY - swipe.y;
						if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
						// 先往上下走的是滚动面板，这一下不再当成左右划
						if (dx > 0 || Math.abs(dx) < Math.abs(dy) * 1.5) { swipe = null; return; }
						swipe.from = touch.clientX;
						swipe.width = panel.offsetWidth || 300;
					}
					drag(Math.min(0, touch.clientX - swipe.from));
				}, { passive: true, signal: ctx.signal });
				panel.addEventListener("touchend", event => {
					const touch = event.changedTouches[0], start = swipe;
					drop();
					if (!start || !touch) return;
					const dx = touch.clientX - start.x, dy = touch.clientY - start.y, quick = dx < -32 && dx / Math.max(1, event.timeStamp - start.at) < -.5;
					if ((dx < -72 || quick) && Math.abs(dx) > Math.abs(dy) * 1.5) closeMenu();
				}, { passive: true, signal: ctx.signal });
				panel.addEventListener("touchcancel", drop, { passive: true, signal: ctx.signal });
			}
			if (panel) {
				const open = parseFloat(panel.style.left) === 0, firstOpen = open && !nsmaxMobileScrollOwners.has(panel);
				panel.inert = !open;
				for (const [name,value] of [["role","dialog"],["aria-label","站点菜单"],["aria-modal",String(open)]]) if (panel.getAttribute(name) !== value) panel.setAttribute(name,value);
				const toggle = document.querySelector("#toggle-left-panel > a");
				if (toggle) for (const [name,value] of [["role","button"],["aria-label","打开菜单"],["aria-expanded",String(open)]]) if (toggle.getAttribute(name) !== value) toggle.setAttribute(name,value);
				if (panelMask) nsmaxSetAttr(panelMask, "data-nsmax-drawer-mask", open ? "open" : "");
				nsmaxMobileLock(panel, open);
				for (const link of panel.querySelectorAll(".category-mobile a[href]")) { const current = new URL(link.href, location.href); const selected = current.pathname === location.pathname && current.search === location.search; if (link.classList.contains("selected") !== selected) link.classList.toggle("selected", selected); if (selected) nsmaxSetAttr(link, "aria-current", "page"); else nsmaxDropAttr(link, "aria-current"); }
				if (firstOpen) panel.focus({ preventScroll: true });
			}
			const search = document.querySelector(".search-overlay");
			if (nativeSearch && nativeSearch !== search) nsmaxMobileLock(nativeSearch, false);
			nativeSearch = search;
			if (search) nsmaxMobileLock(search, !!search.getClientRects().length && getComputedStyle(search).visibility !== "hidden");
			// iOS 对非交互节点不一定派发兼容 click；把监听器绑定到列表行本身，保留行内真实链接的原生行为。
			for (const row of document.querySelectorAll("ul.post-list > li.post-list-item:not(.topic-carousel-item)")) if (!bound.has(row)) { bound.add(row); row.addEventListener("click", openRow, { signal: ctx.signal }); }
			for (const image of document.querySelectorAll("#nsk-body-left article.post-content img")) if (!bound.has(image)) { bound.add(image); image.addEventListener("click", () => {}, { signal: ctx.signal }); }
			const input = document.getElementById("search-site2"), form = input?.closest("form");
			nsmaxSyncMobileNav();
			if (!form || bound.has(form)) return;
			bound.add(form);
			input.enterKeyHint = "search"; input.autocapitalize = "none"; input.setAttribute("aria-label", "搜索帖子或用户");
			const close = document.createElement("button"); close.type = "button"; close.className = "nsmax-search-close"; close.setAttribute("aria-label", "关闭搜索"); close.append(toolIcon("close"));
			close.addEventListener("click", () => closeSearch(true), { signal: ctx.signal }); form.append(close);
			input.addEventListener("focus", () => { if (media.matches) root.setAttribute("data-nsmax-search-open", ""); }, { signal: ctx.signal });
			input.addEventListener("blur", () => { setTimeout(() => { if (!form.contains(document.activeElement)) closeSearch(); }, 0); }, { signal: ctx.signal });
			form.addEventListener("submit", event => {
				if (!media.matches) return;
				event.preventDefault(); event.stopImmediatePropagation();
				const query = input.value.trim();
				if (query) {
					closeSearch();
					location.assign("/search?q=" + encodeURIComponent(query));
				}
			}, { capture: true, signal: ctx.signal });
		};
		const observer = new MutationObserver(records => {
			// 面板正跟着手指走：每一帧写的都是行内 transform，松手时再同步一次
			if (drawerDrag) return;
			if (records.some(r => r.type === "attributes" ? r.target.matches?.("#left-slide-panel,.global-mask,.search-overlay") : [...r.addedNodes,...r.removedNodes].some(n => n.nodeType === 1 && (n.matches?.("#left-slide-panel,.search-overlay") || n.querySelector?.("#left-slide-panel,.search-overlay")))) || [...nsmaxMobileScrollOwners].some(owner => !owner?.isConnected)) sync();
		});
		const observe = () => { observer.disconnect(); if (media.matches) observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] }); };
		observe();
		media.addEventListener("change", () => { observe(); sync(); nsmaxPlaceHeaderButtons(GM_getValue$1(SETTINGS_KEY,{})?.["content-filter"]?.enabled !== false); }, { signal: ctx.signal });
		document.addEventListener("keydown", event => { if (event.key === "Escape" && !event.isComposing && event.keyCode !== 229) closeSearch(true); }, { signal: ctx.signal });
		// iOS Safari 要文档上挂着 touchstart 才会触发 :active，否则手机按下反馈不生效
		document.addEventListener("touchstart", () => {}, { passive: true, signal: ctx.signal });
		document.addEventListener("pointerdown", event => { if (root.hasAttribute("data-nsmax-search-open") && !event.target.closest("form.search-box,form.search-form")) closeSearch(); }, { passive: true, signal: ctx.signal });
		window.addEventListener("pagehide", () => {
			closeSearch();
			if (panel && parseFloat(panel.style.left) === 0) closeMenu();
		}, { signal: ctx.signal });
		// 手机上往下翻时把「回到顶部」收起来，往回翻或到页底再出来：以前它一直浮在右下角，压着正文和回复按钮。
		// 本来就在页面顶上（一屏还没翻过去）时也收着（2026-12-24）：刚打开页面它就压在第几条帖子的右边，点了也没有地方可回。
		// 打开时就收着（first-paint.js），浏览器恢复到页面中间时也是往回翻一下就出来
		let lastY = 0, lastYReady = false, scrollFrame = 0;
		const onScroll = () => {
			// 电脑上（不是手机布局）这个收起用不上：不排帧、不读滚动位置和页面高度（以前每滚一帧都读一次，鼠标下面的行刚换了悬停样式时要当场重算）
			if (scrollFrame || !media.matches && !root.hasAttribute("data-nsmax-scroll-down")) return;
			scrollFrame = requestAnimationFrame(() => {
				scrollFrame = 0;
				const y = scrollY, delta = lastYReady ? y - lastY : 0;
				if (!lastYReady) lastY = y;
				lastYReady = true;
				if (Math.abs(delta) < 8 && y > 0) return;
				const atEnd = y + innerHeight >= document.documentElement.scrollHeight - 24;
				const down = media.matches && (y < 200 || delta > 0 && !atEnd);
				if (root.hasAttribute("data-nsmax-scroll-down") !== down) root.toggleAttribute("data-nsmax-scroll-down", down);
				lastY = y;
			});
		};
		addEventListener("scroll", onScroll, { passive: true, signal: ctx.signal });
		const stop = ctx.watch(sync);
		return () => { stopScroll(); stop(); cancelAnimationFrame(scrollFrame); root.removeAttribute("data-nsmax-scroll-down"); observer.disconnect(); nsmaxMobileLock(panel, false); nsmaxMobileLock(nativeSearch, false); root.removeAttribute("data-nsmax-touch"); root.removeAttribute("data-nsmax-search-open"); document.querySelectorAll(".nsmax-search-close,.nsmax-drawer-head,.nsmax-drawer-tabs,.nsmax-drawer-hot,.nsmax-drawer-recent,.nsmax-drawer-tools").forEach(e=>e.remove()); };
	}
	// 滚动时鼠标下面的东西先不算悬停（2026-11-10，用户：「滑动的时候卡卡的，鼠标不跟手」）。鼠标停着不动、滚轮一滚，内容从鼠标下面
	// 一行行划过，每划过一行浏览器都要给那一行换一次悬停样式、重画一次：列表页 4 倍降速下滚 30 下，鼠标在列表上是样式 165ms、
	// 重画 160ms、分层 215ms，鼠标挪到页面外是 9 / 25 / 45ms——滚动时的开销几乎全在这里。
	// 做法：滚动期间在内容上面盖一层看不见的固定挡板（顶栏、右栏、回到顶部、弹出的卡片都在它上面，照常能用），鼠标落在挡板上，
	// 下面的内容就不再一行行换悬停；停下 0.1 秒撤掉，那时鼠标下面是哪一行就悬停哪一行。只动挡板这一个元素的 display，
	// 不碰 body 的 pointer-events（试过：Chrome 会把整页重画一遍，更慢）。
	// 鼠标真的动了、按下了就马上撤掉；正好按在挡板上的那一下（滚完 0.1 秒内、鼠标没动就点）转给下面的元素，不会点了没反应。
	// 按着鼠标（拖滚动条、拖选文字、中键滚动）时不盖。只在电脑上（能悬停的精确指针）做
	function nsmaxCalmScrollHover(ctx) {
		const fine = matchMedia("(hover: hover) and (pointer: fine)");
		let shield = null, timer = 0, shown = false, pressed = false, driven = -1e9;
		const hide = () => {
			clearTimeout(timer);
			timer = 0;
			if (!shown) return;
			shown = false;
			shield.style.display = "none";
		};
		const options = { passive: true, signal: ctx.signal };
		// 只管人滚出来的（滚轮、触控板、翻页键）：脚本自己跳到某一层、点「回到顶部」那种一步到位的滚动不盖，
		// 不然刚跳过去马上要点的东西会被挡 0.1 秒
		addEventListener("wheel", (event) => { if (!event.ctrlKey) driven = event.timeStamp; }, options);
		// 按键只算真去翻页的：在输入框里打空格、方向键被别的控件自己用掉（拖高输入框的把手、下拉选项）都不算，
		// 不然紧跟着页面自己挪一下也会盖上挡板
		addEventListener("keydown", (event) => {
			if (event.defaultPrevented || !/^(?: |PageUp|PageDown|ArrowUp|ArrowDown|Home|End)$/.test(event.key)) return;
			if (event.target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable=false])")) return;
			driven = event.timeStamp;
		}, options);
		addEventListener("scroll", (event) => {
			if (pressed || !shown && event.timeStamp - driven > 400 || !fine.matches || !document.body) return;
			if (!shield) {
				shield = document.createElement("div");
				shield.className = "nsmax-scroll-shield";
				shield.setAttribute("aria-hidden", "true");
				shield.style.cssText = "position:fixed!important;inset:0!important;z-index:39!important;display:none;margin:0!important;padding:0!important;border:0!important;background:none!important;opacity:1!important;pointer-events:auto!important";
				// 正好按在挡板上：撤掉挡板，把这一下转给下面的元素（左键、没按修饰键的普通点击；其余的只撤挡板）。
				// 按下、拖动、松开都要转（2026-11-12）：以前只转「点一下」，滚完马上按住拖——拖高输入框、拖选一段字——
				// 第一下没反应，要再来一次。按下那一下照浏览器的顺序补发给下面的元素（脚本自己接管拖动的控件从这里开始）；
				// 没人接管、下面又是普通文字，就按鼠标走过的位置把字选上
				const caretAt = (x, y) => {
					if (document.caretRangeFromPoint) { const range = document.caretRangeFromPoint(x, y); return range && [range.startContainer, range.startOffset]; }
					const spot = document.caretPositionFromPoint?.(x, y);
					return spot && [spot.offsetNode, spot.offset];
				};
				shield.addEventListener("pointerdown", (event) => {
					hide();
					if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
					const x = event.clientX, y = event.clientY;
					const target = document.elementFromPoint(x, y);
					if (!target || target === shield) return;
					const init = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: event.screenX, screenY: event.screenY, button: 0, buttons: 1 };
					// 和浏览器一样：pointerdown 被接管了就不再发 mousedown
					let taken = !target.dispatchEvent(new PointerEvent("pointerdown", { ...init, pointerId: event.pointerId, pointerType: event.pointerType, isPrimary: event.isPrimary }));
					if (!taken) taken = !target.dispatchEvent(new MouseEvent("mousedown", init));
					// 链接、图片按住拖是「拖走」不是选字，输入框有自己的选区，这些不代选
					let from = null;
					if (!taken && !target.closest("input, textarea, select, button, a[href], img, [draggable=true], [contenteditable]:not([contenteditable=false])")) {
						const style = getComputedStyle(target);
						if ((style.userSelect || style.webkitUserSelect) !== "none") from = caretAt(x, y);
					}
					let dragged = false;
					const move = (mv) => {
						if (!dragged && Math.abs(mv.clientX - x) <= 4 && Math.abs(mv.clientY - y) <= 4) return;
						dragged = true;
						const to = from && caretAt(mv.clientX, mv.clientY);
						if (to) { try { getSelection().setBaseAndExtent(from[0], from[1], to[0], to[1]); } catch (e) {} }
					};
					// 代选出来的字就在按下的位置，浏览器会当成「按住选中的字往外拖」，拖动一开始就把这次按住取消掉：这次按住期间不让它拖
					const noDrag = (drag) => { if (taken || from) drag.preventDefault(); };
					const done = (up) => {
						for (const type of ["pointermove", "pointerup", "pointercancel"]) removeEventListener(type, type === "pointermove" ? move : done, true);
						removeEventListener("dragstart", noDrag, true);
						if (up.type !== "pointerup" || dragged || Math.abs(up.clientX - x) > 4 || Math.abs(up.clientY - y) > 4) return;
						const now = document.elementFromPoint(up.clientX, up.clientY);
						if (!now || now !== target && !target.contains(now) && !now.contains(target)) return;
						// 真按下去时输入框会拿到焦点，转交的点击不会，这里补上
						target.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])")?.focus();
						target.click();
					};
					addEventListener("pointermove", move, { capture: true, passive: true, signal: ctx.signal });
					addEventListener("dragstart", noDrag, { capture: true, signal: ctx.signal });
					for (const type of ["pointerup", "pointercancel"]) addEventListener(type, done, { capture: true, signal: ctx.signal });
				}, { signal: ctx.signal });
				document.body.append(shield);
			}
			if (!shown) {
				shown = true;
				shield.style.display = "block";
			}
			clearTimeout(timer);
			timer = setTimeout(hide, 100);
		}, options);
		addEventListener("pointermove", (event) => { if (shown && (event.movementX || event.movementY)) hide(); }, { ...options, capture: true });
		addEventListener("pointerdown", (event) => { pressed = true; if (event.target !== shield) hide(); }, { ...options, capture: true });
		for (const type of ["pointerup", "pointercancel"]) addEventListener(type, () => { pressed = false; }, { ...options, capture: true });
		addEventListener("blur", () => { pressed = false; hide(); }, options);
		ctx.signal.addEventListener("abort", () => { hide(); shield?.remove(); shield = null; }, { once: true });
	}
	// 不支持 overscroll-behavior 的浏览器只在右栏边界拦住向外的滚轮。
	// 正常滚动、反向滚动和缩放仍交给浏览器，不写 scrollTop。
	function nsmaxSideWheelBoundary(event) {
		if (!event.deltaY || event.ctrlKey || event.metaKey || event.shiftKey || !event.cancelable || !matchMedia("(min-width: 801px)").matches) return;
		const side = event.currentTarget;
		if (event.deltaY < 0 ? side.scrollTop <= 0 : side.scrollTop + side.clientHeight >= side.scrollHeight - 0.5) event.preventDefault();
	}
	function mountLeanUi(ctx) {
		const editors = new Map();
		const stopTouchUi = nsmaxMountTouchUi(ctx);
		nsmaxActionFeedback(ctx);
		nsmaxWatchMsc(ctx);
		nsmaxWatchFans(ctx);
		nsmaxWatchSpace(ctx);
		nsmaxWatchSetting(ctx);
		nsmaxWatchCredit(ctx);
		nsmaxFloorHover(ctx);
		nsmaxCalmScrollHover(ctx);
		nsmaxPrerenderRows(ctx);
		const nativeSideScroll = CSS.supports("overscroll-behavior-y: contain");
		let wheelSide = null;
		const scan = () => {
			const currentPage = nsmaxPageKind();
			if (document.documentElement.dataset.nsmaxPage !== currentPage) {
				document.documentElement.dataset.nsmaxPage = currentPage;
			}
			if (typeof nsmaxBuildAccountCard === "function") {
				nsmaxTry("nsmaxBuildAccountCard", nsmaxBuildAccountCard);
			}
			nsmaxTry("nsmaxPrizeBadges", nsmaxPrizeBadges);
			// 看不见的记账（记下列表上的回复数、排上要在后台查的抽奖帖）放到空闲时做：页面刚出来那一下少干点活（2026-10-23）
			nsmaxWhenIdle("reply-counts", nsmaxRememberListReplyCounts);
			nsmaxWhenIdle("special-posts", () => nsmaxVerifySpecialPosts(ctx));
			nsmaxTry("nsmaxLotteryView", () => nsmaxLotteryView(ctx));
			nsmaxTry("nsmaxTidySidebar", nsmaxTidySidebar);
			nsmaxTry("nsmaxCleanSearchOverlay", nsmaxCleanSearchOverlay);
			nsmaxTry("nsmaxCleanPostActions", nsmaxCleanPostActions);
			nsmaxTry("nsmaxUpdateNavEssence", nsmaxUpdateNavEssence);
			nsmaxTry("nsmaxSyncMobileNav", nsmaxSyncMobileNav);
			nsmaxTry("nsmaxMarkLevels", nsmaxMarkLevels);
			nsmaxTry("nsmaxSetupMarkdownTabs", nsmaxSetupMarkdownTabs);
			nsmaxTry("nsmaxEnsureNqEntry", nsmaxEnsureNqEntry);
			nsmaxTry("nsmaxTidyPagers", nsmaxTidyPagers);
			nsmaxTry("nsmaxProcessPostListRows", nsmaxProcessPostListRows);
			// 新接上来的列表行、楼层（自动翻页）也在空闲时排好
			if (nsmaxPrerenderKick && document.querySelector(nsmaxPrerenderTargets())) nsmaxTry("nsmaxPrerenderKick", nsmaxPrerenderKick);
			// 只属于某一页的整理，调用前先按地址判断（和各函数开头的判断一样）：别的页面上不调用，浏览器也就不用编译这些大函数
			// （2026-10-23：列表页第一次扫描时光编译这些用不上的函数就要 6ms，CPU 4 倍降速下）
			const path = location.pathname;
			if (path === "/search") nsmaxTry("nsmaxPrepareSearch", nsmaxPrepareSearch);
			if (/^\/space\/\d+/.test(path)) nsmaxTry("nsmaxPrepareSpace", nsmaxPrepareSpace);
			nsmaxTry("nsmaxPrepareBoard", nsmaxPrepareBoard);
			if (/^\/board(?:\/|$)/.test(path)) nsmaxTry("nsmaxCheckinPage", nsmaxCheckinPage);
			if (path === "/progress") nsmaxTry("nsmaxProgressPage", nsmaxProgressPage);
			if (nsmaxIsMemberList(path)) nsmaxTry("nsmaxPrepareFans", nsmaxPrepareFans);
			nsmaxTry("nsmaxPrepareCredit", nsmaxPrepareCredit);
			if (/^\/setting(?:\/|$)/.test(path)) nsmaxTry("nsmaxPrepareSetting", nsmaxPrepareSetting);
			nsmaxTry("nsmaxPrepareSidePage", nsmaxPrepareSidePage);
			if (!nativeSideScroll) {
				const side = document.getElementById("nsk-right-panel-container");
				if (side !== wheelSide) {
					wheelSide?.removeEventListener("wheel", nsmaxSideWheelBoundary);
					side?.addEventListener("wheel", nsmaxSideWheelBoundary, { passive: false, signal: ctx.signal });
					wheelSide = side;
				}
			}
			nsmaxTry("nsmaxTidySiteErrors", nsmaxTidySiteErrors);
			nsmaxTry("nsmaxErrorPage", nsmaxErrorPage);
			if (!unsafeWindow$1.__config__?.user) nsmaxTry("nsmaxGuestPlaceholder", nsmaxGuestPlaceholder);
			nsmaxTry("nsmaxPrepareFriends", nsmaxPrepareFriends);
			if (NSMAX_AUTH_PAGES[path]) nsmaxTry("nsmaxPrepareAuth", nsmaxPrepareAuth);
			if (/^\/notifications?(?:\/|$)/.test(path)) nsmaxTry("nsmaxCleanNotifications", nsmaxCleanNotifications);
			nsmaxTry("nsmaxCleanBadgesAndNotifications", nsmaxCleanBadgesAndNotifications);
			const isPost = /^\/post-\d+/.test(location.pathname);
			if (isPost) {
				nsmaxTry("nsmaxDecoratePostDetail", nsmaxDecoratePostDetail);
				nsmaxTry("nsmaxFinishLuckyPost", nsmaxFinishLuckyPost);
			}
			nsmaxTry("nsmaxTagStructure", nsmaxTagStructure);
			nsmaxTry("nsmaxBuildFooter", nsmaxBuildFooter);
			if (!isPost && !/^\/(?:new|edit)-discussion/.test(location.pathname)) return;
			nsmaxTry("nsmaxClassifyPostImages", nsmaxClassifyPostImages);
			if (isPost) {
				nsmaxTry("nsmaxGroupFloorActions", nsmaxGroupFloorActions);
				nsmaxTry("nsmaxMarkPinnedReplies", nsmaxMarkPinnedReplies);
				nsmaxTry("nsmaxPreparePolls", () => nsmaxPreparePolls(document, ctx.signal));
				nsmaxTry("nsmaxPrepareLottery", nsmaxPrepareLottery);
				nsmaxTry("nsmaxWrapCodeBlocks", nsmaxWrapCodeBlocks);
			}
			// 每个编辑器单独兜着：一个编辑器的结构没见过、整理出错，不影响别的编辑器和后面几步
			for (const editor of document.querySelectorAll(".md-editor")) nsmaxTry("editor", () => {
				if (editors.has(editor)) return;
				if (nsmaxUserscriptsBridge && !nsmaxUserscriptsBridge.available) { editor.setAttribute("data-nsmax-native-editor", ""); return; }
				const body = editor.querySelector("#editor-body") || editor;
				const cm = editor.querySelector(".CodeMirror")?.CodeMirror;
				const input = editor.querySelector("textarea:not(.CodeMirror textarea)");
				if (!cm && !input) return;
				editor.classList.add("nsmax-compact-reply");
				const heading = document.createElement("h2");
				heading.className = "nsmax-editor-heading";
				heading.textContent = isPost ? "发表回复" : "内容";
				const controls = document.createElement("div");
				controls.className = "nsmax-editor-controls";
				const head = document.createElement("div"); head.className = "nsmax-editor-head"; head.append(heading);
				const preview = document.createElement("div");
				preview.className = "nsmax-editor-preview post-content";
				preview.hidden = true;
				preview.setAttribute("aria-label", "回复预览");
				let previewing = false;
				const render = () => {
					if (previewing) {
						preview.replaceChildren(renderMessageMarkdown(cm ? cm.getValue() : input.value));
						nsmaxTagImageLinks(preview);
						nsmaxWrapCodeBlocks(null, preview);
					}
				};
				const action = (label, icon, callback) => {
					const button = document.createElement("button");
					button.type = "button";
					button.title = label;
					button.setAttribute("aria-label", label);
					button.setAttribute("aria-pressed", "false");
					const text = document.createElement("span"); text.className = "nsmax-action-label"; text.textContent = label === "Markdown" ? "使用 Markdown 编辑器" : label === "附件" ? "上传附件" : label;
					button.append(toolIcon(icon), text);
					button.addEventListener("click", () => callback(button), { signal: ctx.signal });
					controls.append(button);
				};
				const setEditorValue = value => {
					if (cm) { cm.setValue(value); cm.refresh(); return; }
					if (!input) return;
					const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
					setter?.call(input, value);
					input.dispatchEvent(new Event("input", { bubbles: true }));
				};
				const insertMarkdown = (prefix, suffix = "", defaultText = "") => {
					if (cm) {
						const selection = cm.getSelection();
						if (selection) {
							cm.replaceSelection(`${prefix}${selection}${suffix}`);
						} else {
							const cursor = cm.getCursor();
							cm.replaceRange(`${prefix}${defaultText}${suffix}`, cursor);
							if (defaultText) {
								cm.setSelection(
									{ line: cursor.line, ch: cursor.ch + prefix.length },
									{ line: cursor.line, ch: cursor.ch + prefix.length + defaultText.length }
								);
							}
						}
						cm.focus();
					} else if (input) {
						// 2026-10-23：都当成一次输入写进去（Ctrl+Z 能撤回）；引用、列表、标题按选中的每一行加前缀，
						// 加粗、斜体、行内代码再点一次取消，链接选中网址就直接包成链接（见 nsmaxPrefixLines / nsmaxToggleWrap / nsmaxInsertLink）
						if (!suffix && ["> ", "- ", "1. ", "### "].includes(prefix)) return nsmaxPrefixLines(input, prefix);
						if (prefix && prefix === suffix) return nsmaxToggleWrap(input, prefix, defaultText);
						if (prefix === "[" && suffix === "](https://)") return nsmaxInsertLink(input);
						const start = input.selectionStart || 0;
						const end = input.selectionEnd || 0;
						const selection = input.value.slice(start, end);
						nsmaxInsertText(input, selection ? `${prefix}${selection}${suffix}` : `${prefix}${defaultText}${suffix}`);
						if (selection) input.setSelectionRange(start + prefix.length, end + prefix.length);
						else if (defaultText) input.setSelectionRange(start + prefix.length, start + prefix.length + defaultText.length);
					}
				};

				const mdeToolbar = document.createElement("div");
				mdeToolbar.className = "nsmax-custom-mde-toolbar";
				mdeToolbar.hidden = true;

				// 图标用主题自己的线条图标（toolIcon）。以前是一排文字符号：B I H ” <> 🔗 🖼️ • 1. ⊞ —，链接和图片是彩色表情，
				// 其余是黑白字符，字符在不同系统的字体里大小、粗细、高低都不一样，一排看下去参差不齐（2026-11-14 逐页看时发现）
				const addMdeTool = (icon, title, onClick) => {
					const btn = document.createElement("button");
					btn.type = "button";
					btn.className = "nsmax-mde-btn";
					btn.title = title;
					btn.setAttribute("aria-label", title);
					btn.append(toolIcon(icon));
					btn.addEventListener("click", e => {
						e.preventDefault();
						onClick();
					}, { signal: ctx.signal });
					mdeToolbar.append(btn);
				};
				const addMdeSep = () => {
					const sep = document.createElement("span");
					sep.className = "nsmax-mde-sep";
					mdeToolbar.append(sep);
				};

				addMdeTool("bold", "粗体", () => insertMarkdown("**", "**", "粗体文本"));
				addMdeTool("italic", "斜体", () => insertMarkdown("*", "*", "斜体文本"));
				addMdeTool("heading", "标题", () => insertMarkdown("### ", "", "标题"));
				addMdeSep();
				addMdeTool("quote", "引用", () => insertMarkdown("> ", "", "引用内容"));
				addMdeTool("code", "代码", () => insertMarkdown("`", "`", "代码"));
				addMdeSep();
				addMdeTool("link", "链接", () => insertMarkdown("[", "](https://)", "链接文本"));
				addMdeTool("image", "图片", () => insertMarkdown("![", "](https://)", "图片描述"));
				addMdeSep();
				addMdeTool("unordered", "无序列表", () => insertMarkdown("- ", "", "列表项"));
				addMdeTool("ordered", "有序列表", () => insertMarkdown("1. ", "", "列表项"));
				addMdeTool("table", "表格", () => insertMarkdown("\n| 表头 1 | 表头 2 |\n| :--- | :--- |\n| 内容 1 | 内容 2 |\n", "", ""));
				addMdeTool("rule", "分割线", () => insertMarkdown("\n\n---\n\n", "", ""));

				action("Markdown", "code", button => {
					const on = editor.classList.toggle("nsmax-editor-tools");
					button.setAttribute("aria-pressed", String(on));
					button.title = on ? "切换到纯文本" : "使用 Markdown 编辑器";
					button.setAttribute("aria-label", button.title);
					button.querySelector(".nsmax-action-label").textContent = button.title;
					mdeToolbar.hidden = !on;
					cm?.refresh();
				});
				// 一键抽奖（2026-10-18 第七批，真的一键）：弹窗里填奖品、中奖人数、开奖时间、从几楼起、能否重复中奖、版块，
				// 点「发布抽奖帖」——标题、正文、版块填进发帖表单，点站点自己的「发布帖子」发出去（内版收费确认等照常由站点弹）；
				// 站点跳到新帖子后，脚本按新帖子的编号生成开奖链接（/lucky?post=…&time=…&count=…&start=…&duplicate=…），
				// 用站点自己的编辑接口补进正文（见 nsmaxFinishLuckyPost）。不用再去开奖页生成链接、回来编辑
				function nsmaxOpenLuckyModal(titleEl, setValueFn, cmInst, inputEl) {
					document.querySelector("dialog.nsmax-lucky-dialog")?.close();
					const make = (tag, className, text) => {
						const el = document.createElement(tag);
						if (className) el.className = className;
						if (text !== undefined) el.textContent = text;
						return el;
					};
					const field = (label, control, hint) => {
						const box = make("label", "nsmax-lucky-field");
						box.append(make("span", "nsmax-lucky-label", label), control);
						if (hint) box.append(make("small", "nsmax-lucky-hint", hint));
						return box;
					};
					const input = (type, value, attrs = {}) => {
						const el = make("input", "nsmax-lucky-input");
						el.type = type;
						el.value = value;
						for (const [key, val] of Object.entries(attrs)) el.setAttribute(key, val);
						return el;
					};
					const pad = (n) => String(n).padStart(2, "0");
					const local = (time) => {
						const date = new Date(time);
						return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
					};
					const nextHour = (hours) => {
						const date = new Date(Date.now() + hours * 36e5);
						date.setMinutes(0, 0, 0);
						return date.getTime() + 36e5;
					};
					const evening = (days) => {
						const date = new Date();
						date.setDate(date.getDate() + days);
						date.setHours(20, 0, 0, 0);
						return date.getTime();
					};
					// 弹窗的头、脚用 div：站点给所有 header / footer 元素套了阴影、#333 灰底和 width:100%（脚栏会比弹窗宽，右边的按钮被切掉）
					const dialog = make("dialog", "nsmax-dialog nsmax-lucky-dialog");
					dialog.setAttribute("aria-label", "一键抽奖");
					const head = make("div", "nsmax-dialog-head");
					const closeButton = make("button", "nsmax-dialog-close");
					closeButton.type = "button";
					closeButton.setAttribute("aria-label", "关闭");
					closeButton.append(toolIcon("close"));
					head.append(make("h3", "", "一键抽奖"), closeButton);
					const body = make("div", "nsmax-dialog-body");
					const intro = make("p", "nsmax-lucky-intro", "点「发布抽奖帖」直接发出去，或先「填入正文」继续贴图再发布。发出去以后脚本按新帖子编号自动补进开奖链接，到时间按回复楼层开奖。");
					const prize = input("text", "", { placeholder: "例如：50 鸡腿 / 香港小鸡一台 / 兑换码", maxlength: "60" });
					const count = input("number", "1", { min: "1", max: "100" });
					const when = input("datetime-local", local(nextHour(24)));
					const presets = make("div", "nsmax-lucky-presets");
					const tonight = new Date().getHours() < 19;
					const presetButtons = [];
					const markPreset = (activeChip) => {
						for (const btn of presetButtons) {
							const on = btn === activeChip;
							nsmaxFlag(btn, "data-active", on);
							btn.setAttribute("aria-pressed", String(on));
						}
					};
					for (const [label, time] of [["24 小时后", () => nextHour(24)], ["48 小时后", () => nextHour(48)], [tonight ? "今晚 20:00" : "明晚 20:00", () => evening(tonight ? 0 : 1)], ["三天后 20:00", () => evening(3)]]) {
						const chip = make("button", "nsmax-lucky-chip", label);
						chip.type = "button";
						chip.setAttribute("aria-pressed", "false");
						chip.addEventListener("click", () => { when.value = local(time()); markPreset(chip); update(); });
						presetButtons.push(chip);
						presets.append(chip);
					}
					markPreset(presetButtons[0]);
					when.addEventListener("input", () => markPreset(null));
					const start = input("number", "1", { min: "1", max: "100000" });
					const once = input("checkbox", "");
					once.checked = true;
					const onceBox = make("label", "nsmax-lucky-check");
					onceBox.append(once, make("span", "", "每人限中一次（同一个人回复多次只算一次）"));
					const rule = input("text", "回复本帖即可参与", { maxlength: "80" });
					const extra = make("textarea", "nsmax-lucky-input nsmax-lucky-extra");
					extra.rows = 3;
					extra.placeholder = "补充说明（可不填），比如奖品详情、发放方式";
					const current = (cmInst ? cmInst.getValue() : inputEl?.value || "").trim();
					if (current && !/开奖链接/.test(current)) extra.value = current;
					const nativeCategory = document.querySelector("#editor select#category");
					const category = make("select", "nsmax-lucky-input");
					for (const option of nativeCategory?.options || []) category.append(new Option(option.textContent.trim(), option.value, false, option.value === nativeCategory.value));
					const titleInput = input("text", "", { maxlength: "120", placeholder: "可自由填写标题（不限是否含「抽奖」）" });
					let titleTouched = false;
					titleInput.addEventListener("input", () => { titleTouched = true; });
					const row = (...children) => {
						const box = make("div", "nsmax-lucky-row");
						box.append(...children);
						return box;
					};
					// 预览：发出去以后帖子里那张抽奖卡片的样子（sb.sb .lottery-widget）
					const preview = make("div", "nsmax-lucky-preview");
					const status = make("p", "nsmax-lucky-error");
					status.setAttribute("role", "alert");
					status.hidden = true;
					// 宽屏两栏：左边表单，右边预览（跟着滚动停在顶上）和说明；窄屏一栏，预览排在表单后面
					const form = make("div", "nsmax-lucky-form");
					const timeField = make("div", "nsmax-lucky-group");
					timeField.append(field("开奖时间", when), presets);
					form.append(
						field("奖品", prize),
						row(field("中奖人数", count), field("从第几楼开始算", start, "楼主是 0 楼，回复从 1 楼开始")),
						timeField,
						onceBox,
						field("参与方式", rule),
						field("补充说明", extra),
						row(field("版块", category), field("标题", titleInput)),
						status
					);
					const side = make("div", "nsmax-lucky-side");
					side.append(make("span", "nsmax-lucky-label", "预览"), preview, intro);
					body.append(form, side);
					const foot = make("div", "nsmax-dialog-foot");
					const cancel = make("button", "nsmax-dialog-button", "取消");
					cancel.type = "button";
					const insert = make("button", "nsmax-dialog-button", "填入正文");
					insert.type = "button";
					const go = make("button", "nsmax-dialog-button primary", "发布抽奖帖");
					go.type = "button";
					foot.append(cancel, insert, go);
					dialog.append(head, body, foot);
					document.body.append(dialog);
					const close = () => dialog.close();
					dialog.addEventListener("close", () => nsmaxRemoveLeft(dialog));
					closeButton.addEventListener("click", close);
					cancel.addEventListener("click", close);
					const values = () => {
						const time = new Date(when.value).getTime();
						const date = new Date(time);
						return {
							prize: prize.value.trim(),
							count: Math.max(1, Math.min(100, Math.floor(Number(count.value) || 1))),
							time,
							when: Number.isFinite(time) ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}` : "",
							start: Math.max(1, Math.floor(Number(start.value) || 1)),
							duplicate: !once.checked,
							rule: rule.value.trim() || "回复本帖即可参与",
							extra: extra.value.trim()
						};
					};
					const update = () => {
						const v = values();
						if (!titleTouched) titleInput.value = v.prize ? `【抽奖】${v.prize}` : "";
						// 和帖子里那张卡片同一个样子（同一个函数生成），倒计时也一样每秒走
						const { card } = nsmaxBuildLotteryCard({ time: v.time, count: v.count, start: v.start, duplicate: v.duplicate, prize: v.prize, preview: true });
						preview.replaceChildren(card);
						nsmaxTrackLottery(card);
					};
					for (const el of [prize, count, when, start, once, rule]) {
						el.addEventListener("input", update);
						el.addEventListener("change", update);
					}
					const applyTemplate = (submitNow) => {
						const v = values();
						const error = !v.prize ? "请填写奖品" : !Number.isFinite(v.time) ? "请选择开奖时间" : v.time <= Date.now() + 6e4 ? "开奖时间要晚于现在" : !category.value ? "请选择版块" : !titleInput.value.trim() ? "请填写标题" : "";
						status.hidden = !error;
						status.textContent = error;
						if (error) return;
						const title = titleInput.value.trim();
						const md = [
							"## 🎁 抽奖",
							"",
							`- **奖品**：${v.prize}`,
							`- **中奖人数**：${v.count} 人`,
							`- **开奖时间**：${v.when}`,
							`- **参与方式**：${v.rule}`,
							`- **规则**：从 ${v.start} 楼起，${v.duplicate ? "可以重复中奖" : "每人限中一次"}`,
							"- **开奖链接**：发布后自动生成",
							...(v.extra ? ["", v.extra] : [])
						].join(String.fromCharCode(10));
						const activeTitle = titleEl || document.querySelector("#mde-title, .post-title-input, [name=title], input[placeholder*='标题']");
						if (activeTitle) {
							const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
							setter?.call(activeTitle, title);
							activeTitle.dispatchEvent(new Event("input", { bubbles: true }));
						}
						setValueFn(md);
						if (nativeCategory && nativeCategory.value !== category.value) {
							nativeCategory.value = category.value;
							nativeCategory.dispatchEvent(new Event("change", { bubbles: true }));
						}
						try {
							localStorage.setItem(NSMAX_LUCKY_PENDING, JSON.stringify({ title, time: v.time, count: v.count, start: v.start, duplicate: v.duplicate, at: Date.now() }));
						} catch {}
						close();
						if (submitNow) {
							// 等编辑器和表单把新内容记进去（站点的标题、正文、版块都是数据绑定）再点站点自己的「发布帖子」
							setTimeout(() => document.querySelector("#editor .md-editor button.submit, #editor .md-editor .submit.btn")?.click(), 60);
						} else {
							nsmaxToast("已填入抽奖模板，补充内容后点「发布帖子」将自动补全开奖链接");
							(cmInst || inputEl)?.focus?.();
						}
					};
					insert.addEventListener("click", () => applyTemplate(false));
					go.addEventListener("click", () => applyTemplate(true));
					update();
					if (typeof dialog.showModal === "function") nsmaxShowDialog(dialog);
					else dialog.setAttribute("open", "");
					prize.focus();
				}
				action("附件", "image", () => (editor.querySelector(".nspp-upload-choose") || editor.querySelector('.mde-toolbar [title="图片"],.mde-toolbar [title="上传图片"]'))?.click());
				action("表情", "smile", button => {
					const on = editor.classList.toggle("nsmax-editor-emoji");
					button.setAttribute("aria-pressed", String(on));
				});
				action("预览", "eye", button => {
					previewing = !previewing;
					preview.hidden = !previewing;
					editor.classList.toggle("nsmax-editor-previewing", previewing);
					button.setAttribute("aria-pressed", String(previewing));
					nsmaxSetText(button.querySelector(".nsmax-action-label"), previewing ? "继续编辑" : "预览");
					render();
					if (!previewing) { cm?.refresh(); (cm || input).focus(); }
				});
				const surface = document.createElement("div");
				surface.className = "nsmax-editor-surface";
				const nativeInput = editor.querySelector(".CodeMirror") || input;
				let pane = nativeInput;
				while (pane.parentElement && pane.parentElement !== body && pane.parentElement !== editor) pane = pane.parentElement;
				// 外框负责圆角和焦点；原生 textarea 单独保留直角绘制区，选中文字的色块不跟着外框裁成圆角。
				if (pane === input) { const frame = document.createElement("div"); frame.className = "nsmax-native-editor-frame"; input.before(frame); frame.append(input); pane = frame; }
				if (pane !== body && pane !== editor) { pane.setAttribute("data-nsmax-editor-pane", ""); pane.before(surface); surface.append(pane, preview); }
				else { body.append(surface); surface.append(preview); }
				// 挪进外框以后每行的左右内边距从 CodeMirror 自带的 4px 变成 0（主题第 34 节），可它早先量好、缓存着的光标位置还按 4px 算：
				// 空着点进去，光标压在提示字「写」上（2026-10-24 反馈，真站上量到光标比提示字靠右 4px）。挪完让它按现在的样式重新量一次，
				// 第一次聚焦时再量一次兜底（站点晚一步改了样式也不怕）
				if (cm) {
					requestAnimationFrame(() => cm.refresh());
					const remeasure = () => { cm.off("focus", remeasure); cm.refresh(); };
					cm.on("focus", remeasure);
				}
				const resize = document.createElement("div");
				resize.className = "nsmax-editor-resize"; resize.tabIndex = 0;
				resize.setAttribute("role","separator"); resize.setAttribute("aria-label","调整输入框高度"); resize.setAttribute("aria-orientation","horizontal");
				let drag;
				// 输入框高度只由 --nsmax-editor-height 决定（主题 CSS 让外框＝这个高度、里面的 CodeMirror / 文本框填满其余部分）。
				// 以前分别给外层、CodeMirror、文本框写同一个像素高度，外框还有内边距和边框，内容比外框高出一截，底边被挤掉。
				const heightBox = () => (pane !== body && pane !== editor ? pane : input) || surface;
				const setHeight = (height, manual = true) => {
					const value = Math.max(120, Math.min(1200, Math.round(height)));
					if (manual) editor.setAttribute("data-nsmax-resized", "");
					editor.style.setProperty("--nsmax-editor-height", value + "px");
					resize.setAttribute("aria-valuenow", String(value));
					cm?.refresh();
				};
				const beginDrag = event => {
					if (event.button !== undefined && event.button !== 0) return;
					event.preventDefault();
					event.stopPropagation();
					drag = { y: event.clientY ?? event.touches?.[0]?.clientY ?? 0, height: heightBox().getBoundingClientRect().height };
					if (event.pointerId !== undefined && typeof resize.setPointerCapture === "function") {
						try { resize.setPointerCapture(event.pointerId); } catch(e) {}
					}
				};
				const moveDrag = event => {
					if (drag) {
						event.preventDefault();
						const cy = event.clientY ?? event.touches?.[0]?.clientY;
						if (cy !== undefined) setHeight(drag.height + cy - drag.y);
					}
				};
				const endDrag = event => {
					if (drag) {
						if (event?.pointerId !== undefined && typeof resize.releasePointerCapture === "function") {
							try { resize.releasePointerCapture(event.pointerId); } catch(e) {}
						}
						drag = undefined;
					}
				};
				resize.addEventListener("pointerdown", beginDrag, { signal: ctx.signal });
				resize.addEventListener("mousedown", beginDrag, { signal: ctx.signal });
				resize.addEventListener("touchstart", beginDrag, { signal: ctx.signal, passive: false });
				for (const type of ["pointermove", "mousemove", "touchmove"]) {
					window.addEventListener(type, moveDrag, { signal: ctx.signal, passive: false });
				}
				for (const type of ["pointerup", "pointercancel", "mouseup", "touchend", "touchcancel"]) {
					window.addEventListener(type, endDrag, { signal: ctx.signal });
				}
				resize.addEventListener("lostpointercapture", endDrag, { signal: ctx.signal });
				resize.addEventListener("keydown",event=>{ if (["ArrowDown","ArrowUp"].includes(event.key)) { event.preventDefault(); setHeight(heightBox().getBoundingClientRect().height+(event.key==="ArrowDown"?30:-30)); } },{signal:ctx.signal});
				surface.append(resize);
				// 标题栏照 sb.sb .reply-panel-head：左边「发表回复」，右边一行弱化小字「说两句」（以前「内容 / 预览」两个胶囊放在这里，标题栏被撑到 53px）
				const status = document.createElement("span");
				status.className = "nsmax-editor-status";
				status.textContent = "说两句";
				head.append(status);
				surface.before(controls, mdeToolbar);
				body.prepend(head);
				const submit = editor.querySelector(".topic-select,.submit-row");
				if (isPost) { const button = editor.querySelector("button.submit,button[type=submit]"); if (button && button.textContent.trim() === "发布评论") button.textContent="回复楼主"; }
				if (!submit) { const footer = document.createElement("div"); footer.className = "submit-row"; editor.append(footer); }
				const submitBtn = editor.querySelector("button.submit,button[type=submit]");
				if (isPost && submitBtn && !editor.querySelector(".nsmax-draft-clear")) {
					const draftClear = document.createElement("button");
					draftClear.type = "button";
					draftClear.className = "nsmax-draft-clear";
					draftClear.textContent = "清空草稿";
					draftClear.hidden = true;
					// 照 sb.sb：先问一句「确定清空草稿？」（站点的确认框，主题按 sb.sb 弹窗排），确定了再清空，下方提示「已清空草稿」
					draftClear.addEventListener("click", () => {
						if (nsmaxComposer?.editing()) return nsmaxComposer.cancelEdit();
						const clear = () => {
							setEditorValue("");
							syncDraft();
							(cm || input)?.focus();
							nsmaxToast("已清空草稿");
						};
						const confirm = unsafeWindow$1.mscConfirm;
						if (typeof confirm === "function") confirm({ title: "确定清空草稿？", subtitle: "已输入的内容将被删除。", okText: "清空草稿", cancelText: "取消", onOk: clear, dismissOverlay: true, closeOnEscape: true });
						else if (window.confirm("确定清空草稿？已输入的内容将被删除。")) clear();
					}, { signal: ctx.signal });
					submitBtn.after(draftClear);
				}
				// 标题栏右边的状态字（sb.sb .reply-status）：平时「说两句」，点了发送「提交中」，发出去（站点清空了编辑器）「已回复」；
				// 站点弹出提示（多半是没发成功，比如字数不够）或 15 秒还没结果就回到「说两句」
				let sendTimer = 0;
				const setStatus = (text) => {
					clearTimeout(sendTimer);
					nsmaxSetOwnText(status, text);
					if (text === "提交中") sendTimer = setTimeout(() => setStatus("说两句"), 15e3);
				};
				if (isPost && submitBtn) {
					submitBtn.addEventListener("click", () => {
						if ((cm ? cm.getValue() : input?.value || "").trim()) setStatus("提交中");
					}, { capture: true, signal: ctx.signal });
					const alerts = new MutationObserver((records) => {
						if (status.textContent !== "提交中") return;
						if (records.some((record) => Array.from(record.addedNodes).some((node) => node instanceof HTMLElement && node.classList.contains("msc-confirm")))) setStatus("说两句");
					});
					alerts.observe(document.body, { childList: true });
					ctx.signal.addEventListener("abort", () => alerts.disconnect(), { once: true });
				}
				// 写了字时状态字换成「已写 N 字」（2026-10-23），清空回到「说两句」；提交中、已回复照旧。
				// 回复某一层时开头站点填的「@某某 [#楼号](链接)」不算字（以前一点回复就显示「已写 57 字」），状态字写「回复 #楼号」
				const syncDraft = () => {
					if (isPost) nsmaxComposer?.typed();
					const value = (cm ? cm.getValue() : input?.value || "").trim();
					const mention = isPost ? nsmaxReplyMention(value) : null;
					const typed = mention ? mention.rest : value;
					const idle = (mention ? `回复 #${mention.floor}` : "") + (mention && typed ? " · " : "") + (typed ? `已写 ${[...typed].length} 字` : mention ? "" : "说两句");
					if (status.textContent === "提交中" && !value) setStatus("已回复");
					else if (status.textContent !== "提交中" && !(status.textContent === "已回复" && !value)) setStatus(idle);
					nsmaxSyncEditorMode();
				};
				// 站点会把这个帖子没发出去的草稿放回编辑器：照 sb.sb 提示一句「已恢复未发出的草稿」。
				// 只在打开页面后、还没动过页面时（不是自己点了引用 / 回复 / 举报填进去的，也不是「直达底部」带过来的）
				if (isPost) {
					let touched = false;
					const touch = () => { touched = true; };
					document.addEventListener("pointerdown", touch, { capture: true, once: true, signal: ctx.signal });
					document.addEventListener("keydown", touch, { capture: true, once: true, signal: ctx.signal });
					const carried = () => {
						try { return !!sessionStorage.getItem("nsmax:carry:" + location.pathname.match(/^\/post-(\d+)/)?.[1]); } catch { return false; }
					};
					let announced = false;
					const announce = () => {
						if (announced || touched || nsmaxReplyArrival || carried() || nsmaxComposer?.recovering() || !(cm ? cm.getValue() : input?.value || "").trim()) return;
						announced = true;
						nsmaxToast("已恢复未发出的草稿");
					};
					setTimeout(announce, 0);
					setTimeout(announce, 1500);
				}
				// 输入框聚焦时暂停评论自动翻页：在底部写回复时，下一页接上来会把回复框往下顶
				const composing = (on) => {
					if (document.documentElement.hasAttribute("data-nsmax-composing") === on) return;
					document.documentElement.toggleAttribute("data-nsmax-composing", on);
					document.dispatchEvent(new Event("nspp:reply-state"));
				};
				// 提示字（sb.sb 同款）：帖子页「写下你的回复…」，发帖 / 编辑页「写下正文…」——所有编辑器都换掉站点自己的
				// 「鼓励友善发言，禁止人身攻击」（以前只换了帖子页，发帖页还是站点的提示）。聚焦输入时提示由主题 CSS 藏起来，不和光标叠在一起
				const hint = isPost ? "写下你的回复…" : "写下正文…";
				if (cm) {
					try { if (cm.getOption("placeholder") !== hint) cm.setOption("placeholder", hint); } catch {}
				} else if (input && (!input.placeholder || /鼓励友善/.test(input.placeholder))) input.placeholder = hint;
				if (isPost) {
					if (cm) {
						cm.on("change", syncDraft);
						cm.on("focus", () => composing(true));
						cm.on("blur", () => composing(false));
					} else if (input) {
						input.addEventListener("input", syncDraft, { signal: ctx.signal });
						input.addEventListener("focus", () => composing(true), { signal: ctx.signal });
						input.addEventListener("blur", () => composing(false), { signal: ctx.signal });
					}
					setTimeout(syncDraft, 0);
				}
				if (!isPost && /^\/new-discussion$/.test(location.pathname) && submitBtn && !editor.querySelector(".nsmax-lucky-trigger")) {
					const luckyBtn = document.createElement("button");
					luckyBtn.type = "button";
					luckyBtn.className = "nsmax-lucky-trigger";
					// 礼物图标也用线条图标（以前是彩色表情 🎁，和旁边的墨色「发布帖子」放在一起很跳）
					const luckyLabel = document.createElement("b"); luckyLabel.textContent = "一键抽奖";
					luckyBtn.append(toolIcon("gift"), luckyLabel);
					luckyBtn.addEventListener("click", () => {
						const titleInput = document.querySelector(".post-title-input,[name=title],input[placeholder*='标题']");
						nsmaxOpenLuckyModal(titleInput, setEditorValue, cm, input);
					});
					submitBtn.before(luckyBtn);
				}
				// 纯文本框（没有 CodeMirror）时：内容超过默认高度就跟着长高（最多 800px），删短了再缩回；用户手动拖过就不再自动改
				// 字只多不少时不用先缩回默认高度再量（2026-11-27）：以前每按一个键都先写一次高度再读 scrollHeight，
				// 回复框连同下面的整块当场重算样式、重排两遍。框里还放得下就什么都不做，放不下直接按内容长高；删了字才缩回去重量
				// 默认高度归主题 CSS 管（2026-12-08）：回复框 150px，手机上发帖 / 编辑帖子约半屏。以前这里写死 150px，
				// 一打字就把手机上半屏高的发帖框压回 150px；现在缩回就是去掉行内的值，让 CSS 的默认值生效
				let measuredLength = 0;
				// 长高时跟住光标（2026-11-27）：框往下长，光标所在的最后一行跟着被推出窗口底边（一次贴进一大段时能推出去好几百像素）。
				// Chromium 下一键只滚一点把光标露出来；Safari（WebKit）光标整个看不见时把它滚到窗口正中，页面一下跳近一屏（CI 量到 936px）。
				// 长高的同时就把框里滚到最后一行、页面滚上去长出来的那一截（最多滚到框底贴窗口底），轮到浏览器跟光标时已经看得见，不用再滚
				const followCaret = (from, to) => {
					if (to <= from || document.activeElement !== input || input.value.indexOf("\n", input.selectionEnd) >= 0) return;
					if (input.scrollHeight > input.clientHeight) input.scrollTop = input.scrollHeight;
					const view = window.visualViewport, bottom = view ? view.offsetTop + view.height : innerHeight;
					const overflow = input.getBoundingClientRect().bottom - bottom;
					// 一步到位：html 上有 scroll-behavior: smooth
					if (overflow > 0) window.scrollBy({ top: Math.min(overflow, to - from), behavior: "instant" });
				};
				const grow = (from, to) => {
					setHeight(to, false);
					followCaret(from, Math.round(to));
				};
				const adjustInputHeight = () => {
					if (!input || cm || editor.hasAttribute("data-nsmax-resized")) return;
					const length = input.value.length;
					const shorter = length < measuredLength;
					measuredLength = length;
					const current = editor.style.getPropertyValue("--nsmax-editor-height");
					if (!length) {
						if (current) editor.style.removeProperty("--nsmax-editor-height");
						return;
					}
					const box = heightBox();
					if (!shorter) {
						if (input.scrollHeight <= input.clientHeight) return;
						const height = box.offsetHeight;
						const needed = input.scrollHeight + (height - input.clientHeight);
						const target = Math.round(Math.min(Math.max(800, height), needed));
						if (current !== target + "px") grow(parseFloat(current) || height, target);
						return;
					}
					if (current) editor.style.removeProperty("--nsmax-editor-height");
					const height = box.offsetHeight;
					const needed = input.scrollHeight + (height - input.clientHeight);
					if (needed > height) grow(parseFloat(current) || height, Math.min(Math.max(800, height), needed));
				};
				// 只在没有内容时回到顶部（有内容时点进去还跳回第一行会很烦）
				input?.addEventListener("focus", () => { if (input && !input.value) input.scrollTop = 0; }, { signal: ctx.signal });
				if (cm) cm.on("change", render);
				else {
					input.addEventListener("input", render, { signal: ctx.signal });
					input.addEventListener("input", adjustInputHeight, { signal: ctx.signal });
					if (input.value) setTimeout(adjustInputHeight, 0);
				}
				editors.set(editor, () => { cm?.off("change", render); head.remove(); controls.remove(); mdeToolbar.remove(); preview.remove(); });
			});
			nsmaxTry("nsmaxSyncEditorMode", nsmaxSyncEditorMode);
			if (!isPost) return;
			nsmaxTry("nsmaxGroupNestedReplies", nsmaxGroupNestedReplies);
			nsmaxTry("nsmaxDecorateFloorBoxes", nsmaxDecorateFloorBoxes);
			nsmaxTry("nsmaxDecorateQuotes", nsmaxDecorateQuotes);
			nsmaxTry("nsmaxBuildAuthorColumns", nsmaxBuildAuthorColumns);
			nsmaxTry("nsmaxLoadAuthorStats", () => nsmaxLoadAuthorStats(ctx));
			nsmaxTry("nsmaxSetupComposer", () => nsmaxSetupComposer(ctx));
			nsmaxTry("nsmaxHandleReplyArrival", nsmaxHandleReplyArrival);
		};
		const stop = ctx.watch(scan);
		let lastRoutePath = location.pathname;
		let lastRouteHref = location.href;
		let routeScanQueued = false;
		const runRouteScan = () => {
			routeScanQueued = false;
			if (ctx.signal.aborted) return;
			const path = location.pathname;
			const samePath = path === lastRoutePath;
			lastRoutePath = path;
			lastRouteHref = location.href;
			// 同路径下仅 hash 变化（个人主页切介绍 / 主题 / 回帖 / 翻页、设置页切分类等）：
			// 只做本页局部整理，不再把整页 30+ 函数的 scan() 同步重跑两三遍（pushState + hashchange 也会合并成一次）
			if (samePath && /^\/space\/\d+/.test(path)) {
				const sel = document.querySelector(".selector");
				if (sel && document.querySelector(".head-container > .nsmax-space-top")) {
					nsmaxTry("nsmaxSyncSpaceSelector", () => nsmaxSyncSpaceSelector(sel));
					return;
				}
			}
			if (samePath && /^\/setting(?:\/|$)/.test(path)) {
				nsmaxTry("nsmaxPrepareSetting", nsmaxPrepareSetting);
				return;
			}
			if (samePath && /^\/post-\d+/.test(path)) {
				if (location.hash === "#nsmax-reply") nsmaxTry("nsmaxHandleReplyArrival", nsmaxHandleReplyArrival);
				return;
			}
			nsmaxTry("scan", scan);
		};
		const onRouteChange = () => {
			if (location.href === lastRouteHref && location.pathname === lastRoutePath) return;
			if (routeScanQueued) return;
			routeScanQueued = true;
			queueMicrotask(runRouteScan);
		};
		window.addEventListener("popstate", onRouteChange, { signal: ctx.signal });
		window.addEventListener("hashchange", onRouteChange, { signal: ctx.signal });
		let origPush, origReplace;
		if (typeof history !== "undefined") {
			origPush = history.pushState;
			origReplace = history.replaceState;
			history.pushState = function() {
				const res = origPush.apply(this, arguments);
				onRouteChange();
				return res;
			};
			history.replaceState = function() {
				const res = origReplace.apply(this, arguments);
				onRouteChange();
				return res;
			};
		}
		return () => {
			stop();
			if (origPush) history.pushState = origPush;
			if (origReplace) history.replaceState = origReplace;
			stopTouchUi();
			for (const dispose of editors.values()) dispose();
			editors.clear();
		};
	}
	var leanUiFeature = { id: "sb-page-controls", defaults: { enabled: true }, mount: mountLeanUi };

	// 帖子列表、帖子、搜索、精华这些页面挂侧栏热榜和最近浏览（与 main 里的 isForum 一致）。
	function nsmaxForumPage(page = location.pathname) {
		return /^\/post-\d+/.test(page) || page === "/" || page === "/search" || /^\/(?:page-\d+|categories\/|award(?:\/|$))/.test(page);
	}
	// 最近浏览按账号分开记。页面解析阶段 __config__ 还没执行（它在页面最后），从站点画好的资料卡里取 UID；
	// 资料卡也还没出来时返回 null（还不知道是谁，先不画）。
	function nsmaxRecentAccount(sidebar) {
		const config = unsafeWindow$1.__config__;
		if (config) return config.user?.member_id ? String(config.user.member_id) : "guest";
		const link = sidebar?.querySelector(".user-card .user-head a[href*='/space/']");
		const id = /\/space\/(\d+)/.exec(link?.getAttribute("href") || "")?.[1];
		if (id) return id;
		return sidebar && !sidebar.querySelector("#usercard-me.skeleton, .user-card .user-stat") ? "guest" : null;
	}
	function nsmaxRecentRecords(account) {
		try {
			const value = JSON.parse(localStorage.getItem("nsmax:recent:" + account) || "[]");
			// v1.9.67 及以前记下的标题可能带着「已回复 / 已参与」小标的字（见 nsmaxRecentWithCurrent），读出来时去掉；
			// 更早按整段 h1 记的还带着站点「只读」小标和它前后的换行缩进（真站 2026-11-29 见到「…公告  \n   只读」）
			return Array.isArray(value) ? value.filter((item) => typeof item?.title === "string" && /^\/post-\d+-\d+$/.test(item.path)).slice(0, 10).map(({ path, title }) => ({ path, title: nsmaxRecentTitle(title.replace(/^(?:已回复|已参与)+(?=\S)/, "").replace(/\s+只读\s*$/, "")) })) : [];
		} catch {
			return [];
		}
	}
	// 标题里的换行、连续空白收成一个空格（站点模板里标题链接前后有换行缩进）
	function nsmaxRecentTitle(text) {
		return text.replace(/\s+/g, " ").trim();
	}
	// 帖子页：当前帖子排到最前（没变时原样返回同一个数组）
	function nsmaxRecentWithCurrent(records) {
		const match = location.pathname.match(/^\/post-(\d+)(?:-\d+)?$/);
		// 只取标题链接的字：h1 里还有脚本加的「已回复 / 已参与」小标，整段 h1 的 textContent 会把它们拼进标题
		// （以前最近浏览里出现「已回复iLatency公测…」）
		const link = document.querySelector(".nsk-post .post-title-link");
		const heading = link ? null : document.querySelector(".nsk-post h1");
		const title = nsmaxRecentTitle(link ? link.textContent : Array.from(heading?.childNodes || []).filter((node) => !(node.nodeType === 1 && /\bnsmax-|\bnsk-badge\b/.test(node.className))).map((node) => node.textContent).join(""));
		if (!match || !title) return records;
		const path = "/post-" + match[1] + "-1";
		return [{ path, title: title.slice(0, 200) }, ...records.filter((item) => item.path !== path)].slice(0, 10);
	}
	function nsmaxRecentPanel() {
		const panel = document.createElement("section");
		panel.className = "nsmax-recent-panel";
		const head = document.createElement("h2");
		head.textContent = "最近浏览";
		// 右上角「清空」：点一下变成「确认清空」，3 秒内再点才清掉（只清本机这个账号的记录）
		const clear = document.createElement("button");
		clear.type = "button";
		clear.className = "nsmax-recent-clear";
		clear.textContent = "清空";
		clear.title = "清空最近浏览记录";
		panel.append(head, clear, document.createElement("ul"));
		return panel;
	}
	// 列表内容和记录一样时不动 DOM（页面解析阶段画好的面板，模块接管时不重画）
	function nsmaxRenderRecent(panel, records) {
		const list = panel.querySelector(":scope > ul");
		if (!list) return;
		// 正在看的这篇标 aria-current（排在最前、字色弱一点），一眼分清「这篇」和「之前看过的」
		const post = location.pathname.match(/^\/post-(\d+)(?:-\d+)?$/);
		const current = post ? "/post-" + post[1] + "-1" : "";
		if (list.children.length === records.length && records.every((record, index) => {
			const link = list.children[index].firstElementChild;
			return link?.getAttribute("href") === record.path && link.textContent === record.title && link.hasAttribute("aria-current") === (record.path === current);
		})) return;
		list.replaceChildren(...records.map((record) => {
			const item = document.createElement("li");
			const link = document.createElement("a");
			link.href = record.path;
			link.textContent = record.title;
			link.title = record.title;
			if (record.path === current) link.setAttribute("aria-current", "page");
			item.append(link);
			return item;
		}));
		if (typeof nsmaxBindPreviewScope === "function") nsmaxBindPreviewScope(panel);
	}
	// 页面解析阶段和资料卡、今日热门一起放进右栏（见 startEarlyPass 的 region("right")）：以前要等模块挂载
	// （真实站点上比其他卡片晚一两秒）才插进来，侧栏一块一块地出现
	function nsmaxEarlyRecentPanel(sidebar) {
		if (!nsmaxForumPage() && !nsmaxSidePage() && !nsmaxNewPostPage() || sidebar.querySelector(".nsmax-recent-panel")) return;
		if (GM_getValue$1(SETTINGS_KEY, {})?.["sb-recent-visits"]?.enabled === false) return;
		const account = nsmaxRecentAccount(sidebar);
		if (!account) return;
		const records = nsmaxRecentWithCurrent(nsmaxRecentRecords(account));
		if (!records.length) return;
		const panel = nsmaxRecentPanel();
		nsmaxRenderRecent(panel, records);
		const hot = sidebar.querySelector(":scope > .nsmax-hot-panel");
		if (hot) hot.after(panel);
		else sidebar.append(panel);
	}

	var recentVisitsFeature = {
		id: "sb-recent-visits", defaults: { enabled: true }, mount(ctx) {
			const account = nsmaxRecentAccount(null) || "guest";
			const key = "nsmax:recent:" + account;
			let records = nsmaxRecentRecords(account);
			const current = nsmaxRecentWithCurrent(records);
			if (current !== records) {
				records = current;
				try { localStorage.setItem(key, JSON.stringify(records)); } catch {}
			}
			let panel;
			const render = () => {
				const sidebar = document.getElementById("nsk-right-panel-container") || (nsmaxTouchLayout() ? document.querySelector("#left-slide-panel .nsmax-drawer-recent") : null);
				if (!sidebar) return;
				if (!records.length) { panel?.remove(); panel = null; nsmaxDropAttr(sidebar, "data-nsmax-recent-ready"); return; }
				// 页面解析阶段已经画好的面板原地接管
				panel ||= sidebar.querySelector(":scope > .nsmax-recent-panel") || nsmaxRecentPanel();
				const hot = sidebar.querySelector(".nsmax-hot-panel");
				if (hot && hot.nextElementSibling !== panel) hot.after(panel);
				else if (!panel.isConnected) sidebar.append(panel);
				nsmaxRenderRecent(panel, records);
				nsmaxSetAttr(sidebar, "data-nsmax-recent-ready", "");
			};
			const stop = ctx.watch(render);
			window.addEventListener("storage", event => { if (event.key === key) { records = nsmaxRecentRecords(account); render(); } }, { signal: ctx.signal });
			let confirmTimer = 0;
			document.addEventListener("click", event => {
				const button = event.target.closest?.(".nsmax-recent-clear");
				if (!button) return;
				event.preventDefault();
				if (!button.hasAttribute("data-confirm")) {
					button.setAttribute("data-confirm", "");
					button.textContent = "确认清空";
					clearTimeout(confirmTimer);
					confirmTimer = setTimeout(() => { button.removeAttribute("data-confirm"); button.textContent = "清空"; }, 3000);
					return;
				}
				clearTimeout(confirmTimer);
				records = [];
				try { localStorage.setItem(key, "[]"); } catch {}
				render();
				for (const stale of document.querySelectorAll(".nsmax-recent-panel")) stale.remove();
			}, { signal: ctx.signal });
			return () => { stop(); panel?.remove(); };
		}
	};

	// 看过的帖子变灰（2026-11-28 加回，用户：「已读之后帖子变成灰色」「不要用以前的问题让我彻底忧虑」）：列表里打开看过的帖子，
	// 标题换成次一级的字色（主题 design.css「看过的帖子」）。以前两回的问题都避开：
	// - 浏览器的 :visited（v1.8.38 关掉）：按完整网址算，帖子第 2 页、带 #楼号 的地址各算各的，别的设备同步来的、浏览器预渲染过的也算，
	//   永远不过期；颜色是更浅的弱化色，浅色下一页灰标题像配色错了。现在按帖子编号记，只记这台设备上真看过的
	//   （中键在后台打开、预渲染的页面不可见，切过去看了才算），字色比弱化色深一档，鼠标移上去照常是悬停色；
	// - NodeSeek++ 的阅读历史：`.post-title a` 一律标，帖子页自己的标题也灰了；记录写在油猴存储里，看一篇写一次，
	//   返回上一页就得整页重新加载（v1.8.43）。现在只标列表行，记录只写站点的 localStorage，而且是页面空闲时才写；
	// - 和行里其他整理同一时机标（nsmaxProcessPostListRows：页面解析阶段、自动接上的下一页画出来之前），不会先黑后灰闪一下；
	//   只换字色，行高、折行都不变。从帖子返回（往返缓存）、别的标签页里看了，回到这一页时按新记录重标。
	// 记录：帖子编号用逗号连起来，最早看的在前，最多 5000 篇（约 40KB），再看一次挪到最后
	var NSMAX_READ_KEY = "nsmax:read-posts";
	var NSMAX_READ_LIMIT = 5000;
	var nsmaxReadRaw = null;
	var nsmaxReadIds = null;
	var nsmaxReadOn;
	function nsmaxReadEnabled() {
		if (nsmaxReadOn === undefined) {
			try { nsmaxReadOn = GM_getValue$1(SETTINGS_KEY, {})?.["sb-read-posts"]?.enabled !== false; } catch { nsmaxReadOn = true; }
		}
		return nsmaxReadOn;
	}
	// 读一遍存着的记录，和上次读到的一样就不重新拆；返回记录有没有变
	function nsmaxReadLoad() {
		let raw = "";
		try { raw = localStorage.getItem(NSMAX_READ_KEY) || ""; } catch {}
		if (nsmaxReadIds && raw === nsmaxReadRaw) return false;
		nsmaxReadRaw = raw;
		nsmaxReadIds = new Set(raw ? raw.split(",") : []);
		return true;
	}
	function nsmaxMarkReadRow(row) {
		if (!nsmaxReadEnabled()) return;
		if (!nsmaxReadIds) nsmaxReadLoad();
		const id = /\/post-(\d+)/.exec(row.querySelector(".post-title a[href*='/post-']")?.getAttribute("href") || "")?.[1];
		nsmaxFlag(row, "data-nsmax-read", !!id && nsmaxReadIds.has(id));
	}
	function nsmaxMarkReadRows() {
		for (const row of document.querySelectorAll("ul.post-list:not(.topic-carousel-panel)>li.post-list-item")) nsmaxMarkReadRow(row);
	}
	// 帖子页：记下这一篇。页面不可见（中键在后台打开、浏览器预渲染）时先不记，切到这个标签页才算看过
	var nsmaxReadRecorded = false;
	var nsmaxReadWaiting = false;
	function nsmaxRecordReadPost() {
		if (nsmaxReadRecorded || !nsmaxReadEnabled()) return;
		const id = location.pathname.match(/^\/post-(\d+)/)?.[1];
		if (!id) return;
		if (document.visibilityState !== "visible") {
			if (nsmaxReadWaiting) return;
			nsmaxReadWaiting = true;
			document.addEventListener("visibilitychange", function shown() {
				if (document.visibilityState !== "visible") return;
				document.removeEventListener("visibilitychange", shown);
				nsmaxReadWaiting = false;
				nsmaxRecordReadPost();
			});
			return;
		}
		nsmaxReadRecorded = true;
		let raw;
		try { raw = localStorage.getItem(NSMAX_READ_KEY) || ""; } catch { return; }
		// 本来就是最近看的那篇：不用再写
		if (raw === id || raw.endsWith("," + id)) return;
		const ids = raw ? raw.split(",").filter((item) => item !== id && /^\d+$/.test(item)) : [];
		ids.push(id);
		if (ids.length > NSMAX_READ_LIMIT) ids.splice(0, ids.length - NSMAX_READ_LIMIT);
		// 站点的存储满了：丢掉最早的一半再写
		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				localStorage.setItem(NSMAX_READ_KEY, ids.join(","));
				return;
			} catch {
				ids.splice(0, Math.ceil((ids.length - 1) / 2));
			}
		}
	}
	var readPostsFeature = {
		id: "sb-read-posts", defaults: { enabled: true }, mount(ctx) {
			// 帖子页空闲时记（写一次 40KB 的记录不放在首帧前）；还没记上就离开（马上点了返回）时离页前补记
			if (/^\/post-\d+/.test(location.pathname)) {
				nsmaxWhenIdle("read-posts", nsmaxRecordReadPost);
				window.addEventListener("pagehide", nsmaxRecordReadPost, { signal: ctx.signal });
			}
			// 别的标签页里看了（storage）、从帖子返回（往返缓存恢复，pageshow）、切回这个标签页：记录变了就把这一页的行重标一遍
			const refresh = () => {
				if (document.getElementsByClassName("post-list-item").length && nsmaxReadLoad()) nsmaxMarkReadRows();
			};
			window.addEventListener("storage", (event) => { if (event.key === NSMAX_READ_KEY || event.key === null) refresh(); }, { signal: ctx.signal });
			window.addEventListener("pageshow", (event) => { if (event.persisted) refresh(); }, { signal: ctx.signal });
			document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refresh(); }, { signal: ctx.signal });
			return () => {
				nsmaxReadOn = false;
				for (const row of document.querySelectorAll("li.post-list-item[data-nsmax-read]")) row.removeAttribute("data-nsmax-read");
			};
		}
	};

	// 我的回复（2026-10-18）：列表里回复过的帖子下面一行「我的回复 #4 #22 #32」，帖子评论区最上面也有一行，点了直接跳到那一楼
	// （已经加载出来的楼层就地滚过去）。哪几楼是自己的：看帖子时把这一页里作者是自己的楼层（含楼中楼）记下来，
	// 另外每 10 分钟最多查一次自己最新一页评论（/api/content/list-comments，15 条）合并进来，更早的回帖每分钟往后补一页。
	// 按账号存在本机，最多记 3000 篇帖子
	function nsmaxMyRepliesPost() {
		return Number(location.pathname.match(/^\/post-(\d+)/)?.[1]) || 0;
	}
	// 只缓存帖子已经公开的抽奖规则；标签复用回帖记录，不另发请求。
	var NSMAX_LOTTERY_RULES_KEY = "nsmax:lottery-rules";
	var nsmaxParticipationRules;
	function nsmaxLotteryRules() {
		if (nsmaxParticipationRules) return nsmaxParticipationRules;
		nsmaxParticipationRules = new Map();
		try {
			for (const [post, rules] of Object.entries(JSON.parse(localStorage.getItem(NSMAX_LOTTERY_RULES_KEY) || "{}"))) {
				if (!/^\d+$/.test(post) || !Array.isArray(rules)) continue;
				const valid = rules.filter(rule => Number.isSafeInteger(rule?.start) && rule.start > 0 && Number.isFinite(rule.time) && rule.time > 0).slice(-8);
				if (valid.length) nsmaxParticipationRules.set(post, valid);
			}
		} catch {}
		return nsmaxParticipationRules;
	}
	function nsmaxRememberParticipationRule(href) {
		const params = nsmaxLuckyParams(href);
		const post = params && Number(params.url.searchParams.get("post"));
		if (!Number.isSafeInteger(post) || post <= 0) return;
		const rules = nsmaxLotteryRules(), key = String(post);
		const previous = rules.get(key) || [];
		if (previous.some(rule => rule.start === params.start && rule.time === params.time)) return;
		rules.delete(key);
		rules.set(key, [...previous, { start: params.start, time: params.time }].slice(-8));
		while (rules.size > 400) rules.delete(rules.keys().next().value);
		try { localStorage.setItem(NSMAX_LOTTERY_RULES_KEY, JSON.stringify(Object.fromEntries(rules))); } catch {}
	}
	function nsmaxParticipation(post, floors, confirmed, rule) {
		const key = `${post}:${rule.start}:${rule.time}`;
		const previous = Number(confirmed[key]);
		if (previous >= rule.start && floors.includes(previous)) return { floor: previous, added: false };
		for (const floor of floors) {
			if (!Number.isSafeInteger(floor) || floor < rule.start) continue;
			let at = Date.now();
			if (at > rule.time) {
				if (post !== nsmaxMyRepliesPost()) continue;
				const row = document.getElementById(String(floor));
				if (!row?.matches("li.content-item") || row.querySelector(":scope > .nsk-content-meta-info .author-info a[href*='/space/']")?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1] !== nsmaxMyRepliesUid()) continue;
				at = Date.parse(row.querySelector(":scope > .nsk-content-meta-info time")?.getAttribute("datetime") || "");
			}
			if (!Number.isFinite(at) || at > rule.time) continue;
			confirmed[key] = floor;
			return { floor, added: true };
		}
		return { floor: 0, added: false };
	}
	function nsmaxReplyMarkers(title, post, floors, confirmed) {
		const link = title?.querySelector("a[href*='/post-']");
		if (!link) return false;
		const repliedBadge = nsmaxTopicBadge(title, link, "nsmax-replied-badge", "已回复", !!floors?.length);
		let joined = false, changed = false;
		for (const rule of floors?.length ? nsmaxLotteryRules().get(String(post)) || [] : []) {
			const result = nsmaxParticipation(post, floors || [], confirmed, rule);
			joined ||= !!result.floor;
			changed ||= result.added;
		}
		const badge = nsmaxTopicBadge(title, link, "nsmax-joined-badge", "已参与", joined);
		// 原版顺序：类型标记 → 已参与 → 已回复 → 标题；只在顺序改变时移动。
		if (repliedBadge && repliedBadge.nextElementSibling !== link) link.before(repliedBadge);
		const next = repliedBadge || link;
		if (badge && badge.nextElementSibling !== next) next.before(badge);
		if (badge) nsmaxSetAttr(badge, "title", "本机已记录符合起始楼层及开奖时间的回复；最终以原帖规则为准");
		return changed;
	}
	function nsmaxClearReplyMarkers() {
		for (const el of document.querySelectorAll(".nsmax-my-replies,.nsmax-replied-badge,.nsmax-joined-badge")) el.remove();
		for (const card of document.querySelectorAll(".nsmax-lottery[data-nsmax-mine]")) nsmaxShowLotteryJoined(card, 0);
	}
	// 一行「我的回复 #4 #22 #32」：已经有了、内容也一样就不动
	function nsmaxMyRepliesRow(host, post, floors, before) {
		let el = host.querySelector(":scope > .nsmax-my-replies");
		if (!floors?.length) {
			el?.remove();
			return;
		}
		const here = post === nsmaxMyRepliesPost();
		const loaded = (floor) => here && !!document.getElementById(String(floor))?.matches("li.content-item");
		const sig = floors.join(",") + "|" + floors.filter(loaded).join(",") + "|" + nsmaxCommentsPerPage();
		if (el?.dataset.sig === sig) return;
		if (!el) {
			el = document.createElement("div");
			el.className = "nsmax-my-replies";
			host.insertBefore(el, before?.parentNode === host ? before : null);
		}
		el.dataset.sig = sig;
		const label = document.createElement("span");
		label.className = "nsmax-my-replies-label";
		label.textContent = "我的回复";
		const links = floors.slice(0, 12).map((floor) => {
			const a = document.createElement("a");
			a.href = loaded(floor) ? "#" + floor : footprintHref(post, floor);
			a.textContent = "#" + floor;
			a.title = `我在第 ${floor} 楼的回复`;
			return a;
		});
		el.replaceChildren(label, ...links);
		if (floors.length > 12) {
			const more = document.createElement("span");
			more.className = "nsmax-my-replies-more";
			more.textContent = `等 ${floors.length} 处`;
			el.append(more);
		}
	}
	// 列表里每一篇下面、帖子回复区标题栏里各画一行。parsed：页面解析阶段只动已经解析完的列表行
	// （往还在解析的行里插，站点后面的内容会接在这一行后面）
	// rows：自动翻页刚接上来的行，只画这几行（别的行、帖子页的标题栏都不动）
	function nsmaxMyRepliesRender(posts, parsed, confirmed = {}, rows) {
		let changed = false;
		for (const item of rows || document.querySelectorAll("#nsk-body-left ul.post-list > li.post-list-item")) {
			if (parsed && !parsed(item)) continue;
			const post = Number(item.querySelector(".post-title a[href*='/post-']")?.getAttribute("href")?.match(/\/post-(\d+)/)?.[1]);
			nsmaxMyRepliesRow(item.querySelector(".post-list-content") || item, post, posts[post]);
			if (posts[post]?.length || item.hasAttribute("data-nsmax-reply-marked")) {
				changed = nsmaxReplyMarkers(item.querySelector(".post-title"), post, posts[post], confirmed) || changed;
				nsmaxFlag(item, "data-nsmax-reply-marked", !!posts[post]?.length);
			}
		}
		if (rows) return changed;
		const post = nsmaxMyRepliesPost();
		const floors = (posts[post] || []).slice();
		// 首帧前也读取这一页已经到达的自己的楼层，避免标题标签随后插入造成换行。
		if (parsed && post) {
			const uid = nsmaxMyRepliesUid();
			for (const li of document.querySelectorAll("#nsk-body-left ul.comments li.content-item[id]")) {
				const floor = Number(li.id);
				if (floor > 0 && !floors.includes(floor) && li.querySelector(":scope > .nsk-content-meta-info .author-info a[href*='/space/']")?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1] === uid) floors.push(floor);
			}
			floors.sort((a, b) => a - b);
		}
		if (post) changed = nsmaxReplyMarkers(document.querySelector(".nsk-post > .post-title h1"), post, floors, confirmed) || changed;
		for (const card of document.querySelectorAll(".nsmax-lottery:not([data-nsmax-preview])[data-nsmax-post]")) {
			const id = Number(card.dataset.nsmaxPost), ownFloors = id === post ? floors : posts[id] || [];
			const result = nsmaxParticipation(id, ownFloors, confirmed, { start: Number(card.dataset.nsmaxStart), time: Number(card.dataset.nsmaxTime) });
			changed ||= result.added;
			// 卡片底栏换成「你已参与 · 第 N 楼」，不再显示「回复参与」（以前只在标题栏塞一个「已参与」，按钮照旧）
			nsmaxShowLotteryJoined(card, result.floor);
		}
		const container = document.querySelector("#nsk-body-left .comment-container");
		if (!post || !container) return changed;
		// 放进回复区标题栏，接在「N 条回复」后面（2026-10-24 反馈）：以前单独一行夹在标题栏和回复列表两张卡片中间，
		// 透明底加一条下边线，看着像断开的一截灰条。评论有好几页时标题在上面那排页码里，一样接在标题后面
		const heading = container.querySelector(".nsmax-reply-title");
		if (parsed && !heading) return changed;
		const host = heading?.parentElement || container;
		for (const stray of container.querySelectorAll(".nsmax-my-replies")) if (stray.parentElement !== host) stray.remove();
		nsmaxMyRepliesRow(host, post, floors, heading ? heading.nextSibling : container.firstChild);
		const el = heading && host.querySelector(":scope > .nsmax-my-replies");
		if (el && el.previousElementSibling !== heading) heading.after(el);
		// 标题栏里有这一行时换一种排法（主题 71b；主题里不能用 :has()，会让站点的终端渲染卡死整页）
		if (heading) nsmaxFlag(host, "data-nsmax-my-replies", !!el);
		return changed;
	}
	// 当前账号：站点配置在页面最后才有，解析阶段先用记下的自己的资料（nsmaxStoredAccount）
	function nsmaxMyRepliesUid() {
		return String(unsafeWindow$1.__config__?.user?.member_id || nsmaxStoredAccount().id || "");
	}
	// 页面解析阶段就画（2026-10-24 反馈「加载一卡一卡、卡一下动一下」）：以前等模块启动（第一帧之后）才插，
	// 列表里回复过的那几篇每篇高出 25px，下面整列往下跳一下；手机上帖子页标题栏放不下、这一行换到第二行，回复列表也跟着跳。
	// 记录只读一次（几千篇帖子的记录，每解析一段就读一遍太费）
	var nsmaxMyRepliesEarly;
	var nsmaxMyJoinedEarly;
	// 还不知道是谁（第一次打开，站点配置在页面最后才有）先不记结论，读到配置再来；还没有记录时按空的算，这一页里自己的楼层照样先标上
	// （2026-12-27：以前这两种情况都等模块启动，手机上标题前补「已回复」、评论区补「我的回复」，整页往下掉 57px）
	function nsmaxLoadEarlyMyReplies() {
		if (nsmaxMyRepliesEarly !== undefined) return;
		const uid = nsmaxMyRepliesUid();
		if (!uid) return;
		nsmaxMyRepliesEarly = null;
		try {
			if (typeof myRepliesFeature === "object" && featureEnabled(myRepliesFeature).enabled) {
				const state = featureState("sb-my-replies");
				const posts = state["posts:" + uid];
				nsmaxMyRepliesEarly = posts && typeof posts === "object" && !Array.isArray(posts) ? posts : {};
				const joined = state["joined:" + uid];
				nsmaxMyJoinedEarly = joined && typeof joined === "object" && !Array.isArray(joined) ? joined : {};
			}
		} catch {}
	}
	var nsmaxMyRepliesLiveRender = null;
	function nsmaxEarlyMyReplies(parsed) {
		nsmaxLoadEarlyMyReplies();
		if (nsmaxMyRepliesEarly) nsmaxMyRepliesRender(nsmaxMyRepliesEarly, parsed, nsmaxMyJoinedEarly);
	}
	// 模块没在跑（已经退出登录、设置里关掉了）就不画：以前退回去用打开页面时读的那份记录，退出登录后接上来的行又带上「已回复」
	function nsmaxApplyCachedMyReplies(rows) {
		nsmaxMyRepliesLiveRender?.(rows);
	}
	var myRepliesFeature = {
		id: "sb-my-replies", defaults: { enabled: true }, mount(ctx) {
			const uid = String(unsafeWindow$1.__config__?.user?.member_id || "");
			// 没登录：解析阶段按记下的账号先画了的话收掉
			if (!uid) {
				nsmaxClearReplyMarkers();
				return;
			}
			const key = "posts:" + uid;
			let posts = ctx.get(key);
			if (!posts || typeof posts !== "object" || Array.isArray(posts)) posts = {};
			const joinedKey = "joined:" + uid;
			let confirmed = ctx.get(joinedKey);
			if (!confirmed || typeof confirmed !== "object" || Array.isArray(confirmed)) confirmed = {};
			const persist = (name, value) => nsmaxFeatureStore("sb-my-replies").set(name, value);
			const read = (name) => nsmaxFeatureStore("sb-my-replies").get(name);
			const save = () => {
				const current = nsmaxFeatureStore("sb-my-replies").get(key) || {};
				for (const [post, floors] of Object.entries(current)) if (Array.isArray(floors)) posts[post] = [...new Set([...(posts[post] || []), ...floors])].filter(Number.isSafeInteger).sort((a, b) => a - b);
				const ids = Object.keys(posts);
				if (ids.length > 3000) for (const id of ids.slice(0, ids.length - 3000)) delete posts[id];
				persist(key, posts);
			};
			const add = (post, floor) => {
				if (!Number.isInteger(post) || !Number.isInteger(floor) || post <= 0 || floor <= 0) return false;
				const list = Array.isArray(posts[post]) ? posts[post] : (posts[post] = []);
				if (list.includes(floor)) return false;
				list.push(floor);
				list.sort((a, b) => a - b);
				return true;
			};
			// 这一页里作者是自己的楼层
			const collect = () => {
				const post = nsmaxMyRepliesPost();
				if (!post) return false;
				let added = false;
				for (const li of document.querySelectorAll("#nsk-body-left ul.comments li.content-item[id]")) {
					const href = li.querySelector(":scope > .nsk-content-meta-info .author-info a[href*='/space/']")?.getAttribute("href") || "";
					if (href.match(/\/space\/(\d+)/)?.[1] === uid && add(post, Number(li.id))) added = true;
				}
				return added;
			};
			const render = (rows) => {
				if (!rows && collect()) save();
				if (nsmaxMyRepliesRender(posts, undefined, confirmed, rows)) {
					confirmed = { ...(nsmaxFeatureStore("sb-my-replies").get(joinedKey) || {}), ...confirmed };
					const keys = Object.keys(confirmed);
					if (keys.length > 3000) for (const key of keys.slice(0, keys.length - 3000)) delete confirmed[key];
					persist(joinedKey, confirmed);
				}
			};
			const sync = async () => {
				if (document.hidden || ctx.signal.aborted) return;
				if (Date.now() - (Number(read(key + ":synced")) || 0) < 6e5) return;
				persist(key + ":synced", Date.now());
				try {
					const res = await ctx.request(`/api/content/list-comments?uid=${uid}&page=1`, { signal: ctx.signal });
					let added = false;
					if (res?.success && Array.isArray(res.comments)) for (const comment of res.comments) if (add(Number(comment?.post_id), Number(comment?.floor_id))) added = true;
					if (added) {
						save();
						render();
					}
				} catch {}
			};
			// 更早的回帖慢慢补全（照 NodeSeek++「回帖足迹」的同步，不用手动点）：每次打开页面、距上次超过 1 分钟时
			// 往后多拉一页（第 2 页起，每页 15 条），拉到空页为止；每分钟最多一个请求
			const backfill = async () => {
				if (document.hidden || ctx.signal.aborted || read(key + ":done")) return;
				if (Date.now() - (Number(read(key + ":filled")) || 0) < 6e4) return;
				persist(key + ":filled", Date.now());
				const page = Math.max(2, Number(read(key + ":cursor")) || 2);
				try {
					const res = await ctx.request(`/api/content/list-comments?uid=${uid}&page=${page}`, { signal: ctx.signal });
					if (!res?.success || !Array.isArray(res.comments)) return;
					if (!res.comments.length) {
						persist(key + ":done", true);
						return;
					}
					let added = false;
					for (const comment of res.comments) if (add(Number(comment?.post_id), Number(comment?.floor_id))) added = true;
					persist(key + ":cursor", page + 1);
					if (added) {
						save();
						render();
					}
				} catch {}
			};
			const stop = ctx.watch(() => render());
			nsmaxMyRepliesLiveRender = render;
			window.addEventListener("storage", event => {
				if (event.key !== `nspp:state:${location.hostname}:sb-my-replies` && event.key !== NSMAX_LOTTERY_RULES_KEY) return;
				if (event.key === NSMAX_LOTTERY_RULES_KEY) nsmaxParticipationRules = undefined;
				const state = featureState("sb-my-replies");
				posts = state[key] && typeof state[key] === "object" && !Array.isArray(state[key]) ? state[key] : {};
				confirmed = state[joinedKey] && typeof state[joinedKey] === "object" && !Array.isArray(state[joinedKey]) ? state[joinedKey] : {};
				render();
			}, { signal: ctx.signal });
			const timer = setTimeout(async () => {
				await sync();
				await backfill();
			}, 2e3);
			document.addEventListener("visibilitychange", sync, { signal: ctx.signal });
			return () => {
				if (nsmaxMyRepliesLiveRender === render) nsmaxMyRepliesLiveRender = null;
				stop();
				clearTimeout(timer);
				nsmaxClearReplyMarkers();
			};
		}
	};
	// 站点黑名单（/api/block-list/list）：资料卡的「屏蔽」按钮按它显示「屏蔽 / 已屏蔽」；一个页面只查一次，改过以后重查
	var nsmaxOfficialBlocksCache = null;
	function nsmaxOfficialBlocks() {
		if (!unsafeWindow$1.__config__?.user?.member_id) return Promise.resolve(null);
		return nsmaxOfficialBlocksCache ||= nsmaxFetch("/api/block-list/list", { credentials: "same-origin" }).then((res) => res.json()).then((json) => {
			const rows = Array.isArray(json?.data) ? json.data : [];
			return { ids: new Set(rows.map((row) => String(row?.block_member_id ?? ""))), names: new Set(rows.map((row) => String(row?.block_member_name ?? ""))) };
		}).catch(() => {
			nsmaxOfficialBlocksCache = null;
			return null;
		});
	}
	// 资料卡数据存在本次会话里（sessionStorage，10 分钟）：换了页面再停在同一个人上，卡片马上就是完整的
	var NSMAX_PERSON_CACHE = "nsmax:person:";
	function nsmaxPersonCached(id) {
		try {
			const raw = JSON.parse(sessionStorage.getItem(NSMAX_PERSON_CACHE + id) || "null");
			if (raw && Date.now() - raw.at < 6e5 && raw.data && typeof raw.data === "object") return raw.data;
		} catch {}
		return null;
	}
	// 过期的资料卡缓存以前一直留在 sessionStorage 里（一个人一条、只读不删）：同一个标签页里逛久了能攒几百条，
	// 挤占站点自己的会话存储。每页第一次写的时候顺手清掉过期的，最多留 200 条（2026-11-22）
	var nsmaxPersonSwept = false;
	function nsmaxPersonSweep() {
		if (nsmaxPersonSwept) return;
		nsmaxPersonSwept = true;
		try {
			const entries = [];
			for (let i = 0; i < sessionStorage.length; i++) {
				const key = sessionStorage.key(i);
				if (!key?.startsWith(NSMAX_PERSON_CACHE)) continue;
				let at = 0;
				try { at = Number(JSON.parse(sessionStorage.getItem(key) || "null")?.at) || 0; } catch {}
				entries.push([key, at]);
			}
			const now = Date.now();
			entries.sort((a, b) => b[1] - a[1]);
			entries.forEach(([key, at], index) => { if (index >= 200 || now - at >= 6e5) sessionStorage.removeItem(key); });
		} catch {}
	}
	function nsmaxPersonStore(id, data) {
		nsmaxPersonSweep();
		try { sessionStorage.setItem(NSMAX_PERSON_CACHE + id, JSON.stringify({ at: Date.now(), data })); } catch {}
	}
	function nsmaxPersonForget(id) {
		try { sessionStorage.removeItem(NSMAX_PERSON_CACHE + id); } catch {}
	}
	// 管理记录（2026-10-18 第七批）：站点的管理记录页只给管理员按用户名搜，普通账号搜会提示「Not allowed to search」、页面空白。
	// 这里弹一个窗口，从最新的记录往前翻（接口每页 20 条，站点最多让翻 100 页 = 最近 2000 条），把和这个人有关的列出来：
	// 先翻 10 页（三页一起读），没找全可以「再往前查」；翻过的页这次打开页面期间记着，换一个人查时不重复读。管理员直接按名字搜
	var nsmaxRulingPages = new Map();
	async function nsmaxRulingPage(page, search = "") {
		const key = search ? `${page}?${search}` : String(page);
		const hit = nsmaxRulingPages.get(key);
		if (hit && Date.now() - hit.at < 3e5) return hit.rows;
		const res = await nsmaxFetch(`/api/admin/ruling/page-${page}${search ? "?search=" + encodeURIComponent(search) : ""}`, { credentials: "same-origin" });
		const json = await res.json().catch(() => ({}));
		if (!res.ok || !json?.success) throw new Error(json?.message || `读取失败（${res.status}）`);
		const rows = Array.isArray(json.data) ? json.data : [];
		nsmaxRulingPages.set(key, { at: Date.now(), rows });
		return rows;
	}
	// 处理内容：和站点管理记录页（ruling.js 的 formatAction）同一套写法
	function nsmaxRulingLines(request) {
		let action;
		try { action = typeof request === "string" ? JSON.parse(request) : request || {}; } catch { return []; }
		const lines = [];
		const signed = (value) => `${Number(value) < 0 ? "" : "+"}${value}`;
		if (action.coin) lines.push(`因“${action.coin.reason || ""}”被${signed(action.coin.coin_diff)}鸡腿`);
		if (action.stardust) lines.push(`${signed(action.stardust.stardust_diff)}星辰币`);
		const summary = action.postSummary;
		if (summary) {
			if (summary.title) lines.push(`标题被改为${summary.title}`);
			if (summary.category) lines.push(`移动到 ${unsafeWindow$1.__config__?.allCategory?.find?.((item) => item.key === summary.category)?.cn_text || summary.category} 版块`);
			if (summary.rank !== undefined) lines.push(`阅读权限被改为${summary.rank}`);
			if (summary.locked !== undefined) lines.push(`${summary.locked ? "锁定" : "解锁"}修改`);
			if (summary.award !== undefined) lines.push(`${summary.award ? "" : "取消"}设为推荐阅读`);
		}
		if (action.hideComment) {
			const all = action.target?.uid ? "全部" : "";
			lines.push(`${action.target?.uid ? "用户被" : ""}${action.hideComment.status ? "隐藏" : "取消隐藏"}${all}内容`);
		}
		if (action.pinComment) lines.push(action.pinComment.status ? "置顶评论" : "取消置顶评论");
		if (action.suspend) lines.push(`用户被${action.suspend.status ? `禁言${action.suspend.value}天` : "取消禁言"}`);
		return lines;
	}
	function nsmaxRulingDialog(id, name) {
		document.querySelector("dialog.nsmax-ruling-dialog")?.close();
		const make = (tag, className, text) => {
			const el = document.createElement(tag);
			if (className) el.className = className;
			if (text !== undefined) el.textContent = text;
			return el;
		};
		const dialog = make("dialog", "nsmax-dialog nsmax-ruling-dialog");
		dialog.setAttribute("aria-label", `${name} 的管理记录`);
		// 头、脚用 div：站点给所有 header / footer 元素套了阴影、#333 灰底和 width:100%（脚栏比弹窗宽，右边的按钮被切掉）
		const head = make("div", "nsmax-dialog-head");
		const close = make("button", "nsmax-dialog-close");
		close.type = "button";
		close.setAttribute("aria-label", "关闭");
		close.append(toolIcon("close"));
		head.append(make("h3", "", `${name} 的管理记录`), close);
		const admin = !!unsafeWindow$1.__config__?.user?.isAdmin;
		const body = make("div", "nsmax-dialog-body");
		const intro = make("p", "nsmax-ruling-intro", admin ? "按用户名搜索站点的管理记录。" : "站点只给管理员按用户名搜，这里从最新的管理记录往前找（站点最多能翻到最近 2000 条）。");
		const list = make("ol", "nsmax-ruling-list");
		const empty = make("p", "nsmax-ruling-empty");
		empty.hidden = true;
		body.append(intro, list, empty);
		const foot = make("div", "nsmax-dialog-foot");
		const status = make("span", "nsmax-ruling-status", "正在查找…");
		status.setAttribute("role", "status");
		const more = make("button", "nsmax-dialog-button", "再往前查");
		more.type = "button";
		more.hidden = true;
		const page$ = make("a", "nsmax-dialog-button", "管理记录页");
		page$.href = "/ruling";
		page$.target = "_blank";
		page$.rel = "noopener";
		foot.append(status, more, page$);
		dialog.append(head, body, foot);
		document.body.append(dialog);
		let stopped = false;
		dialog.addEventListener("close", () => { stopped = true; nsmaxRemoveLeft(dialog); });
		dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
		close.addEventListener("click", () => dialog.close());
		const pad = (n) => String(n).padStart(2, "0");
		const when = (value) => {
			const date = new Date(value);
			return Number.isNaN(date.getTime()) ? "" : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
		};
		const render = (row) => {
			const item = make("li", "nsmax-ruling-item");
			const meta = make("div", "nsmax-ruling-meta");
			const time = make("time", "", when(row.created_at));
			time.dateTime = row.created_at || "";
			meta.append(time, make("span", "", `管理员 ${row.admin_member_name || "—"}`));
			const postId = Number(row.post_id), floor = Number(row.floor_index);
			if (postId > 0) {
				const target = make("a", "", floor > 0 ? `帖子 #${floor}` : "帖子");
				target.href = floor > 0 ? footprintHref(postId, floor) : `/post-${postId}-1`;
				target.target = "_blank";
				target.rel = "noopener";
				meta.append(target);
			}
			const lines = nsmaxRulingLines(row.request);
			const action = make("div", "nsmax-ruling-action");
			for (const line of lines.length ? lines : ["（站点没写处理内容）"]) action.append(make("div", "", line));
			item.append(meta, action);
			return item;
		};
		let page = 0, found = 0, scanned = 0, oldest = "", finished = false;
		const mine = (row) => String(row?.target_member_id) === String(id) || row?.target_member_name === name;
		const report = () => {
			const range = oldest ? `（到 ${when(oldest).slice(0, 10)}）` : "";
			status.textContent = `${finished ? "已查完" : "已查"}最近 ${scanned} 条${range}，找到 ${found} 条`;
			empty.hidden = !!found || !finished && page < 10;
			empty.textContent = finished ? "最近的管理记录里没有和 TA 有关的。" : "这段时间里没有和 TA 有关的管理记录，可以「再往前查」。";
		};
		const scan = async (pages) => {
			more.disabled = true;
			const until = Math.min(100, page + pages);
			try {
				while (page < until && !stopped) {
					const batch = [];
					for (let i = 0; i < 3 && page + batch.length < until; i++) batch.push(page + batch.length + 1);
					const results = await Promise.all(batch.map((p) => nsmaxRulingPage(p)));
					if (stopped) return;
					page += batch.length;
					for (const rows of results) {
						scanned += rows.length;
						for (const row of rows) {
							oldest = row.created_at || oldest;
							if (!mine(row)) continue;
							list.append(render(row));
							found++;
						}
					}
					if (results.some((rows) => rows.length < 20) || page >= 100) finished = true;
					report();
					if (finished) break;
				}
			} catch (error) {
				status.textContent = `读取失败：${nsmaxErrorText(error)}`;
			} finally {
				more.disabled = false;
				more.hidden = finished || stopped;
			}
		};
		if (admin) {
			nsmaxRulingPage(1, name).then((rows) => {
				if (stopped) return;
				for (const row of rows) { list.append(render(row)); found++; }
				finished = true;
				page = 1;
				status.textContent = `找到 ${found} 条（站点按用户名搜索的第一页）`;
				empty.hidden = !!found;
				empty.textContent = "没有和 TA 有关的管理记录。";
			}).catch((error) => { status.textContent = `读取失败：${nsmaxErrorText(error)}`; });
		} else scan(10);
		more.addEventListener("click", () => scan(10));
		if (typeof dialog.showModal === "function") nsmaxShowDialog(dialog);
		else dialog.setAttribute("open", "");
		return dialog;
	}
	// 鼠标没动、是页面滚动把链接带到鼠标下面的（浏览器补发的 pointerover / mouseenter）不算悬停（2026-10-23）：
	// 鼠标上一次真的移动以来页面滚过，就是滚动带过来的。比的是滚动位置，不看事件先后（补发的悬停可能比 scroll 事件还早到）。
	// 以前一边滚一边弹预览卡、资料卡，还预取滑过的每个链接，滚动时一下一下地卡。鼠标真的动了再算。
	// 各个悬停功能挂载时先调一次，记下那时的位置（打开页面后鼠标一直没动、只滚了滚轮的也算滚动带过来的）
	// 鼠标停稳了再算悬停（2026-11-23）：资料卡、悬停预取、楼号预览以前从鼠标划进链接起计时（60–140ms），鼠标一路划过列表，
	// 每经过一个名字、头像、时间链接都要弹一次卡片（建卡片、整页排版、分层，CPU 4 倍降速下一张 20–40ms）、发一次请求，划过去就收。
	// 现在计时从鼠标最后一次挪动超过 4px 算起：停在上面照样 60ms 就弹，一路划过去的不弹、不取。只记位置，不读页面
	var nsmaxPointerMovedAt = -1e9, nsmaxPointerX = -1e4, nsmaxPointerY = -1e4, nsmaxPointerTracked = false;
	function nsmaxPointerRestWait(ms) {
		if (!nsmaxPointerTracked) {
			nsmaxPointerTracked = true;
			document.addEventListener("pointermove", (e) => {
				if (e.pointerType === "touch") return;
				const dx = e.clientX - nsmaxPointerX, dy = e.clientY - nsmaxPointerY;
				if (dx * dx + dy * dy <= 16) return;
				nsmaxPointerX = e.clientX;
				nsmaxPointerY = e.clientY;
				nsmaxPointerMovedAt = performance.now();
			}, { capture: true, passive: true });
		}
		return nsmaxPointerMovedAt + ms - performance.now();
	}
	var nsmaxHoverState = null;
	// 滚动位置从鼠标事件本身算（pageY − clientY，事件发出时就定了）：以前在每次鼠标移动、划过时读 scrollX / scrollY，
	// 页面刚改过的话浏览器得当场排一遍版（2026-10-24 量到：切换编辑器后鼠标一动，划过处理里强制排版 440ms，CPU 4 倍降速），
	// 页面加载、整理期间鼠标一动就一帧排好几次版。只在第一次调用（模块启动）时读一次
	// 模块启动时（没有事件）不读 scrollX / scrollY：读它要先把整页样式和排版算完，那时后面的模块还在一个个挂上来、页面一直在变，
	// 以前等「下一帧画完」再读，等到时又已经改过了，帖子页（30 层）4 倍降速下这一读强制排版 40ms 多（2026-11-23 量的，进页面后头
	// 3 秒里最长的一块）。现在根本不读：鼠标真的动之前，只记「从那时起页面滚过没有」（scroll 事件），滚过就是滚动带过来的
	function nsmaxHoverFromScroll(event) {
		const offset = (e) => [e.pageX - e.clientX, e.pageY - e.clientY];
		if (!nsmaxHoverState) {
			const state = nsmaxHoverState = { x: 0, y: 0, known: !!event, scrolled: false };
			if (event) [state.x, state.y] = offset(event);
			else window.addEventListener("scroll", () => { if (!state.known) state.scrolled = true; }, { passive: true });
			document.addEventListener("pointermove", (e) => {
				if (!e.movementX && !e.movementY) return;
				state.known = true;
				[state.x, state.y] = offset(e);
			}, { capture: true, passive: true });
		}
		if (!event) return false;
		const state = nsmaxHoverState;
		if (!state.known) {
			// 鼠标还没真动过：这次悬停在页面滚过之后来的，就是滚动带过来的；以后按这次的位置比
			const scrolled = state.scrolled;
			state.known = true;
			[state.x, state.y] = offset(event);
			return scrolled;
		}
		const [x, y] = offset(event);
		return Math.abs(y - state.y) > 1 || Math.abs(x - state.x) > 1;
	}
	var personHoverFeature = { id: "sb-person-hover", defaults: { enabled: true }, mount(ctx) {
		const cache = new Map(); let pop, anchor, opening, closing, serial = 0;
		const matches = target => {
			const link = target instanceof Element ? target.closest('a[href*="/space/"]:not(.nsmax-person-head a):not(.nsmax-person-foot a):not(#fast-nav-button-group a),.avatar-wrapper a,.info-author a[href*="/space/"],.info-last-commenter a[href*="/space/"],.author-name[href*="/space/"],.post-author[href*="/space/"]') : null;
			if (!link || link.closest(".nsmax-person-pop, .hover-user-card, #fast-nav-button-group, .nsmax-sb-account, #nsk-right-panel-container, .nspp-user-card, .head-container")) return null;
			try { const url = new URL(link.href,location.href); return url.origin === location.origin && /^\/space\/\d+\/?$/.test(url.pathname) ? link : null; } catch { return null; }
		};
		let left = null;
		const hide = () => {
			clearTimeout(opening); clearTimeout(closing); serial++;
			if (pop) { const card = left = pop; nsmaxLeave(card, null, () => card.remove()); }
			pop = null; anchor = null; document.documentElement.removeAttribute("data-nsmax-person-open");
		};
		const closeSoon = () => { if (pop?.querySelector(".nsmax-person-note-form")) return; clearTimeout(opening); clearTimeout(closing); closing = setTimeout(hide,160); };
		const place = (preBox) => { if (!pop || !anchor) return; const box = preBox || anchor.getBoundingClientRect(); pop.style.left = Math.max(8,Math.min(box.left,innerWidth-pop.offsetWidth-8))+"px"; pop.style.top = Math.max(8,Math.min(box.bottom+8,innerHeight-pop.offsetHeight-8))+"px"; };
		const show = async link => {
			const url = new URL(link.href,location.href), id = url.pathname.match(/^\/space\/(\d+)\/?$/)?.[1];
			if (url.origin !== location.origin || !id) return;
			if (anchor === link && pop) { clearTimeout(closing); return; }
			nsmaxTry("nsmaxEnsureOverlayCss", nsmaxEnsureOverlayCss);
			// 换到另一个人：前一张马上让位，不和新的叠在一起
			hide(); if (left) nsmaxLeaveNow(left);
			anchor = link; const ticket = ++serial;
			const owner = link.closest(".content-item,.post-list-item,.user-head");
			const findAvatarSrc = () => {
				return link.querySelector("img")?.src
					|| owner?.querySelector(`a[href*="/space/${id}"] img`)?.src
					|| owner?.querySelector(".avatar-wrapper img, .avatar img, img.avatar")?.src
					|| document.querySelector(`a[href*="/space/${id}"] img, a[href="/space/${id}"] img`)?.src
					|| "";
			};
			let avatarSrc = findAvatarSrc();
			const linkText = link.textContent.trim();
			const name = (!link.querySelector("img") && linkText && !/^用户\s*\d+$/.test(linkText))
				? linkText
				: ((Array.from(owner?.querySelectorAll(`a[href*="/space/${id}"]`) || []).find((a) => !a.querySelector("img")) || owner?.querySelector(".author-name,.info-author a,.Username"))?.textContent.trim()
					|| link.querySelector("img")?.alt
					|| "用户 " + id);
			pop = document.createElement("section"); pop.className = "nsmax-person-pop"; pop.setAttribute("role","dialog"); pop.setAttribute("aria-label",name+" 的资料");
			const header = document.createElement("div"); header.className = "nsmax-person-head";
			let avatar = null;
			if (avatarSrc) {
				avatar = document.createElement("img");
				avatar.src = avatarSrc;
				avatar.alt = "";
				header.append(avatar);
			} else {
				const fallback = document.createElement("div");
				fallback.className = "nsmax-person-avatar-fallback";
				fallback.textContent = (name || "U").trim().slice(0, 1).toUpperCase();
				header.append(fallback);
			}
			// sb.sb .user-card-pop：头部（44px 头像 + 名字，名字下面一行是等级徽章与注册时长；右上角等宽 UID）→
			// 名字那一列下面一排按钮（关注实底，其余细框）→ 3 列统计（1px 分隔线）。sb.sb 的烧饼 / 成长值 / 存款等换成 NodeSeek 有的数据
			const identity = document.createElement("div"); identity.className = "nsmax-person-id";
			const profile = document.createElement("a"); profile.href = "/space/"+id; profile.textContent = name;
			const meta = document.createElement("div"); meta.className = "nsmax-person-meta";
			identity.append(profile, meta);
			const uid = document.createElement("span"); uid.className = "nsmax-person-uid"; uid.textContent = "UID " + id;
			header.append(identity, uid);
			// 2026-10-18 第七批重排：名字下面一排三个一样宽的按钮（关注实底、私信、主页；看自己是 我的主页、个人设置），
			// 「管理记录」「屏蔽」挪到统计下面的底栏（小图标 + 弱化字），五个按钮不再挤在一排
			const actions = document.createElement("div"); actions.className = "nsmax-person-actions";
			const me = unsafeWindow$1.__config__?.user?.member_id;
			const self = !!me && String(me) === String(id);
			let follow = null;
			const setFollowed = on => { if (!follow) return; follow.textContent = on ? "已关注" : "关注"; follow.toggleAttribute("data-on", on); follow.setAttribute("aria-pressed", String(on)); };
			if (me && !self) {
				// 和 NodeSeek 自己的资料卡同一个接口：/api/fans/add 关注、/api/fans/del 取消关注
				follow = document.createElement("button"); follow.type = "button"; follow.className = "nsmax-person-follow"; follow.disabled = true;
				setFollowed(false);
				follow.addEventListener("click", async () => {
					const on = follow.hasAttribute("data-on");
					follow.disabled = true;
					try {
						const res = await fetch(on ? "/api/fans/del" : "/api/fans/add", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ followed_member_id: Number(id) }) });
						// 回的不是数据（验证页、登录页）不算关注上了：以前 res.json() 失败当成 {}，卡片照样改成「已关注」
						const json = await res.json().catch(() => null);
						if (!res.ok || !json || json.success === false) throw new Error(json?.message || (res.ok ? "站点返回的不是数据，可能要重新登录或完成站点验证" : `操作失败（HTTP ${res.status}）`));
						setFollowed(!on);
						cache.delete(id);
						nsmaxPersonForget(id);
					} catch (error) {
						status.textContent = (on ? "取消关注" : "关注") + "失败：" + nsmaxErrorText(error);
						if (!status.isConnected) pop?.append(status);
					} finally { follow.disabled = false; }
				}, { signal: ctx.signal });
				actions.append(follow);
			}
			for (const [label, path] of self ? [["我的主页", "/space/" + id], ["个人设置", "/setting"]] : [["私信", "/notification#/message?mode=talk&to=" + id], ["主页", "/space/" + id]]) { const item = document.createElement("a"); item.href = path; item.textContent = label; actions.append(item); }
			actions.dataset.count = String(actions.childElementCount);
			const foot = document.createElement("div"); foot.className = "nsmax-person-foot";
			// 「管理记录」：站点的管理记录页只给管理员按用户名搜（普通账号会提示 Not allowed to search、页面空白）；
			// 点了弹一个窗口，从最新的管理记录往前找和这个人有关的（见 nsmaxRulingDialog）
			const ruling = document.createElement("button"); ruling.type = "button"; ruling.className = "nsmax-person-ruling";
			ruling.append(toolIcon("balance"), document.createTextNode("管理记录"));
			ruling.addEventListener("click", () => {
				const who = profile.textContent.trim() || name;
				hide();
				nsmaxRulingDialog(id, who);
			}, { signal: ctx.signal });
			foot.append(ruling);
			// 「备注」：在卡片里直接给这个人写本机备注（就是设置「用户备注」里的那一行），名字后面的备注小标跟着变；
			// 编辑时底栏换成输入框，回车保存、Esc 取消，鼠标移出卡片也不收起
			const notes = nsmaxUserNotes;
			if (notes && !self && !/^用户 \d+$/.test(name)) {
				const who = () => profile.textContent.trim() || name;
				const note = document.createElement("button"); note.type = "button"; note.className = "nsmax-person-note";
				const noteLabel = document.createElement("span");
				note.append(toolIcon("note"), noteLabel);
				const setNote = (text) => {
					noteLabel.textContent = text || "备注";
					note.toggleAttribute("data-on", !!text);
					note.title = text ? `备注：${text}（点击修改）` : "写个备注，只保存在这台设备上";
				};
				setNote(notes.get(who()));
				note.addEventListener("click", () => {
					const form = document.createElement("form"); form.className = "nsmax-person-note-form";
					const input = document.createElement("input"); input.type = "text"; input.maxLength = 60; input.value = notes.get(who());
					input.placeholder = "给 " + who() + " 写个备注"; input.setAttribute("aria-label", who() + " 的备注");
					const save = document.createElement("button"); save.type = "submit"; save.textContent = "保存";
					form.append(input, save);
					const close = () => { form.remove(); foot.hidden = false; note.focus({ preventScroll: true }); };
					form.addEventListener("submit", (event) => {
						event.preventDefault();
						if (nsmaxUserNotes?.set(who(), input.value)) setNote(nsmaxUserNotes.get(who()));
						close();
					});
					input.addEventListener("keydown", (event) => {
						if (event.key !== "Escape" || event.isComposing) return;
						event.preventDefault(); event.stopPropagation(); close();
					});
					foot.hidden = true; foot.after(form); input.focus({ preventScroll: true }); input.select();
				}, { signal: ctx.signal });
				foot.append(note);
			}
			// 「屏蔽」：和站点的黑名单连在一起——站点黑名单里加上 / 去掉（/api/block-list/add 按用户名、/del 按 ID），
			// 脚本的屏蔽名单也同步改，他的帖子、回复马上藏起来；先问一句再动手
			if (me && !self) {
				const block = document.createElement("button"); block.type = "button"; block.className = "nsmax-person-block";
				const blockLabel = document.createElement("span");
				block.append(toolIcon("ban"), blockLabel);
				const setBlocked = (on) => { blockLabel.textContent = on ? "已屏蔽" : "屏蔽"; block.toggleAttribute("data-on", on); block.setAttribute("aria-pressed", String(on)); };
				const who = () => profile.textContent.trim() || name;
				setBlocked(!!nsmaxContentFilter?.blocksUser?.(name));
				nsmaxOfficialBlocks().then((list) => { if (list && block.isConnected) setBlocked(list.ids.has(String(id)) || list.names.has(who()) || !!nsmaxContentFilter?.blocksUser?.(who())); });
				block.addEventListener("click", () => {
					const on = block.hasAttribute("data-on");
					const target = who();
					const run = async () => {
						block.disabled = true;
						try {
							const res = await fetch(on ? "/api/block-list/del" : "/api/block-list/add", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(on ? { block_member_id: Number(id) } : { block_member_name: target }) });
							const json = await res.json().catch(() => null);
							if (!res.ok || !json || json.success === false) throw new Error(json?.message || (res.ok ? "站点返回的不是数据，可能要重新登录或完成站点验证" : `操作失败（HTTP ${res.status}）`));
							nsmaxOfficialBlocksCache = null;
							const filter = nsmaxContentFilter;
							if (filter?.setUsers) {
								const users = filter.users().filter((user) => user !== target);
								filter.setUsers(on ? users : [...users, target]);
								if (on) filter.unblockOfficial(target); else filter.blockOfficial(target);
							}
							setBlocked(!on);
							nsmaxToast(on ? `已取消屏蔽 ${target}` : `已屏蔽 ${target}`);
						} catch (error) {
							nsmaxToast((on ? "取消屏蔽" : "屏蔽") + "失败：" + nsmaxErrorText(error), { error: true });
						} finally { block.disabled = false; }
					};
					const confirm = unsafeWindow$1.mscConfirm;
					const title = on ? `取消屏蔽 ${target}？` : `屏蔽 ${target}？`;
					const subtitle = on ? "站点黑名单里去掉，他的帖子和回复重新显示。" : "站点黑名单里也会加上，他的帖子、回复和发给你的通知都会藏起来。";
					if (typeof confirm === "function") confirm({ title, subtitle, okText: on ? "取消屏蔽" : "屏蔽", cancelText: "取消", onOk: run, dismissOverlay: true, closeOnEscape: true });
					else if (window.confirm(title + subtitle)) run();
				}, { signal: ctx.signal });
				foot.append(block);
			}
			// 统计格先按最后的样子摆好（数字位置先放「…」），资料到了只换数字，卡片不变高
			const numbers = document.createElement("dl"); numbers.className = "nsmax-person-stats";
			const cells = {};
			for (const [label, key] of [["鸡腿", "coin"], ["星辰", "stardust"], ["主题", "nPost"], ["回复", "nComment"], ["关注", "follows"], ["粉丝", "fans"]]) {
				const item = document.createElement("div"), term = document.createElement("dt"), value = document.createElement("dd");
				term.textContent = label; value.textContent = "…"; item.append(term, value); numbers.append(item); cells[key] = value;
			}
			const status = document.createElement("p"); status.className = "nsmax-person-status"; status.setAttribute("role","status");
			const anchorRect = anchor.getBoundingClientRect();
			pop.append(header,actions,numbers,foot); pop.addEventListener("pointerenter",()=>clearTimeout(closing),{signal:ctx.signal}); pop.addEventListener("pointerleave",closeSoon,{signal:ctx.signal}); document.body.append(pop); document.documentElement.setAttribute("data-nsmax-person-open",""); place(anchorRect);
			try {
				const data = await personInfo(id);
				if (ticket !== serial || !pop) return;
				profile.textContent = data.member_name || name;
				const liveAvatar = data.avatar || data.avatar_url || findAvatarSrc();
				if (liveAvatar) {
					if (!avatar || !header.contains(avatar)) {
						avatar = document.createElement("img");
						avatar.alt = "";
						const fallback = header.querySelector(".nsmax-person-avatar-fallback");
						if (fallback) fallback.replaceWith(avatar);
						else header.prepend(avatar);
					}
					if (avatar.src !== liveAvatar) avatar.src = liveAvatar;
				}
				if (data.rank !== undefined) {
					const level = document.createElement("span");
					level.className = "nsmax-person-level";
					nsmaxApplyLevel(level, data.rank);
					meta.append(level);
				}
				// 头衔（活跃、管理、骗子、临时禁言……）：接口的 roles 是名称时直接用；页面上这位用户名字后面已有的头衔也算上；
				// 管理员没有对应头衔时补「管理」。最多 4 个，违规类红色、管理类黄色
				const rawRoles = data.roles;
				const roleNames = (Array.isArray(rawRoles) ? rawRoles : typeof rawRoles === "string" ? rawRoles.split(/[,，|\s]+/) : rawRoles && typeof rawRoles === "object" ? Object.values(rawRoles) : [])
					// 接口的 roles 是 {name: "banned", display_text: "违规禁止"}：先用中文显示名；只有英文名时按 NSMAX_ROLE_NAMES 翻成中文，
					// 和页面上同一位用户名字后面的中文头衔合并（2026-11-21 以前同一个头衔中英文各出一个：banned + 违规禁止、fraud + 骗子）
					.map((role) => typeof role === "string" ? role : role?.display_text || role?.displayText || role?.title || role?.label || role?.name || role?.role_name || "")
					.map((text) => NSMAX_ROLE_NAMES[String(text).trim().toLowerCase()] || text)
					.concat(Array.from(owner?.querySelectorAll(".author-info > :is(.role-tag, .user-badge, .nsk-badge):not([data-nsmax-level])") || [], (tag) => tag.textContent))
					.map((text) => String(text).trim())
					.filter((text) => text && text.length <= 8 && !/^\d+$/.test(text) && !/^(楼主|Lv\.?\s*\d+)$/i.test(text));
				if (data.isAdmin && !roleNames.some((text) => /管理/.test(text))) roleNames.unshift("管理");
				for (const text of [...new Set(roleNames)].slice(0, 4)) {
					const role = document.createElement("span");
					role.className = "nsmax-person-role";
					role.dataset.tone = /骗|禁言|封禁|小黑屋|违规|拉黑/.test(text) ? "danger" : /管理|版主|官方/.test(text) ? "staff" : "plain";
					role.textContent = text;
					meta.append(role);
				}
				// 活跃度标签（主题 + 回帖按注册天数折成日均，见 nsmaxActivity）
				nsmaxRenderActivity(meta, data);
				// 注册时长：created_at → 「注册 N 天 / N 个月 / N 年 M 个月」，悬停显示具体日期
				const created = Date.parse(data.created_at || "");
				if (created) {
					const days = Math.max(0, Math.floor((Date.now() - created) / 864e5)), months = Math.floor(days / 30.44);
					const age = document.createElement("span"); age.className = "nsmax-person-age";
					age.textContent = days < 31 ? `注册 ${days} 天` : months < 12 ? `注册 ${months} 个月` : `注册 ${Math.floor(months / 12)} 年${months % 12 ? ` ${months % 12} 个月` : ""}`;
					const d = new Date(created); age.title = `注册于 ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
					meta.append(age);
				}
				// Telegram 联系方式：优先用页面上这个人的签名里见到的，其次看接口返回的签名 / 简介里有没有 t.me 链接；
			// 有就放进资料卡底部一行（和「管理记录 / 屏蔽」同一排，点名字直接打开 Telegram，点「复制」拷到剪贴板）
			const addTelegram = (contacts) => {
				if (!contacts?.length || actions.querySelector(".nsmax-person-tg-btn")) return;
				const tgLink = document.createElement("a");
				tgLink.className = "nsmax-person-tg-btn";
				tgLink.href = contacts[0].href;
				tgLink.target = "_blank";
				tgLink.rel = "noopener noreferrer";
				tgLink.textContent = "TG";
				tgLink.setAttribute("aria-label", "Telegram");
				tgLink.title = contacts[0].handle ? "Telegram：@" + contacts[0].handle : "在 Telegram 里打开";
				const home = Array.from(actions.querySelectorAll("a")).find((item) => item.textContent.trim() === "主页");
				if (home) home.before(tgLink); else actions.append(tgLink);
				actions.dataset.count = String(actions.childElementCount);
				place();
			};
			const fromInfo = nsmaxTelegramContacts(data.signature || data.sign || data.signature_html || data.bio || data.readme || data.intro || "");
			const knownContacts = nsmaxTelegramCache.get(String(id));
			if (fromInfo.length) {
				nsmaxTelegramCache.set(String(id), fromInfo);
				addTelegram(fromInfo);
			} else if (knownContacts) addTelegram(knownContacts);
			// 本机还没记下这个人（列表页、个人主页里常见）：去读他最近一篇主帖的签名，读到了卡片还开着就补上按钮（2026-10-23）
			else nsmaxLookupTelegram(id).then((contacts) => { if (ticket === serial && pop?.isConnected) addTelegram(contacts); });
			if (data.bio && String(data.bio).trim()) { const bio = document.createElement("p"); bio.className = "nsmax-person-bio"; bio.textContent = String(data.bio).trim(); header.after(bio); }
				if (follow) { setFollowed(!!data.followed); follow.disabled = false; }
				const fmt = value => value === undefined || value === null ? "—" : Number(value) >= 1e5 ? (Number(value) / 1e3).toFixed(Number(value) >= 1e6 ? 0 : 1) + "K" : String(value);
				for (const [key, cell] of Object.entries(cells)) cell.textContent = fmt(data[key]);
				place();
			} catch {
				cache.delete(id);
				if (ticket === serial && pop) {
					for (const cell of Object.values(cells)) cell.textContent = "—";
					status.textContent = "暂时无法读取资料，可打开个人主页";
					numbers.after(status);
				}
			}
		};
		// 资料：同一个人 10 分钟内不重复读，存在本次会话里（换了页面再停在同一个人上马上出来）；
		// 直接读、不排进模块的请求队列（帖子页的作者栏同时在读一串资料时，悬停的这一个不用排在后面等）
		function personInfo(id) {
			let entry = cache.get(id);
			if (entry && Date.now() - entry.at < 6e5) return entry.promise;
			const stored = nsmaxPersonCached(id);
			const promise = stored ? Promise.resolve(stored) : nsmaxFetch("/api/account/getInfo/" + id + "?readme=1", { credentials: "same-origin" }).then((res) => res.json()).then((json) => {
				const data = json?.detail || json?.data || {};
				if (json?.success === false || !data || typeof data !== "object") throw new Error(json?.message || "读取失败");
				nsmaxPersonStore(id, data);
				return data;
			});
			entry = { at: Date.now(), promise };
			promise.catch(() => { if (cache.get(id) === entry) cache.delete(id); });
			cache.set(id, entry);
			if (cache.size > 256) cache.delete(cache.keys().next().value);
			return promise;
		}
		// 页面滚动把头像、名字带到鼠标下面的不弹（见 nsmaxHoverFromScroll）：鼠标在上面真的动一下再弹
		nsmaxHoverFromScroll();
		let pendingOver = false;
		document.addEventListener("pointerover",event => {
			if (event.pointerType === "touch") return;
			pendingOver = nsmaxHoverFromScroll(event);
			if (!pendingOver) over(event);
		}, { signal:ctx.signal });
		document.addEventListener("pointermove",event => {
			if (!pendingOver || !(event.movementX || event.movementY) || event.pointerType === "touch") return;
			pendingOver = false;
			over(event);
		}, { passive:true, signal:ctx.signal });
		const over = event => {
			// 手指点按也会触发 pointerover：手机上点头像、名字是要打开主页，不弹资料卡（也不白白请求一次资料）
			if (event.pointerType === "touch") return;
			const link=matches(event.target);
			if (!link || pop?.contains(link) || link.contains(event.relatedTarget)) return;
			clearTimeout(opening);
			clearTimeout(closing);
			// 鼠标在上面停稳 60ms 弹卡片、读资料（一路划过去的不弹也不读，见 nsmaxPointerRestWait）
			nsmaxPointerRestWait(0);
			const rest = () => { const wait = nsmaxPointerRestWait(60); if (wait > 1) opening = setTimeout(rest, wait); else show(link); };
			opening=setTimeout(rest,60);
		};
		document.addEventListener("pointerout",event => { const link=matches(event.target); if (link && !link.contains(event.relatedTarget) && !pop?.contains(event.relatedTarget)) closeSoon(); }, { signal:ctx.signal });
		// 捕获阶段听：点头像的那一下在 document 这里就截住了（见 nsmaxFreeAvatars），冒泡上来的听不到，卡片会留在要离开的那一页上
		document.addEventListener("click",event => { if (pop && !pop.contains(event.target)) hide(); }, { capture:true, signal:ctx.signal });
		// 输入法候选词开着时的 Esc（资料卡里写备注时）只收起候选词，不关卡片
		document.addEventListener("keydown",event => { if (event.key==="Escape" && !event.isComposing && event.keyCode !== 229) hide(); }, { signal:ctx.signal });
		// 往返缓存会连同 DOM 和计时器一起保留；离开时收起卡片、取消尚未完成的弹出，返回后保留原页但不留浮层。
		window.addEventListener("pagehide",hide,{signal:ctx.signal});
		window.addEventListener("scroll",hide,{passive:true,signal:ctx.signal}); window.addEventListener("resize",() => place(),{passive:true,signal:ctx.signal});
		return hide;
	} };
