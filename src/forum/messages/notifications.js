	// 通知分类图标（NodeSeek Max）：只有线条、没有底色，与站点其他图标一致；深色模式下自动换成浅色线条。
	var NOTIFICATION_ICONS = {
		atMe: `<path d="${NSMAX_LINE_ICONS.at}"/>`,
		reply: `<path d="${NSMAX_LINE_ICONS.comment}"/><path d="M8 9h8M8 12.5h5"/>`,
		system: `<path d="${NSMAX_LINE_ICONS.bell}"/>`
	};
	function nsmaxDarkModeOn() {
		return document.documentElement.hasAttribute("data-nsmax-dark") || !!document.body?.classList.contains("dark-layout") || document.documentElement.classList.contains("dark-layout");
	}
	function notificationAvatar(kind) {
		const stroke = nsmaxDarkModeOn() ? "#d4d4d8" : "#3f3f46";
		return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><g transform="translate(9 9) scale(1.25)" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${NOTIFICATION_ICONS[kind] || NOTIFICATION_ICONS.system}</g></svg>`)}`;
	}
	var routes = {
		atMe: {
			endpoint: "at-me",
			field: "atMe",
			label: "@我"
		},
		reply: {
			endpoint: "reply-to-me",
			field: "replys",
			label: "回复主题"
		}
	};
	var node = (tag, className = "", text = "") => {
		const el = document.createElement(tag);
		el.className = className;
		el.textContent = text;
		return el;
	};
	var button$1 = (text, className = "") => {
		const el = node("button", className, text);
		el.type = "button";
		return el;
	};
	var unread$1 = (notice) => notice.viewed === 0 || notice.viewed === false;
	var noticeFloor = (notice) => {
		if (notice.floor_id === void 0 || String(notice.floor_id).trim() === "") return null;
		const floor = Number(String(notice.floor_id).replace(/^#/, ""));
		return Number.isSafeInteger(floor) && floor >= 0 ? floor : null;
	};
	var noticeHref = (notice) => noticeFloor(notice) === null ? `/post-${notice.post_id}-1` : footprintHref(notice.post_id, noticeFloor(notice));
	// 通知列表（@我 / 回复主题）：照 sb.sb 通知页的 .notification-item 排成一整列——头像，名字 + 动作 + 楼号 + 时间，
	// 下面是回复摘要和所在帖子；未读行浅底加「未读」小标，未读和已读之间一条「以下为已读」。
	// 整行是一个链接：打开那一楼（新标签页还是当前页跟站点设置走），同时把这条标为已读（以前点一下只在旁边展开详情，还要再点「打开原帖」）。
	function createNotificationInbox(ctx, onRead) {
		const root = node("div", "nspp-messages-workspace nspp-notice-workspace");
		root.hidden = true;
		// 筛选框和刷新放进消息中心顶栏右侧（mountChat 把 toolbar 挪过去），这里只放列表
		const toolbar = node("div", "nspp-messages-search nsmax-notice-tools");
		const search = node("input");
		search.type = "search";
		search.placeholder = "筛选已加载的通知";
		search.setAttribute("aria-label", search.placeholder);
		// 手机上只露出图标（和私信列表的刷新一样），不然「刷新」「全部已读」放不进标签那一行，要另占一行、左边空一大片
		const refresh = button$1("", "nsmax-notice-refresh");
		refresh.append(toolIcon("refresh"), node("span", "", "刷新"));
		refresh.title = "刷新通知";
		refresh.setAttribute("aria-label", refresh.title);
		toolbar.append(search, refresh);
		const list = node("div", "nspp-messages-conversations nsmax-notice-list");
		const info = node("p", "nspp-messages-list-status");
		info.setAttribute("role", "status");
		const more = button$1("加载更多", "nspp-messages-more");
		const scrollArea = node("div", "nspp-messages-contact-list nspp-notice-list-scroll");
		scrollArea.append(list, info, more);
		root.append(scrollArea);
		let category, page = 1, busy = false, loaded = false, autoPaused = false, openInNewTab = null;
		let controller = new AbortController();
		const notices = new Map();
		const applyNoticeTargets = () => {
			if (openInNewTab === null) return;
			for (const a of list.querySelectorAll(".nsmax-notice-main")) {
				if (openInNewTab) {
					a.target = "_blank";
					a.rel = "noopener noreferrer";
				} else {
					a.target = "_self";
					a.removeAttribute("rel");
				}
			}
		};
		nsmaxReadSitePreference("openPostInNewPage").then((value) => {
			if (ctx.signal.aborted) return;
			openInNewTab = value === true;
			applyNoticeTargets();
		});
		const current = () => !ctx.signal.aborted && !root.hidden && !!category;
		const signal = () => nsmaxSignalAny([ctx.signal, controller.signal]);
		blockedMembers.subscribe(() => {
			if (current()) render();
		}, ctx.signal);
		let noticesScrolled = false;
		let moreVisible = false;
		const canLoadMore = () => current() && loaded && !busy && !autoPaused && !more.hidden && !search.value.trim();
		const moreObserver = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => {
			moreVisible = entries.some((entry) => entry.isIntersecting);
			if (moreVisible && noticesScrolled && canLoadMore() && !document.hidden) load(true);
		}, {
			root: scrollArea,
			rootMargin: "0px"
		}) : void 0;
		scrollArea.addEventListener("scroll", () => {
			noticesScrolled = true;
			if (moreObserver) {
				if (moreVisible && canLoadMore() && !document.hidden) void load(true);
				return;
			}
			const box = more.getBoundingClientRect(), area = scrollArea.getBoundingClientRect();
			if (canLoadMore() && !document.hidden && box.top <= area.bottom && box.bottom >= area.top) void load(true);
		}, { passive: true, signal: ctx.signal });
		const observeMore = () => {
			moreObserver?.disconnect();
			if (canLoadMore()) moreObserver?.observe(more);
		};
		function extractNoticePreview(item) {
			const subject = item.post_title || item.title || `帖子 ${item.post_id}`;
			let text = "";
			if (item.content && typeof item.content === "string" && item.content.trim()) {
				try {
					const body = new DOMParser().parseFromString(item.content, "text/html").body;
					text = body.textContent?.replace(/\s+/g, " ").trim() || (body.querySelector("img") ? "[图片]" : "");
				} catch {
					text = item.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
				}
			}
			return {
				title: subject,
				snippet: text
			};
		}
		async function api(path, options = {}) {
			const result = await ctx.request(path, {
				...options,
				signal: options.signal || signal()
			});
			if (result?.success !== true) throw new Error(result?.message || "通知读取失败");
			return result;
		}
		// 上次画的内容：每 60 秒的自动刷新、点开一条标已读都会调 render，内容没变就不重建（以前每次重建，头像图跟着闪一下）
		let listSignature = "";
		function render() {
			const query = search.value.trim().toLocaleLowerCase();
			const items = [...notices.values()].sort((a, b) => b.id - a.id).filter((item) => {
				if (blockedMembers.has(item.commenter_id || item.member_id, item.commenter_name)) return false;
				if (!query) return true;
				const preview = extractNoticePreview(item);
				return `${item.commenter_name || "用户"} ${preview.title} ${preview.snippet}`.toLocaleLowerCase().includes(query);
			});
			// 列表里只有「还没有通知」和第一次加载的骨架跟读取状态有关，状态字本身不在列表里
			const showEmpty = !items.length && !busy && loaded && !info.textContent;
			const skeleton = !items.length && busy && !notices.size && !query;
			const signature = JSON.stringify([category, query, openInNewTab, showEmpty, skeleton, items.map((item) => [item.id, unread$1(item), item.created_at, item.content, item.post_title, item.title, item.commenter_name, item.commenter_id || item.member_id, noticeFloor(item)])]);
			if (signature === listSignature && list.isConnected) {
				// 只有「3 分钟前」这类相对时间会跟着时间变：原地换字
				for (const stamp of list.querySelectorAll(".nsmax-notice-row time")) {
					const date = forumTime(stamp.dateTime || "");
					if (date && stamp.textContent !== date.text) stamp.textContent = date.text;
				}
				observeMore();
				return;
			}
			listSignature = signature;
			list.replaceChildren();
			let seenUnread = false, divided = false;
			for (const item of items) {
				const actor = item.commenter_name || "用户";
				const preview = extractNoticePreview(item);
				const fresh = unread$1(item);
				if (fresh) seenUnread = true;
				else if (seenUnread && !divided) {
					divided = true;
					list.append(node("div", "nsmax-notice-divider", "以下为已读"));
				}
				const row = node("div", "nspp-messages-peer nsmax-notice-row");
				row.dataset.noticeId = String(item.id);
				row.toggleAttribute("data-unread", fresh);
				const uid = item.commenter_id || item.member_id;
				if (uid && Number.isSafeInteger(uid)) {
					const avatar = node("a", "nsmax-notice-avatar");
					avatar.href = `/space/${uid}`;
					avatar.target = "_blank";
					avatar.rel = "noopener noreferrer";
					avatar.setAttribute("aria-label", `${actor} 的主页`);
					const image = node("img", "nspp-messages-avatar");
					image.src = `/avatar/${uid}.png`;
					image.alt = "";
					image.loading = "lazy";
					avatar.append(image);
					row.append(avatar);
				}
				const main = node("a", "nspp-messages-peer-details nsmax-notice-main");
				main.href = noticeHref(item);
				if (openInNewTab === false) main.target = "_self";
				else {
					main.target = "_blank";
					main.rel = "noopener noreferrer";
				}
				const heading = node("span", "nspp-messages-peer-title");
				heading.append(node("strong", "", actor), node("span", "nspp-notice-action", category === "atMe" ? "@了你" : "回复了你的主题"));
				const floor = noticeFloor(item);
				if (floor !== null) heading.append(node("span", "nsmax-notice-floor", `#${floor}`));
				if (fresh) heading.append(node("span", "nsmax-notice-unread", "未读"));
				const date = forumTime(item.created_at || "");
				if (date) {
					const stamp = node("time", "", date.text);
					stamp.dateTime = item.created_at;
					stamp.title = date.full;
					heading.append(stamp);
				}
				main.append(heading);
				if (preview.snippet) main.append(node("span", "nspp-notice-excerpt", preview.snippet));
				const where = node("span", "nsmax-notice-where", "在 ");
				where.append(node("b", "", preview.title));
				main.append(where);
				main.title = preview.title;
				// 打开方式跟站点「新标签页打开帖子」的设置走（「内容增强」会改 target）；在当前页打开时先标为已读再跳，免得跳走时请求被打断
				main.addEventListener("click", (event) => {
					if (!unread$1(item)) return;
					const sameTab = (main.target || "_self") === "_self" && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
					if (!sameTab) {
						void markRead(item);
						return;
					}
					event.preventDefault();
					const go = () => location.assign(main.href);
					Promise.race([markRead(item), new Promise((resolve) => setTimeout(resolve, 800))]).then(go, go);
				});
				row.append(main);
				list.append(row);
			}
			if (showEmpty) list.append(node("p", "nspp-messages-list-status nsmax-notice-empty", query ? "没有匹配的通知" : category === "atMe" ? "还没有提到你的通知" : "还没有收到主题回复"));
			// 第一次打开（还一条都没有）时照通知行的样子放 6 行骨架（2026-11-21 逐帧记录：进通知页后列表空着约 0.3 秒，只有一行「正在加载…」，
			// 然后几十行一下子冒出来）。状态字留给读屏，画面上藏起来
			if (skeleton) {
				for (const width of ["46%", "62%", "38%", "55%", "68%", "42%"]) {
					const row = node("div", "nspp-messages-peer nsmax-notice-row nsmax-notice-skel");
					row.setAttribute("aria-hidden", "true");
					const body = node("span", "nsmax-notice-skel-body");
					const title = node("span", "nsmax-skeleton-line nsmax-notice-skel-title");
					title.style.width = width;
					body.append(title, node("span", "nsmax-skeleton-line nsmax-notice-skel-where"));
					row.append(node("span", "nsmax-skeleton-line nsmax-notice-skel-avatar"), body);
					list.append(row);
				}
			}
			info.toggleAttribute("data-nsmax-skeleton", skeleton);
			observeMore();
		}
		async function load(next = false) {
			if (!current() || busy) return;
			const kind = category;
			const requestSignal = signal();
			const targetPage = next ? page + 1 : 1;
			busy = true;
			loaded = false;
			refresh.disabled = true;
			more.disabled = true;
			info.textContent = next ? "正在加载更多通知…" : notices.size ? "正在刷新通知…" : category === "atMe" ? "正在加载提及通知…" : "正在加载主题回复…";
			info.classList.add("nspp-sweep-shine");
			info.setAttribute("aria-busy", "true");
			const control = next ? more : refresh;
			control.setAttribute("aria-busy", "true");
			render();
			try {
				const result = await api(`/api/notification/${routes[kind].endpoint}/list?page=${targetPage}`, { signal: requestSignal });
				if (!current() || requestSignal.aborted) return;
				const nested = result.data && typeof result.data === "object" && !Array.isArray(result.data) ? result.data : {};
				const raw = [
					kind === "atMe" ? result.atList : result.replyList,
					result.msgArray,
					result.notifications,
					result.list,
					result.data,
					nested.atList,
					nested.replyList,
					nested.msgArray,
					nested.list
				].find(Array.isArray);
				if (!Array.isArray(raw)) throw new Error("通知格式已变化，可返回原版页面");
				const rows = raw.map((value) => {
					if (!value || typeof value !== "object") throw new Error("通知格式已变化，可返回原版页面");
					const item = value;
					const id = Number(item.id), postId = Number(item.post_id);
					if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(postId) || postId <= 0) throw new Error("通知格式已变化，可返回原版页面");
					return {
						...item,
						id,
						post_id: postId,
						viewed: String(item.viewed) === "0" ? false : item.viewed
					};
				});
				let added = 0;
				for (const item of rows) {
					if (!notices.has(item.id)) added++;
					notices.set(item.id, item);
				}
				if (next) page = targetPage;
				if (next || page === 1) more.hidden = !rows.length || next && !added;
				loaded = true;
				info.textContent = "";
			} catch (error) {
				if (current() && !requestSignal.aborted) {
					autoPaused = true;
					info.textContent = nsmaxErrorText(error, "通知读取失败");
				}
			} finally {
				if (!requestSignal.aborted) {
					busy = false;
					info.classList.remove("nspp-sweep-shine");
					info.removeAttribute("aria-busy");
					control.removeAttribute("aria-busy");
					refresh.disabled = false;
					more.disabled = false;
					render();
				}
			}
		}
		// 点开一条（链接照常在新标签页打开）：标为已读；页面切到后台也照样标，点开就是读过了
		async function markRead(item) {
			if (!category || !current() || !unread$1(item)) return;
			const kind = category;
			try {
				await api(`/api/notification/${routes[kind].endpoint}/markViewed`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ [routes[kind].field]: [item.id] }),
					signal: signal()
				});
				item.viewed = true;
				notices.set(item.id, item);
				if (current() && category === kind) render();
				onRead();
			} catch {}
		}
		async function markAll() {
			if (!current()) return;
			const requestSignal = signal();
			await api(`/api/notification/${routes[category].endpoint}/markViewed?all=true`, {
				method: "POST",
				signal: requestSignal
			});
			if (!requestSignal.aborted) {
				notices.forEach((item) => {
					item.viewed = true;
				});
				render();
				onRead();
			}
		}
		function show(kind) {
			if (category === kind && !root.hidden) return;
			controller.abort();
			controller = new AbortController();
			busy = false;
			loaded = false;
			autoPaused = false;
			noticesScrolled = false;
			moreObserver?.disconnect();
			info.classList.remove("nspp-sweep-shine");
			[
				info,
				more,
				refresh
			].forEach((el) => el.removeAttribute("aria-busy"));
			category = kind;
			root.hidden = !kind;
			notices.clear();
			page = 1;
			more.hidden = false;
			more.disabled = false;
			refresh.disabled = false;
			search.value = "";
			info.textContent = "";
			scrollArea.scrollTop = 0;
			render();
			if (kind) load();
		}
		search.addEventListener("input", render, { signal: ctx.signal });
		refresh.addEventListener("click", () => {
			if (busy) return;
			controller.abort();
			controller = new AbortController();
			autoPaused = false;
			load();
		}, { signal: ctx.signal });
		more.addEventListener("click", () => {
			autoPaused = false;
			load(true);
		}, { signal: ctx.signal });
		return {
			element: root,
			toolbar,
			show,
			refresh: () => load(),
			markAll,
			stop: () => {
				controller.abort();
				moreObserver?.disconnect();
				root.remove();
				toolbar.remove();
			}
		};
	}
