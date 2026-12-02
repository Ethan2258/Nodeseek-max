	var rankings = {
		hot: "实时热榜",
		daily: "日榜",
		weekly: "周榜"
	};
	function parse(text) {
		const data = JSON.parse(text);
		if (!data || !Array.isArray(data.posts)) throw new Error("热榜数据格式无效");
		const seen = new Set();
		const count = (n) => typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
		const posts = data.posts.flatMap((entry) => {
			const post = entry?.post;
			if (!post || !Number.isSafeInteger(post.id) || post.id <= 0 || typeof post.title !== "string" || !post.title.trim() || seen.has(post.id)) return [];
			seen.add(post.id);
			return [{
				id: post.id,
				title: post.title,
				author: typeof post.author === "string" ? post.author : "",
				views: count(post.views),
				comments: count(post.comments),
				score: count(entry?.score)
			}];
		});
		if (data.posts.length && !posts.length) throw new Error("热榜数据格式无效");
		return {
			posts,
			updated: count(data.updated_at) * 1e3,
			fetched: Date.now()
		};
	}
	function requestRanking(kind, signal) {
		return new Promise((resolve, reject) => {
			if (signal.aborted) {
				reject(new Error("已取消"));
				return;
			}
			const cleanup = () => signal.removeEventListener("abort", cancel);
			const request = _GM_xmlhttpRequest({
				method: "GET",
				url: `https://api.bimg.eu.org/${kind}.json?t=${Date.now()}`,
				anonymous: true,
				timeout: 2e4,
				headers: { Accept: "application/json" },
				onload: (response) => {
					cleanup();
					try {
						if (response.status !== 200) throw new Error(`热榜 HTTP ${response.status}`);
						resolve(parse(response.responseText));
					} catch (error) {
						reject(error);
					}
				},
				onerror: () => {
					cleanup();
					reject(new Error("热榜连接失败"));
				},
				ontimeout: () => {
					cleanup();
					reject(new Error("热榜请求超时"));
				},
				onabort: () => {
					cleanup();
					reject(new Error("已取消"));
				}
			});
			function cancel() {
				request.abort();
			}
			signal.addEventListener("abort", cancel, { once: true });
		});
	}
	var hotRankingTabs = [
		["hot", "实时"],
		["daily", "日榜"],
		["weekly", "周榜"]
	];
	// 实时榜数据约每分钟更新，日榜、周榜变化慢，缓存更久以减少请求。
	var hotMaxAge = (kind) => kind === "hot" ? 6e4 : 3e5;
	// 千位分隔自己拼：toLocaleString("zh-CN") 第一次调用要初始化本地化数字格式，热榜首次渲染因此多卡二十毫秒左右
	var formatHeat = (score) => score >= 1e4 ? `${(score / 1e4).toFixed(1)}万` : String(Math.round(score)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	function relativeUpdate(time) {
		if (!time) return "";
		const minutes = Math.max(0, Math.floor((Date.now() - time) / 6e4));
		return minutes < 1 ? "刚刚更新" : minutes < 60 ? `${minutes} 分钟前更新` : `${Math.floor(minutes / 60)} 小时前更新`;
	}
	// 今日热门在页面解析阶段就按上次的缓存先画出来（和模块挂载后画的一模一样），模块挂载时原地接管（见 mountHotSidebar 的 place）。
	// 以前要等整页解析完（DOMContentLoaded，NodeSeek 上比首屏晚 0.3～0.5 秒）才插进右栏，切换页面时侧栏一块一块「卡着进来」。
	// 只在会挂热榜模块的页面画（帖子列表、帖子、搜索、精华）。没有缓存或缓存超过一天时画和模块一样的骨架行（同样高），
	// 模块挂载后原地换成真正的面板：侧栏三张卡片总是一起出现，之后也不会被撑开
	function nsmaxEarlyHotPanel(sidebar, options) {
		// 脚本补出右栏的几页（发帖、个人主页、签到、管理记录）也一样先放好，见 nsmaxPrepareSidePage
		if (!nsmaxForumPage() && !nsmaxSidePage() && !nsmaxNewPostPage()) return;
		if (sidebar.querySelector(".nsmax-hot-panel")) return;
		const state = featureState("hot-rankings");
		const kind = hotRankingTabs.some(([key]) => key === state.sidebarTab) ? state.sidebarTab : "daily";
		const snapshot = state[`snapshot:${kind}`];
		const cached = !!snapshot && Array.isArray(snapshot.posts) && snapshot.posts.length > 0 && Number.isFinite(snapshot.fetched) && Date.now() - snapshot.fetched < 864e5;
		const count = Math.max(5, Math.min(50, Math.floor(Number(options.sidebarCount) || 10)));
		const filter = GM_getValue$1(SETTINGS_KEY, {})?.["content-filter"] || {};
		const matchers = cached && filter.enabled !== false && filter.mode !== "highlight" ? compileKeywordMatchers(filter.keywords) : [];
		const posts = cached ? snapshot.posts.map((post, index) => ({ ...post, rank: index + 1 })).filter((post) => Number.isSafeInteger(post?.id) && typeof post.title === "string" && !matchers.some((matcher) => matcher.test(post.title))) : [];
		const node = (tag, className, text) => {
			const element = document.createElement(tag);
			if (className) element.className = className;
			if (text !== void 0) element.textContent = text;
			return element;
		};
		const panel = node("section", "nsk-panel nsmax-hot-panel");
		panel.setAttribute("aria-label", "NodeSeek 热榜");
		panel.setAttribute("data-nsmax-hot-early", "");
		const head = node("div", "nsmax-hot-head");
		const icon = node("span", "nsmax-hot-icon");
		icon.append(toolIcon("hot"));
		const title = node("a", "nsmax-hot-title", "今日热门");
		title.href = "https://bimg.eu.org";
		title.target = "_blank";
		title.rel = "noopener noreferrer";
		const refresh = node("button", "nsmax-hot-refresh");
		refresh.type = "button";
		refresh.append(toolIcon("refresh"));
		head.append(icon, title, refresh);
		const tabs = node("div", "nsmax-hot-tabs");
		tabs.setAttribute("role", "tablist");
		const slider = node("span", "nsmax-hot-slider");
		slider.style.setProperty("--nsmax-hot-index", String(hotRankingTabs.findIndex(([key]) => key === kind)));
		tabs.append(slider);
		for (const [key, label] of hotRankingTabs) {
			const button = node("button", "", label);
			button.type = "button";
			button.setAttribute("role", "tab");
			button.dataset.ranking = key;
			button.setAttribute("aria-selected", String(key === kind));
			tabs.append(button);
		}
		const list = node("ol", "nsmax-hot-list");
		for (const post of posts.slice(0, count)) {
			const row = node("li");
			const link = node("a");
			link.href = `/post-${post.id}-1`;
			const rank = node("span", "nsmax-hot-rank", String(post.rank));
			rank.dataset.rank = String(post.rank);
			const views = node("span", "nsmax-hot-count", String(post.views ?? ""));
			link.append(rank, node("span", "nsmax-hot-text", post.title), views);
			row.append(link);
			list.append(row);
		}
		if (cached && !posts.length) list.append(node("li", "nsmax-hot-empty", "热榜里的帖子都已屏蔽"));
		else if (!cached) for (let i = 0; i < count; i++) {
			// 和 mountHotSidebar 的 render() 画的骨架一样
			const row = node("li", "nsmax-hot-skeleton");
			row.setAttribute("aria-hidden", "true");
			const line = node("span", "nsmax-hot-line nspp-sweep-shine");
			line.style.width = `${62 + (i * 17) % 34}%`;
			row.append(node("span", "nsmax-hot-rank nspp-sweep-shine"), line);
			list.append(row);
		}
		const foot = node("div", "nsmax-hot-foot");
		const toggle = node("button", "nsmax-hot-toggle", `展开全部 ${posts.length}`);
		toggle.type = "button";
		toggle.hidden = posts.length <= count;
		foot.append(node("span", "nsmax-hot-status", cached ? relativeUpdate(snapshot.updated || snapshot.fetched) : "正在更新…"), toggle);
		panel.append(head, tabs, list, foot);
		const anchor = sidebar.querySelector(".nsk-panel.quick-access");
		if (anchor?.parentElement) anchor.before(panel);
		else sidebar.prepend(panel);
	}
	// 侧栏热榜面板（合并自「NodeSeek 热榜插件」1.1）：与工具栏热榜弹窗共用同一份缓存与请求。
	function mountHotSidebar(ctx, store) {
		_css(hot_sidebar_default, true);
		const count = Math.max(5, Math.min(50, Math.floor(Number(ctx.get("sidebarCount")) || 10)));
		let kind = "daily";
		let expanded = false;
		let visible = false;
		const panel = document.createElement("section");
		panel.className = "nsk-panel nsmax-hot-panel";
		panel.setAttribute("aria-label", "NodeSeek 热榜");
		const head = document.createElement("div");
		head.className = "nsmax-hot-head";
		const icon = document.createElement("span");
		icon.className = "nsmax-hot-icon";
		icon.append(toolIcon("hot"));
		const title = document.createElement("a");
		title.className = "nsmax-hot-title";
		title.href = "https://bimg.eu.org";
		title.target = "_blank";
		title.rel = "noopener noreferrer";
		title.textContent = "今日热门";
		title.title = "数据来源：bimg.eu.org";
		const refresh = document.createElement("button");
		refresh.type = "button";
		refresh.className = "nsmax-hot-refresh";
		refresh.title = "刷新热榜";
		refresh.setAttribute("aria-label", refresh.title);
		refresh.append(toolIcon("refresh"));
		head.append(icon, title, refresh);
		const tabs = document.createElement("div");
		tabs.className = "nsmax-hot-tabs";
		tabs.setAttribute("role", "tablist");
		tabs.setAttribute("aria-label", "热榜类型");
		const slider = document.createElement("span");
		slider.className = "nsmax-hot-slider";
		slider.setAttribute("aria-hidden", "true");
		tabs.append(slider);
		const tabButtons = hotRankingTabs.map(([key, label]) => {
			const button = document.createElement("button");
			button.type = "button";
			button.setAttribute("role", "tab");
			button.dataset.ranking = key;
			button.textContent = label;
			button.addEventListener("click", () => {
				if (kind === key) return;
				kind = key;
				expanded = false;
				ctx.set("sidebarTab", key);
				render();
				store.load(kind);
			}, { signal: ctx.signal });
			tabs.append(button);
			return button;
		});
		const list = document.createElement("ol");
		list.className = "nsmax-hot-list";
		list.setAttribute("aria-live", "polite");
		const foot = document.createElement("div");
		foot.className = "nsmax-hot-foot";
		const status = document.createElement("span");
		status.className = "nsmax-hot-status";
		status.setAttribute("role", "status");
		const toggle = document.createElement("button");
		toggle.type = "button";
		toggle.className = "nsmax-hot-toggle";
		foot.append(status, toggle);
		panel.append(head, tabs, list, foot);
		refresh.addEventListener("click", () => store.load(kind, true), { signal: ctx.signal });
		toggle.addEventListener("click", () => {
			expanded = !expanded;
			render();
		}, { signal: ctx.signal });
		document.addEventListener("nsmax:filter-change", () => render(), { signal: ctx.signal });
		function render() {
			if (ctx.signal.aborted) return;
			const snapshot = store.cache.get(kind);
			const busy = store.pending.has(kind);
			const failed = store.errors.has(kind);
			const index = hotRankingTabs.findIndex(([key]) => key === kind);
			slider.style.setProperty("--nsmax-hot-index", String(index));
			tabButtons.forEach((button) => button.setAttribute("aria-selected", String(button.dataset.ranking === kind)));
			refresh.disabled = busy;
			refresh.toggleAttribute("data-busy", busy);
			list.replaceChildren();
			// 命中屏蔽关键词的帖子不显示，名次保留热榜原来的排名。
			const allPosts = snapshot?.posts.map((post, index) => ({ ...post, rank: index + 1 })) ?? [];
			const visiblePosts = allPosts.filter((post) => !nsmaxContentFilter?.hides(post.title));
			nsmaxContentFilter?.reportHot(allPosts.length - visiblePosts.length);
			if (!snapshot) {
				if (failed) {
					const row = document.createElement("li");
					row.className = "nsmax-hot-empty";
					const retry = document.createElement("button");
					retry.type = "button";
					retry.textContent = "热榜加载失败，点击重试";
					retry.addEventListener("click", () => store.load(kind, true), { signal: ctx.signal });
					row.append(retry);
					list.append(row);
				} else for (let i = 0; i < count; i++) {
					const row = document.createElement("li");
					row.className = "nsmax-hot-skeleton";
					row.setAttribute("aria-hidden", "true");
					const rank = document.createElement("span");
					rank.className = "nsmax-hot-rank nspp-sweep-shine";
					const line = document.createElement("span");
					line.className = "nsmax-hot-line nspp-sweep-shine";
					line.style.width = `${62 + (i * 17) % 34}%`;
					row.append(rank, line);
					list.append(row);
				}
			} else if (!visiblePosts.length) {
				const row = document.createElement("li");
				row.className = "nsmax-hot-empty";
				row.textContent = snapshot.posts.length ? "热榜里的帖子都已屏蔽" : "暂无数据";
				list.append(row);
			} else for (const [index, post] of visiblePosts.entries()) {
				if (!expanded && index >= count) break;
				const row = document.createElement("li");
				const link = document.createElement("a");
				link.href = `/post-${post.id}-1`;
				link.title = `${post.title}\n作者：${post.author || "未知"} · 浏览 ${post.views} · 回复 ${post.comments} · 热度 ${formatHeat(post.score)}`;
				const rank = document.createElement("span");
				rank.className = "nsmax-hot-rank";
				rank.dataset.rank = String(post.rank);
				rank.textContent = String(post.rank);
				const text = document.createElement("span");
				text.className = "nsmax-hot-text";
				text.textContent = post.title;
				const replies = document.createElement("span");
				replies.className = "nsmax-hot-count";
				replies.textContent = String(post.views ?? "");
				replies.title = `${post.views} 次浏览`;
				link.append(rank, text, replies);
				row.append(link);
				list.append(row);
			}
			const total = visiblePosts.length;
			toggle.hidden = total <= count;
			toggle.textContent = expanded ? "收起" : `展开全部 ${total}`;
			toggle.setAttribute("aria-expanded", String(expanded));
			status.classList.toggle("nsmax-hot-error", failed);
			status.textContent = busy ? "正在更新…" : failed ? snapshot ? "更新失败，显示上次结果" : "连接失败" : relativeUpdate(snapshot?.updated || snapshot?.fetched);
			if (typeof nsmaxBindPreviewScope === "function") nsmaxBindPreviewScope(panel);
		}
		// 每次打开网站（这个标签页里的第一个页面）先刷新一次；之后停留期间每 10 分钟刷新一次，站内翻页时用缓存
		let fresh = false;
		try {
			fresh = !sessionStorage.getItem("nsmax:hot-session");
			sessionStorage.setItem("nsmax:hot-session", "1");
		} catch {}
		const tick = () => {
			if (ctx.signal.aborted || document.hidden || !visible || !panel.isConnected) return;
			const snapshot = store.cache.get(kind);
			if (!snapshot || fresh || Date.now() - snapshot.fetched >= 6e5) {
				fresh = false;
				store.load(kind);
			}
			else if (!store.pending.has(kind) && !store.errors.has(kind)) status.textContent = relativeUpdate(snapshot.updated || snapshot.fetched);
		};
		const observer = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) tick();
		}) : void 0;
		observer?.observe(panel);
		const timer = setInterval(tick, 3e4);
		document.addEventListener("visibilitychange", tick, { signal: ctx.signal });
		store.subscribe(render);
		const place = () => {
			const mobileHost = nsmaxTouchLayout() ? document.querySelector("#left-slide-panel .nsmax-drawer-hot") : null;
			if (mobileHost) { if (panel.parentElement !== mobileHost) { mobileHost.append(panel); render(); } return; }
			if (panel.isConnected && !panel.closest(".nsmax-drawer-hot")) return;
			// 首页：放在「快捷入口」面板之前（与原热榜插件一致）；帖子页等没有快捷入口时放进右侧栏。
			const anchor = document.querySelector(".nsk-panel.quick-access");
			const sidebar = document.querySelector("#nsk-right-panel-container");
			const firstPanel = Array.from(document.querySelectorAll(".nsk-panel:not(.nsmax-hot-panel)")).find((element) => !element.closest(".nsk-post, ul.comments, ul.post-list, .md-editor"));
			// 同一帧里撤掉页面解析阶段预留的空位，面板正好填进去，周围内容不移动；
			// 同时量出面板把后面的卡片推开了多少，下次按这个位移预留（第一次使用时没有记录，不预留）。
			const next = anchor?.parentElement ? anchor : sidebar?.firstElementChild;
			const early = document.querySelector(".nsmax-hot-panel[data-nsmax-hot-early]");
			render();
			releaseReserve("hot");
			// 量位移要在插入前后各读一次布局：只在还没有记录时量，之后五次里抽一次复核（见侧栏快捷入口）。
			if (early) early.replaceWith(panel);
			else if (anchor?.parentElement) anchor.before(panel);
			else if (sidebar) sidebar.prepend(panel);
			else if (firstPanel?.parentElement) firstPanel.after(panel);
			else return;
			if (!observer) { visible = innerWidth > 860; tick(); }
		};
		const stop = ctx.watch(place);
		return () => {
			stop();
			clearInterval(timer);
			observer?.disconnect();
			panel.remove();
		};
	}
	var hotRankings = {
		id: "hot-rankings",
		title: "今日热门",
		description: "SB 单行日榜，使用缓存，页面可见时按需刷新。",
		group: "导航",
		defaults: {
			enabled: true,
			sidebar: true,
			sidebarCount: 10
		},
		fields: {
			sidebar: {
				label: "在侧栏显示热榜（手机在菜单内）",
				type: "boolean"
			},
			sidebarCount: {
				label: "侧栏默认显示条数（5–50）",
				type: "number",
				min: 5, max: 50, step: 1
			}
		},
		mount(ctx) {
			if (location.hostname !== "www.nodeseek.com") return;
			const cache = new Map();
			const pending = new Map();
			const errors = new Set();
			const listeners = new Set();
			const emit = () => listeners.forEach((listener) => {
				try {
					listener();
				} catch {}
			});
			// 上次的榜单存在本地（一天内有效）：刷新页面时侧栏面板和弹窗立刻显示上次的结果，不再先出骨架屏、等网络；
			// 过期的照常在后台刷新，刷新期间继续显示旧结果。
			// adopt：别的标签页刚取过、比这一页手上的新，就直接用那份（2026-11-22：以前开着几个标签页，每页各自每半小时取一次日榜）
			const adopt = (kind) => {
				const saved = ctx.get(`snapshot:${kind}`);
				if (!(saved && Array.isArray(saved.posts) && Number.isFinite(saved.fetched) && Date.now() - saved.fetched < 864e5 && saved.posts.every((post) => Number.isSafeInteger(post?.id) && typeof post.title === "string"))) return false;
				if (saved.fetched <= (cache.get(kind)?.fetched || 0)) return false;
				cache.set(kind, saved);
				return true;
			};
			for (const kind of Object.keys(rankings)) adopt(kind);
			const store = {
				cache,
				pending,
				errors,
				subscribe: (listener) => listeners.add(listener),
				load(kind, force = false) {
					if (!force) adopt(kind);
					const snapshot = cache.get(kind);
					if (pending.has(kind)) return pending.get(kind);
					if (!force && snapshot && Date.now() - snapshot.fetched < hotMaxAge(kind)) {
						emit();
						return Promise.resolve();
					}
					errors.delete(kind);
					const task = requestRanking(kind, ctx.signal).then((data) => {
						if (ctx.signal.aborted) return;
						cache.set(kind, data);
						ctx.set(`snapshot:${kind}`, data);
					}).catch(() => {
						if (!ctx.signal.aborted) errors.add(kind);
					}).finally(() => {
						pending.delete(kind);
						if (!ctx.signal.aborted) emit();
					});
					pending.set(kind, task);
					emit();
					return task;
				}
			};
			const intervalMs = 30 * 60 * 1000;
			const canRefresh = () => !nsmaxTouchLayout() || !!document.querySelector('#left-slide-panel[data-nsmax-drawer-view="hot"][aria-modal="true"]');
			const refreshDaily = (minAge) => {
				const adopted = adopt("daily");
				const snapshot = cache.get("daily");
				if (!snapshot || Date.now() - snapshot.fetched >= minAge) store.load("daily", true);
				else if (adopted) emit();
			};
			const autoRefresh = () => {
				if (!document.hidden && canRefresh()) refreshDaily(intervalMs - 6e4);
			};
			const timerId = setInterval(autoRefresh, intervalMs);
			document.addEventListener("visibilitychange", () => {
				if (!document.hidden && canRefresh()) refreshDaily(intervalMs);
			}, { signal: ctx.signal });
			const stopSidebar = ctx.get('sidebar') ? mountHotSidebar(ctx, store) : undefined;
			return () => { clearInterval(timerId); stopSidebar?.(); listeners.clear(); };
		}
	};
