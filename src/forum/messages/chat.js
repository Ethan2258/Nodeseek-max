	var nsmax_messages_sb = /* 构建生成：theme/messages.css */ "";
	// 聊天记录的滚动位置（2026-12-13）：在最底下时一直贴着底，往上翻着看时看的那一条不动。
	// 以前每次刷新都整块重建、按「离底部多远」临时判断：重建后图片要重新加载，内容先塌后撑，
	// Chrome 靠浏览器的滚动锚定拉回来，iPhone Safari 没有滚动锚定，撑开后画面就停在上面几屏（发完消息过一会儿就「翻上去」）。
	// 现在：贴底与否只看用户自己的滚动；内容长高（图片到了、换行）时贴底的跟到底，没贴底的按视口最上面那一条补回位移。
	// 浏览器自带的滚动锚定关掉（overflow-anchor: none），免得和这里各补一次
	function nsmaxChatScroller(thread, signal) {
		const BOTTOM = 48;
		// held：调用方已经指定了锚点（「加载更早的记录」），接下来那次重画不要换成别的
		let pinned = true, anchor = null, anchorTop = 0, frame = 0, held = false;
		// 这里自己滚到的位置：滚动事件要到下一帧才发，那时可能又有图片撑开了；按那时离底多远判断会把「贴底」误判成「用户往上翻了」
		let ownTop = -1, heldGap = -1;
		// 人停在离底不到 48px 的地方也算贴着底，但只有内容真的变了（来了新消息、图片撑开）才跟到底；只是窗口高度变了（手机地址栏收放、
		// 输入框长高）就保持原来离底多远。以前一律滚到底，慢慢往上拖的那一小段会被弹回去（2026-12-27）
		let restGap = 0, restHeight = -1, restView = -1;
		const scrollTo = (top) => {
			thread.scrollTop = top;
			ownTop = thread.scrollTop;
		};
		thread.style.setProperty("overflow-anchor", "none");
		const visible = () => thread.clientHeight > 0;
		const gap = () => thread.scrollHeight - thread.scrollTop - thread.clientHeight;
		const offset = (el) => el.getBoundingClientRect().top - thread.getBoundingClientRect().top;
		// 视口最上面露出来的那一条（子元素从上到下排着，二分查找，只量十来个元素）
		function pick() {
			anchor = null;
			if (pinned || !visible()) return;
			const items = thread.children, base = thread.getBoundingClientRect().top;
			let lo = 0, hi = items.length - 1, found = -1;
			while (lo <= hi) {
				const mid = (lo + hi) >> 1;
				if (items[mid].getBoundingClientRect().bottom - base > 0) {
					found = mid;
					hi = mid - 1;
				} else lo = mid + 1;
			}
			if (found < 0) return;
			anchor = items[found];
			anchorTop = offset(anchor);
		}
		function settle() {
			if (!visible()) return;
			restView = thread.clientHeight;
			// 指定的锚点被删掉了：保持离底部的距离（和以前「加载更早」的算法一样）
			const fallback = held && anchor?.parentElement !== thread ? heldGap : -1;
			held = false;
			heldGap = -1;
			if (fallback >= 0 && !pinned) {
				scrollTo(thread.scrollHeight - fallback);
				pick();
				return;
			}
			if (pinned) {
				if (thread.scrollHeight !== restHeight) restGap = 0;
				restHeight = thread.scrollHeight;
				const bottom = Math.max(0, thread.scrollHeight - thread.clientHeight - restGap);
				if (Math.abs(thread.scrollTop - bottom) >= 1) scrollTo(bottom);
				return;
			}
			if (anchor?.parentElement === thread) {
				const delta = offset(anchor) - anchorTop;
				if (Math.abs(delta) >= 1) scrollTo(thread.scrollTop + delta);
			}
			// 聊天区变高（手机收起键盘），人没滚就已经到了最底下：照贴着底算，不然新消息来了不跟、也没有提示（2026-12-28）
			if (gap() < 1) {
				pinned = true;
				restGap = 0;
				restHeight = thread.scrollHeight;
			}
			pick();
		}
		thread.addEventListener("scroll", () => {
			if (!visible()) return;
			// 窗口变高时浏览器自己把滚动位置往回收，也发滚动事件：不是人滚的，留给紧跟着的 settle
			if (resize && thread.clientHeight !== restView) return;
			// 是这里自己滚的：贴底与否不变
			if (ownTop >= 0 && Math.abs(thread.scrollTop - ownTop) < 1) return;
			ownTop = -1;
			pinned = gap() < BOTTOM;
			restGap = pinned ? Math.max(0, gap()) : 0;
			restHeight = thread.scrollHeight;
			if (!frame) frame = requestAnimationFrame(() => {
				frame = 0;
				pick();
			});
		}, { passive: true, signal });
		const resize = typeof ResizeObserver === "function" ? new ResizeObserver(settle) : void 0;
		resize?.observe(thread);
		// 没有 ResizeObserver 的老浏览器：图片加载完时补一次
		if (!resize) thread.addEventListener("load", settle, { capture: true, signal });
		signal.addEventListener("abort", () => {
			resize?.disconnect();
			cancelAnimationFrame(frame);
		}, { once: true });
		return {
			get pinned() {
				return pinned;
			},
			// 打开会话、自己发消息：回到底部并贴住
			pin() {
				pinned = true;
				anchor = null;
				restHeight = -1;
				settle();
			},
			// 改 DOM 之前记下锚点（贴底时不用记）；el：指定锚点（「加载更早的记录」用第一条消息）
			hold(el) {
				if (pinned || !visible() || held) return;
				if (el?.parentElement === thread) {
					anchor = el;
					anchorTop = offset(el);
					held = true;
					heldGap = thread.scrollHeight - thread.scrollTop;
				} else pick();
			},
			settle,
			watch: (el) => resize?.observe(el),
			unwatch: (el) => resize?.unobserve(el)
		};
	}
	function mountChat(ctx, account) {
		_css(nsmax_messages_sb, true);
		const lifetime = new AbortController();
		ctx = {
			...ctx,
			signal: nsmaxSignalAny([ctx.signal, lifetime.signal])
		};
		const root = element("section", "nspp-messages");
		root.hidden = true;
		root.setAttribute("aria-label", "消息中心");
		const top = element("header", "nspp-messages-top");
		const tabs = element("nav", "nsmax-message-tabs");
		tabs.setAttribute("aria-label", "消息分类");
		for (const [label, kind] of [["@我", "atMe"], ["回复主题", "reply"], ["私信", "message"]]) {
			const link = element("a", "", label);
			link.href = "/notification#/" + kind + (kind === "message" ? "?mode=list" : "");
			link.dataset.category = kind;
			const badge = element("span", "nspp-messages-count"); badge.hidden = true; link.append(badge);
			tabs.append(link);
		}
		const navigation = tabs;
		const original = button("原版页面");
		original.title = "本次返回站点原有通知页面";
		const markAll = button("全部已读");
		markAll.title = "将当前分类全部标为已读";
		const topActions = element("div", "nspp-messages-top-actions");
		topActions.append(markAll);
		top.append(tabs, topActions);
		const workspace = element("div", "nspp-messages-workspace");
		const sidebar = element("aside", "nspp-messages-sidebar");
		const searchBar = element("div", "nspp-messages-search");
		const search = element("input");
		search.type = "search";
		search.placeholder = "搜索联系人或消息";
		search.setAttribute("aria-label", search.placeholder);
		const refresh = button("", "nspp-messages-refresh");
		refresh.append(toolIcon("refresh"));
		refresh.title = "刷新会话";
		refresh.setAttribute("aria-label", refresh.title);
		searchBar.append(search, refresh);
		const conversations = element("div", "nspp-messages-conversations");
		conversations.setAttribute("aria-label", "会话列表");
		const listStatus = element("p", "nspp-messages-list-status");
		listStatus.setAttribute("role", "status");
		const more = button("加载更多会话", "nspp-messages-more");
		const contactList = element("div", "nspp-messages-contact-list");
		contactList.append(conversations, more);
		sidebar.append(searchBar, contactList, listStatus);
		const chat = element("section", "nspp-messages-chat");
		const userCard = createChatProfile(ctx);
		const avatarLink = (avatar, id) => {
			const link = element("a", "nspp-chat-avatar-link");
			link.href = `/space/${id}`;
			link.target = "_blank";
			link.rel = "noopener noreferrer";
			link.append(avatar);
			link.addEventListener("click", (event) => event.stopPropagation());
			return link;
		};
		const chatHeader = element("div", "nspp-messages-heading");
		const back = button("返回", "nspp-messages-back");
		const name = element("strong", "", "消息");
		const profile = element("a", "nspp-messages-profile", "用户主页");
		profile.target = "_blank";
		profile.rel = "noopener noreferrer";
		profile.hidden = true;
		chatHeader.append(back, name, profile);
		const thread = element("div", "nspp-messages-thread");
		thread.setAttribute("role", "log");
		thread.setAttribute("aria-label", "聊天记录");
		thread.tabIndex = 0;
		const empty = element("div", "nspp-messages-empty", "选择左侧会话，开始聊天");
		thread.append(empty);
		const scroller = nsmaxChatScroller(thread, ctx.signal);
		// 聊天记录里已经画好的节点（每条消息、时间分隔线、「加载更早」按钮）：键 → { node, sig }。
		// 刷新时内容没变的节点原样留着（图片不重新加载、高度不塌），只补新的、换改了的、删没了的
		const threadNodes = new Map();
		const setThread = (...nodes) => {
			for (const { node } of threadNodes.values()) scroller.unwatch(node);
			threadNodes.clear();
			thread.replaceChildren(...nodes);
		};
		const status = element("p", "nspp-messages-status");
		status.setAttribute("role", "status");
		const retrySync = button("重试", "nspp-messages-sync-retry");
		retrySync.hidden = true;
		const syncStatus = element("div", "nspp-messages-sync-status");
		syncStatus.append(status, retrySync);
		const composer = element("form", "nspp-messages-composer");
		composer.hidden = true;
		const input = element("textarea");
		input.placeholder = "输入消息…";
		input.setAttribute("aria-label", "消息内容");
		input.rows = 3;
		const controls = element("div", "nspp-messages-compose-actions");
		const markdownLabel = element("label");
		const markdown = element("input");
		markdown.type = "checkbox";
		markdown.checked = true;
		markdownLabel.append(markdown, " Markdown");
		const hint = element("small", "", "Enter 发送，Shift + Enter 换行");
		const send = element("button", "nspp-messages-send", "发送");
		send.type = "submit";
		send.disabled = true;
		send.title = hint.textContent;
		input.setAttribute("aria-description", hint.textContent);
		controls.append(hint, send);
		composer.append(input, controls);
		chat.append(chatHeader, userCard.element, thread, syncStatus, composer);
		workspace.append(sidebar, chat);
		root.append(top, workspace);
		const nativeToolbar = element("div", "nspp-message-native-toolbar");
		const returnToNew = button("切回新版聊天", "nspp-message-return");
		returnToNew.hidden = true;
		nativeToolbar.append(returnToNew);
		let nativeContainer;
		function attachToNative() {
			if (!nativeContainer?.isConnected) {
				nativeContainer?.classList.remove("nspp-messages-container");
				nativeContainer?.removeAttribute("data-nspp-message-view");
				document.documentElement.removeAttribute("data-nspp-messages-new");
				nativeContainer = findNotificationContainer();
			}
			if (!nativeContainer) return false;
			nativeContainer.classList.add("nspp-messages-container");
			if (root.parentElement !== nativeContainer) nativeContainer.append(root);

			return true;
		}
		const drafts = new Map();
		const peers = new Map();
		const archive = createMessageArchive(account);
		const histories = new Map();
		const visibleHistory = new Map();
		const sending = new Set();
		const uncertain = new Set();
		const deliveryStatus = new Map();
		let active, page = 1, listBusy = false, listReady = false, suppressed = false;
		let category;
		let countsBusy = false;
		let listPageSignature = "";
		// 会话列表上次画的内容：轮询、读完未读数都会调 renderList，内容没变就不重建（以前每次重建，头像图跟着闪一下）
		let listSignature = "";
		let threadKey = "", threadBusy = false;
		// 聊天顶上现在显示的对方名字：「加载更早」按钮会沿用好几轮，点的时候按这个名字重画，不用它建好那一刻的名字
		// （先按本地存档画、那时还只知道「用户 123」，服务器回来换成真名以后按钮没重建，一点名字又变回「用户 123」）
		let threadPeer = "";
		let routeController = new AbortController(), threadController = new AbortController();
		const owner = () => unsafeWindow$1.__config__?.user?.member_id;
		const panelValid = () => !ctx.signal.aborted && !root.hidden && owner() === account;
		const valid = () => panelValid() && category === "message";
		const signal = () => nsmaxSignalAny([ctx.signal, routeController.signal]);
		let autoPaused = false;
		let contactsScrolled = false;
		const moreObserver = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => {
			if (entries.some((entry) => entry.isIntersecting) && contactsScrolled && panelValid() && listReady && !listBusy && !autoPaused && !more.hidden && !search.value.trim() && !document.hidden) loadList(true);
		}, {
			root: contactList,
			rootMargin: "0px"
		}) : void 0;
		contactList.addEventListener("scroll", () => {
			contactsScrolled = true;
			const box = more.getBoundingClientRect(), area = contactList.getBoundingClientRect();
			if (panelValid() && listReady && !listBusy && !autoPaused && !more.hidden && !search.value.trim() && box.top <= area.bottom && box.bottom >= area.top) void loadList(true);
		}, { passive: true, signal: ctx.signal });
		const observeMore = () => {
			moreObserver?.disconnect();
			if (panelValid() && listReady && !listBusy && !autoPaused && !more.hidden && !search.value.trim()) moreObserver?.observe(more);
		};
		const inbox = createNotificationInbox(ctx, () => {
			refreshCounts();
		});
		workspace.append(inbox.element);
		topActions.prepend(inbox.toolbar);
		const editor = createMessageEditor(ctx, input, markdown, {
			peer: () => active,
			original: () => original.click(),
			changed: () => updateSend(),
			insert: (peer, text) => {
				if (ctx.signal.aborted || owner() !== account) return;
				if (active === peer && valid()) {
					markdown.checked = true;
					input.setRangeText(text, input.selectionStart, input.selectionEnd, "end");
					input.dispatchEvent(new Event("input", { bubbles: true }));
				} else {
					const draft = drafts.get(peer);
					drafts.set(peer, {
						text: `${draft?.text || ""}${draft?.text ? "\n" : ""}${text}`,
						markdown: true
					});
				}
			}
		});
		composer.insertBefore(editor.element, controls);
		const imageTool = editor.toolbar.querySelector('[data-tool="image"]');
		if (imageTool) { imageTool.replaceChildren(toolIcon("image"),document.createTextNode("附件")); imageTool.setAttribute("aria-label","附件"); }
		const previewTool = editor.toolbar.querySelector(".nspp-message-editor-tab");
		editor.toolbar.replaceChildren(...[imageTool,previewTool].filter(Boolean));
		editor.toolbar.setAttribute("aria-label","消息附件和预览");
		controls.prepend(editor.toolbar);
		// 未读数：读取中又被调用（比如面板刚切到这个分类）时，记下来等这次读完再读一次；读完时面板还没就绪（还在隐藏、
		// 账号还没对上）就等面板就绪后再读。原来这两种情况都直接丢掉，未读数要等 60 秒后的轮询才出来——
		// 页面加载时各模块启动的先后稍一变化就会碰上。
		let countsAgain = false;
		async function refreshCounts() {
			if (countsBusy) {
				countsAgain = true;
				return;
			}
			if (!panelValid()) {
				countsAgain = true;
				return;
			}
			countsBusy = true;
			countsAgain = false;
			try {
				const result = await ctx.request("/api/notification/unread-count", { signal: ctx.signal });
				if (!panelValid()) {
					countsAgain = true;
					return;
				}
				if (!result.success || !result.unreadCount) return;
				if (typeof BroadcastChannel === "function") {
					const channel = new BroadcastChannel(nsmaxUnreadChannel(account));
					channel.postMessage({ counts: result.unreadCount });
					channel.close();
				}
				root.querySelectorAll("[data-category]").forEach((link) => {
					const value = result.unreadCount[link.dataset.category];
					const badge = link.querySelector(".nspp-messages-count");
					if (!badge) return;
					badge.hidden = !Number.isSafeInteger(value) || value <= 0;
					// 和右栏「我的通知」一样：一位数、两位数是正圆，过百写「99+」才是胶囊（data-nsmax-wide）
					badge.textContent = badge.hidden ? "" : value > 99 ? "99+" : String(value);
					badge.toggleAttribute("data-nsmax-wide", !badge.hidden && value > 99);
					badge.title = !badge.hidden && value > 99 ? `${value} 条未读` : "";
				});
			} catch {} finally {
				countsBusy = false;
				if (countsAgain && panelValid() && !ctx.signal.aborted) {
					countsAgain = false;
					refreshCounts();
				}
			}
		}
		const saveDraft = () => {
			if (active) drafts.set(active, {
				text: input.value,
				markdown: markdown.checked
			});
		};
		const updateSend = () => {
			const busy = !!active && sending.has(active);
			send.disabled = !active || busy || !input.value.trim() || uncertain.has(active) || editor.busy(active);
			// 每按一个键都会跑到这里：字没变就不写（以前每键都把按钮里的文字节点换掉一次）
			const label = busy ? "发送中…" : "发送";
			if (send.textContent !== label) send.textContent = label;
			if (busy) send.setAttribute("aria-busy", "true");
			else send.removeAttribute("aria-busy");
			input.disabled = busy;
			markdown.disabled = busy;
			editor.setDisabled(busy);
		};
		const refocusComposer = (id) => {
			if (active !== id || !valid() || composer.hidden || input.disabled) return;
			queueMicrotask(() => {
				if (active !== id || !valid() || composer.hidden || input.disabled) return;
				input.focus({ preventScroll: true });
				input.setSelectionRange(input.value.length, input.value.length);
			});
		};
		async function api(path, options = {}) {
			const result = await ctx.request(`${endpoint}${path}`, {
				...options,
				signal: options.signal || signal()
			});
			if (result?.success !== true) throw new Error(result?.message || "私信请求未成功，请重试");
			return result;
		}
		function rows(result) {
			if (!Array.isArray(result.msgArray) || result.msgArray.some((row) => !row || !Number.isSafeInteger(row.sender_id) || !Number.isSafeInteger(row.receiver_id) || typeof row.content !== "string")) throw new Error("私信数据格式已变化，可返回原版页面");
			return result.msgArray;
		}
		function renderList() {
			const query = search.value.trim().toLocaleLowerCase();
			const items = [...peers.values()].sort((a, b) => Number(b.name === "系统通知") - Number(a.name === "系统通知") || time(b.latest.created_at) - time(a.latest.created_at)).filter((peer) => (peer.name === "系统通知" || !blockedMembers.has(peer.id, peer.name)) && (!query || `${peer.name} ${peer.latest.content}`.toLocaleLowerCase().includes(query)));
			const showEmpty = !items.length && listReady && !listBusy && !listStatus.textContent;
			const signature = JSON.stringify([nsmaxDarkModeOn(), query, active, showEmpty, items.map((peer) => [peer.id, peer.name, peer.latest.sender_id, peer.latest.content, peer.latest.created_at, !!peer.unread])]);
			if (signature === listSignature && conversations.isConnected) {
				// 只有「3 分钟前」这类相对时间会跟着时间变：原地换字
				for (const date of conversations.querySelectorAll(".nspp-messages-peer-title > time")) {
					const formatted = forumTime(date.dateTime);
					if (formatted && date.textContent !== formatted.text) date.textContent = formatted.text;
				}
				observeMore();
				return;
			}
			listSignature = signature;
			conversations.replaceChildren();
			for (const peer of items) {
				const row = element("div", "nspp-messages-peer");
				row.tabIndex = 0;
				row.setAttribute("role", "button");
				row.dataset.id = String(peer.id);
				row.setAttribute("aria-pressed", String(peer.id === active));
				// 有未读：摘要金色加粗 + 右边黄点（sb.sb .dm-unread-line）。站点只告诉这个会话有没有未读，不给条数
				row.toggleAttribute("data-unread", !!peer.unread);
				if (peer.name === "系统通知") row.setAttribute("data-nsmax-system", "");
				row.addEventListener("keydown", (event) => {
					if (event.target === row && (event.key === "Enter" || event.key === " ")) {
						event.preventDefault();
						navigate(peer.id);
					}
				});
				const avatar = element("img", "nspp-messages-avatar");
				if (peer.name === "系统通知") {
					avatar.setAttribute("data-system-avatar", "system");
					avatar.src = notificationAvatar("system");
				} else avatar.src = `/avatar/${peer.id}.png`;
				avatar.alt = "";
				avatar.loading = "lazy";
				const details = element("span", "nspp-messages-peer-details");
				const title = element("span", "nspp-messages-peer-title");
				title.append(element("strong", "", peer.name === "系统通知" ? "系统消息" : peer.name));
				const date = element("time");
				date.dateTime = peer.latest.created_at;
				const formatted = forumTime(peer.latest.created_at);
				date.textContent = formatted?.text || "";
				date.title = formatted?.full || "";
				title.append(date);
				const snippet = element("span", "nspp-messages-snippet", `${peer.latest.sender_id === account ? "我：" : ""}${preview(peer.latest.content)}`);
				if (peer.name === "系统通知" && peer.latest.sender_id !== account) snippet.prepend(nsmaxSystemTag(peer.latest.content, "nspp-messages-system-tag is-inline"));
				details.append(title, snippet);
				avatar.alt = peer.name;
				row.append(peer.name === "系统通知" ? avatar : avatarLink(avatar, peer.id), details);
				if (peer.unread) {
					const dot = element("span", "nspp-messages-unread");
					dot.setAttribute("aria-label", "有未读消息");
					row.append(dot);
				}
				row.addEventListener("click", () => navigate(peer.id), { signal: ctx.signal });
				conversations.append(row);
			}
			if (showEmpty) conversations.append(element("p", "nspp-messages-list-status", query ? "没有匹配的会话" : "还没有私信会话"));
			observeMore();
		}
		blockedMembers.subscribe(() => {
			if (!ctx.signal.aborted) renderList();
		}, ctx.signal);
		function restoreContacts(contacts) {
			for (const peer of contacts) {
				const old = peers.get(peer.id);
				if (!old || time(peer.latest.created_at) >= time(old.latest.created_at)) peers.set(peer.id, peer);
			}
			if (peers.size) listReady = true;
			renderList();
		}
		archive.contacts().then((contacts) => {
			if (!ctx.signal.aborted && owner() === account) restoreContacts(contacts);
		}).catch((error) => {
			if (!ctx.signal.aborted && !listBusy) listStatus.textContent = nsmaxErrorText(error, "本地存档读取失败");
		});
		async function loadList(next = false) {
			if (!panelValid() || listBusy) return;
			const requestSignal = signal();
			listBusy = true;
			refresh.disabled = true;
			more.disabled = true;
			const targetPage = next ? page + 1 : 1;
			listStatus.textContent = next ? "正在加载更多会话…" : listReady ? "正在刷新会话…" : "正在加载私信会话…";
			listStatus.classList.add("nspp-sweep-shine");
			listStatus.setAttribute("aria-busy", "true");
			renderList();
			try {
				const messages = rows(await api(`/list?page=${targetPage}`, { signal: requestSignal }));
				if (!panelValid() || requestSignal.aborted) return;
				for (const message of messages) {
					if (message.sender_id !== account && message.receiver_id !== account) continue;
					const id = message.sender_id === account ? message.receiver_id : message.sender_id;
					const old = peers.get(id);
					if (!old || time(message.created_at) >= time(old.latest.created_at)) peers.set(id, {
						id,
						name: (message.sender_id === account ? message.receiver_name : message.sender_name) || `用户 ${id}`,
						latest: message,
						unread: message.receiver_id === account && unread(message)
					});
				}
				listReady = true;
				if (next) page = targetPage;
				const signature = messages.map((row) => row.max_id ?? row.id ?? `${row.sender_id}:${row.receiver_id}:${row.created_at}`).join("|");
				if (next || page === 1) {
					more.hidden = messages.length === 0 || next && signature === listPageSignature;
					listPageSignature = signature;
				}
				listStatus.textContent = "";
				renderList();
				try {
					const contacts = await archive.mergeList(messages);
					if (panelValid() && !requestSignal.aborted) restoreContacts(contacts);
				} catch (error) {
					if (panelValid() && !requestSignal.aborted) listStatus.textContent = nsmaxErrorText(error, "本地存档保存失败");
				}
			} catch (error) {
				if (panelValid() && !requestSignal.aborted) {
					autoPaused = true;
					listStatus.textContent = nsmaxErrorText(error, "会话读取失败");
				}
			} finally {
				if (!requestSignal.aborted) {
					listBusy = false;
					listStatus.classList.remove("nspp-sweep-shine");
					listStatus.removeAttribute("aria-busy");
					refresh.disabled = false;
					more.disabled = false;
					renderList();
				}
			}
		}
		function renderThread(id, peerName, messages, first) {
			if (!valid() || active !== id) return;
			if (threadPeer !== peerName) {
				threadPeer = peerName;
				// 已经画好的消息行里对方头像的替代文字跟着换（名字从旧名、「用户 123」换成现在的名字时不为这个重建整段消息）
				for (const avatar of thread.querySelectorAll(":scope > .nspp-messages-message:not(.is-mine) .nspp-messages-avatar")) avatar.alt = peerName;
			}
			const system = peerName === "系统通知" || peerName === "系统消息";
			thread.classList.toggle("is-system-thread", system);
			name.textContent = peerName === "系统通知" ? "系统消息" : peerName;
			profile.href = `/space/${id}`;
			profile.hidden = false;
			userCard.show(peerName === "系统通知" ? void 0 : id, peerName);
			composer.hidden = system;
			updateSend();
			const limit = visibleHistory.get(id) || 200;
			const visible = messages.slice(-limit);
			const key = JSON.stringify([
				system,
				limit,
				messages.length,
				visible.map((row) => [
					row.id,
					row.max_id,
					row.local_id,
					row.content,
					row.created_at,
					row.is_markdown
				])
			]);
			if (key === threadKey && !first) return;
			// 要显示的节点按顺序列出来：内容没变（sig 相同）的沿用已经画好的
			const wanted = [];
			const want = (nodeKey, sig, build) => wanted.push({ nodeKey, sig, build });
			if (messages.length > limit) want("earlier", `${id}:${limit}:${messages.length}`, () => {
				const earlier = button(`加载更早的本地记录（还有 ${messages.length - limit} 条）`, "nspp-messages-earlier");
				earlier.addEventListener("click", () => {
					// 早的记录加在上面：原来最上面那条消息留在原处（锚在消息上，不锚在时间分隔线上：前面补上更早的消息以后，分隔线可能就不要了）
					scroller.hold(thread.querySelector(":scope > .nspp-messages-message"));
					visibleHistory.set(id, limit + 200);
					renderThread(id, threadPeer || peerName, histories.get(id) || messages, false);
				});
				return earlier;
			});
			let previous = 0;
			for (const message of visible) {
				const timestamp = time(message.created_at);
				const rowKey = messageKey(message);
				if (!system && timestamp && (!previous || timestamp - previous > 3e5)) {
					const text = forumTime(message.created_at)?.full || "";
					want(`stamp:${rowKey}`, `${text}\n${message.created_at}`, () => {
						const stamp = element("time", "nspp-messages-stamp", text);
						stamp.dateTime = message.created_at;
						return stamp;
					});
				}
				previous = timestamp;
				const mine = message.sender_id === account;
				const isMarkdown = message.is_markdown !== false && message.is_markdown !== 0;
				want(`row:${rowKey}`, JSON.stringify([mine, system, peerName === "系统通知", message.sender_id, message.content, isMarkdown, system && !mine ? message.created_at : ""]), () => messageRow(message, mine, system, isMarkdown, peerName));
			}
			if (!messages.length) want("empty", "", () => element("div", "nspp-messages-empty", "还没有聊天记录，发送第一条消息吧"));
			scroller.hold();
			// 本地刚发的那条换成服务器回来的同一条（键从 local: 变成 server:）：内容一样就接着用原来的节点，不换掉重画
			const spare = new Map();
			const keys = new Set(wanted.map((item) => item.nodeKey));
			for (const [nodeKey, entry] of threadNodes) if (!keys.has(nodeKey)) {
				if (!spare.has(entry.sig)) spare.set(entry.sig, entry);
				threadNodes.delete(nodeKey);
			}
			const nodes = wanted.map(({ nodeKey, sig, build }) => {
				let entry = threadNodes.get(nodeKey);
				if (entry?.sig !== sig) {
					const reuse = spare.get(sig);
					if (reuse) spare.delete(sig);
					entry = reuse || { node: build(), sig };
					threadNodes.set(nodeKey, entry);
				}
				return entry.node;
			});
			const keep = new Set(nodes);
			for (const child of [...thread.children]) if (!keep.has(child)) {
				scroller.unwatch(child);
				child.remove();
			}
			let cursor = thread.firstElementChild;
			for (const node of nodes) {
				if (node === cursor) {
					cursor = cursor.nextElementSibling;
					continue;
				}
				thread.insertBefore(node, cursor);
				scroller.watch(node);
			}
			// 系统消息右边的「3 分钟前」：沿用的节点不重建，字在这里跟着时间换
			if (system) for (const stamp of thread.querySelectorAll("time.nspp-messages-system-time")) {
				const date = forumTime(stamp.dateTime);
				if (date && stamp.textContent !== date.text) stamp.textContent = date.text;
			}
			threadKey = key;
			if (first) scroller.pin();
			else scroller.settle();
		}
		function messageRow(message, mine, system, isMarkdown, peerName) {
			const row = element("div", `nspp-messages-message${mine ? " is-mine" : system ? " is-system" : ""}`);
			const avatar = element("img", "nspp-messages-avatar");
			if (!mine && peerName === "系统通知") {
				avatar.setAttribute("data-system-avatar", "system");
				avatar.src = notificationAvatar("system");
			} else avatar.src = `/avatar/${message.sender_id}.png`;
			avatar.alt = mine ? "我" : peerName;
			avatar.loading = "lazy";
			const bubble = element("div", "nspp-messages-bubble");
			bubble.classList.toggle("is-markdown", isMarkdown);
			bubble.append(renderMessageMarkdown(message.content, isMarkdown));
			if (system && !mine) {
				// 左边一列换成种类小标（新帖 / 鸡腿 / 点赞…，各一种颜色）；正文里用户名加粗、「新的帖子」「评论」这类链接用同一种颜色
				const tag = nsmaxSystemTag(message.content);
				row.dataset.nsmaxKind = tag.dataset.nsmaxKind;
				for (const link of bubble.querySelectorAll("a[href]")) {
					if (link.querySelector("img")) continue;
					const user = /\/space\/\d+/.test(link.getAttribute("href") || "");
					link.classList.add(user ? "nspp-messages-system-user" : "nspp-messages-system-target");
					// 「你关注的用户stgunner发布了」：用户名和汉字之间站点没留空格，补一个（「被用户 heming 投喂鸡腿」本来就有，不重复；挨着标点、括号、@ 时不加）
					if (!user) continue;
					const before = link.previousSibling, after = link.nextSibling;
					if (before?.nodeType === 3 && /[\w\u4e00-\u9fff]$/.test(before.data)) before.data += " ";
					if (after?.nodeType === 3 && /^[\w\u4e00-\u9fff]/.test(after.data)) after.data = " " + after.data;
				}
				row.append(tag, bubble);
			} else row.append(!mine && peerName === "系统通知" ? avatar : avatarLink(avatar, message.sender_id), bubble);
			if (system && !mine) {
				const date = forumTime(message.created_at);
				if (date) {
					const stamp = element("time", "nspp-messages-system-time", date.text);
					stamp.dateTime = message.created_at;
					stamp.title = date.full;
					row.append(stamp);
				}
			}
			return row;
		}
		async function loadThread(first = false) {
			const id = active;
			if (!id || !valid() || threadBusy && !first) return;
			threadController.abort();
			threadController = new AbortController();
			const requestSignal = nsmaxSignalAny([signal(), threadController.signal]);
			threadBusy = true;
			retrySync.disabled = true;
			retrySync.textContent = "重试中…";
			let peerName = peers.get(id)?.name || `用户 ${id}`;
			if (first) {
				const known = histories.get(id);
				if (known?.length) renderThread(id, peerName, known, true);
				else {
					const loading = element("div", "nspp-messages-empty nspp-sweep-shine", "正在加载聊天记录…");
					loading.setAttribute("aria-busy", "true");
					setThread(loading);
				}
				status.textContent = "";
			}
			try {
				try {
					const saved = await archive.messages(id);
					if (!valid() || requestSignal.aborted || active !== id) return;
					const combined = mergeMessages(saved, histories.get(id) || []);
					histories.set(id, combined);
					peerName = peers.get(id)?.name || peerName;
					if (combined.length) renderThread(id, peerName, combined, first);
				} catch {
					if (first && valid() && active === id) status.textContent = "本地存档暂不可用，正在读取服务器记录";
				}
				const result = await api(`/with/${id}`, { signal: requestSignal });
				const incoming = rows(result).filter((row) => row.sender_id === id && row.receiver_id === account || row.sender_id === account && row.receiver_id === id);
				if (!valid() || requestSignal.aborted || active !== id) return;
				peerName = result.talkTo?.member_name || peers.get(id)?.name || `用户 ${id}`;
				let messages = mergeMessages(histories.get(id) || [], incoming);
				let saveError = "";
				try {
					messages = await archive.merge(id, peerName, messages);
				} catch (error) {
					saveError = nsmaxErrorText(error, "本地存档保存失败");
				}
				if (!valid() || requestSignal.aborted || active !== id) return;
				histories.set(id, messages);
				renderThread(id, peerName, messages, first && !threadKey);
				if (messages.length) {
					const latest = messages.at(-1);
					peers.set(id, {
						id,
						name: peerName,
						latest,
						unread: latest.receiver_id === account && unread(latest)
					});
					renderList();
				}
				status.textContent = deliveryStatus.get(id) || saveError;
				retrySync.hidden = !saveError;
				const ids = incoming.filter((row) => row.receiver_id === account && unread(row) && Number.isSafeInteger(row.id)).map((row) => row.id);
				if (ids.length && !document.hidden) try {
					await api("/markViewed", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ messages: ids }),
						signal: requestSignal
					});
					if (!valid() || requestSignal.aborted) return;
					const peer = peers.get(id);
					if (peer) peer.unread = false;
					renderList();
					refreshCounts();
					try {
						histories.set(id, await archive.merge(id, peerName, [], ids));
					} catch {
						if (active === id) {
							status.textContent = "已读状态已同步，本地存档保存失败";
							retrySync.hidden = false;
						}
					}
				} catch {
					if (valid() && active === id && !requestSignal.aborted) {
						status.textContent = "消息已加载，已读状态同步失败";
						retrySync.hidden = false;
					}
				}
			} catch (error) {
				if (valid() && active === id && !requestSignal.aborted) {
					const cached = histories.get(id) || [];
					status.textContent = cached.length ? "同步失败，当前显示本地保存的聊天记录" : nsmaxErrorText(error, "聊天记录读取失败");
					retrySync.hidden = false;
					if (first && !cached.length) setThread(element("div", "nspp-messages-empty", "聊天记录加载失败，请点击下方重试"));
				}
			} finally {
				if (!requestSignal.aborted) {
					threadBusy = false;
					retrySync.disabled = false;
					retrySync.textContent = "重试";
				}
			}
		}
		// 私信不用刷新页面也能看到新消息：面板开着、停在私信分类时每 12 秒静默对一次
		//（看不见的标签页不跑；正在看历史记录时不滚动；测试可用 ?nsmax-msg-poll=1 把间隔缩到 1 秒）
		const pollSeconds = Number(new URLSearchParams(location.search).get("nsmax-msg-poll"));
		const pollInterval = Number.isFinite(pollSeconds) && pollSeconds > 0 ? Math.max(800, pollSeconds * 1000) : 12000;
		let liveTimer = 0, liveBusy = false;
		async function pollList() {
			if (!panelValid() || listBusy || threadBusy) return;
			try {
				const messages = rows(await api("/list?page=1", { signal: signal() }));
				if (!panelValid()) return;
				let changed = false;
				for (const message of messages) {
					if (message.sender_id !== account && message.receiver_id !== account) continue;
					const id = message.sender_id === account ? message.receiver_id : message.sender_id;
					const old = peers.get(id);
					if (!old || time(message.created_at) > time(old.latest.created_at)) {
						peers.set(id, {
							id,
							name: (message.sender_id === account ? message.receiver_name : message.sender_name) || `用户 ${id}`,
							latest: message,
							unread: message.receiver_id === account && unread(message)
						});
						changed = true;
					}
				}
				if (changed) renderList();
			} catch {}
		}
		async function pollThread() {
			const id = active;
			if (!id || !valid() || threadBusy || document.hidden) return;
			let incoming;
			try {
				incoming = rows(await api(`/with/${id}`));
			} catch {
				return;
			}
			if (!valid() || active !== id) return;
			// 以前这里先取出 id 再按 row.id 过滤，集合永远是空的：每 12 秒都当成有新消息，重画会话列表、整段写一遍本地存档
			const known = new Set((histories.get(id) || []).map(messageKey));
			const fresh = incoming.filter((row) => !known.has(messageKey(row)));
			if (!fresh.length) return;
			const peerName = peers.get(id)?.name || `用户 ${id}`;
			const messages = mergeMessages(histories.get(id) || [], incoming);
			histories.set(id, messages);
			// 在底部就跟到底，正在翻历史时不打断（见 nsmaxChatScroller）
			renderThread(id, peerName, messages, false);
			const latest = messages.at(-1);
			if (latest) peers.set(id, { id, name: peerName, latest, unread: false });
			renderList();
			refreshCounts();
			const unreadIds = incoming.filter((row) => row.receiver_id === account && unread(row) && Number.isSafeInteger(row.id)).map((row) => row.id);
			if (unreadIds.length) {
				api("/markViewed", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ messages: unreadIds }),
					signal: signal()
				}).then(() => refreshCounts()).catch(() => {});
			}
			try {
				await archive.merge(id, peerName, messages);
			} catch {}
		}
		async function liveTick() {
			if (liveBusy || ctx.signal.aborted || document.hidden || root.hidden) return;
			liveBusy = true;
			try {
				await pollThread();
				if (!active) await pollList();
				refreshCounts();
			} finally {
				liveBusy = false;
			}
		}
		const startLive = () => {
			if (!liveTimer) liveTimer = setInterval(() => { void liveTick(); }, pollInterval);
		};
		const stopLive = () => {
			if (liveTimer) {
				clearInterval(liveTimer);
				liveTimer = 0;
			}
		};
		document.addEventListener("visibilitychange", () => {
			if (document.hidden) stopLive();
			else if (!root.hidden) startLive();
		}, { signal: ctx.signal });
		function navigate(id) {
			history.pushState(null, "", `/notification#/message?mode=${id ? `talk&to=${id}` : "list"}`);
			syncRoute();
		}
		function syncRoute() {
			const next = location.hash.match(/^#\/(atMe|reply|message)(?:\?|$)/)?.[1]
				|| document.querySelector(".app-switch a.router-link-active, .app-switch a.router-link-exact-active")?.getAttribute("href")?.match(/^#\/(atMe|reply|message)/)?.[1]
				|| (!location.hash || location.hash === "#" || location.hash === "#/" ? "atMe" : void 0);
			const params = new URLSearchParams(location.hash.split("?")[1] || "");
			returnToNew.hidden = params.get("native") !== "1";
			if (!next) suppressed = false;
			const show = attachToNative() && !!next && !suppressed && params.get("native") !== "1";
			const wasHidden = root.hidden;
			root.hidden = !show;
			if (nativeContainer) nativeContainer.dataset.nsppMessageView = show ? "new" : "native";
			document.documentElement.toggleAttribute("data-nspp-messages-new", !!nativeContainer && show);
			nativeToolbar.hidden = show || !next;
			if (!show) {
				stopLive();
				saveDraft();
				routeController.abort();
				threadController.abort();
				threadBusy = false;
				listBusy = false;
				active = void 0;
				category = void 0;
				inbox.show();
				return;
			}
			startLive();
			const changed = wasHidden || category !== next;
			if (changed) {
				saveDraft();
				active = void 0;
				routeController.abort();
				threadController.abort();
				routeController = new AbortController();
				threadBusy = false;
				listBusy = false;
				category = next;
				root.classList.toggle("has-conversation", category !== "message");
				chat.hidden = category !== "message";
				chatHeader.hidden = category !== "message";
				sidebar.hidden = category !== "message";
				inbox.toolbar.hidden = category === "message";
				root.dataset.nsmaxView = category === "message" ? "message" : "notice";
				userCard.show();
				inbox.show(category === "message" ? void 0 : category);
				navigation.querySelectorAll("a").forEach((link) => {
					if (link.dataset.category === category) link.setAttribute("aria-current", "page");
					else link.removeAttribute("aria-current");
				});
				refreshCounts();
				more.disabled = false;
				refresh.disabled = false;
				contactsScrolled = false;
				if (category === "message") loadList();
				renderList();
			}
			if (category !== "message") return;
			const idText = params.get("to") || "";
			const id = /^[1-9]\d*$/.test(idText) && Number.isSafeInteger(Number(idText)) ? Number(idText) : void 0;
			if (active === id && !changed) return;
			saveDraft();
			active = id;
			threadController.abort();
			threadBusy = false;
			threadKey = "";
			// 换会话：上一个会话画好的节点（包括「加载更早」按钮，它记着是哪个会话）一个都不留
			setThread();
			userCard.show(id && peers.get(id)?.name !== "系统通知" ? id : void 0, id ? peers.get(id)?.name : "");
			retrySync.hidden = true;
			retrySync.disabled = false;
			retrySync.textContent = "重试";
			root.classList.toggle("has-conversation", !!id);
			profile.hidden = true;
			composer.hidden = !id || peers.get(id)?.name === "系统通知";
			const draft = id ? drafts.get(id) : void 0;
			input.value = draft?.text || "";
			markdown.checked = draft?.markdown ?? true;
			editor.activate();
			name.textContent = id ? peers.get(id)?.name || "聊天" : "消息";
			back.hidden = !id;
			status.textContent = id ? deliveryStatus.get(id) || "" : "";
			updateSend();
			renderList();
			if (id) loadThread(true);
			else setThread(empty);
		}
		composer.addEventListener("submit", async (event) => {
			event.preventDefault();
			const id = active, content = input.value.trim(), markdownEnabled = markdown.checked;
			if (!id || !content || !valid() || sending.has(id) || uncertain.has(id) || editor.busy(id)) return;
			saveDraft();
			sending.add(id);
			updateSend();
			status.textContent = "";
			try {
				const result = await ctx.request(`${endpoint}/send`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						receiverUid: id,
						content,
						markdown: markdownEnabled
					}),
					signal: ctx.signal
				});
				if (owner() !== account || ctx.signal.aborted) return;
				if (result?.success === false) {
					deliveryStatus.set(id, result.message || "发送失败，请稍后重试");
					return;
				}
				if (result?.success !== true) throw new Error("发送结果未确认");
				drafts.delete(id);
				deliveryStatus.delete(id);
				if (active === id) {
					input.value = "";
					editor.activate();
				}
				const acceptedId = Number.isSafeInteger(result.data?.id) ? result.data.id : void 0;
				const latest = {
					id: acceptedId,
					local_id: acceptedId === void 0 ? crypto.randomUUID() : void 0,
					after_id: (histories.get(id) || []).reduce((last, row) => Math.max(last, row.id || row.max_id || 0), 0),
					sender_id: account,
					receiver_id: id,
					content,
					created_at: result.data?.created_at || new Date().toISOString(),
					viewed: true,
					is_markdown: markdownEnabled
				};
				const peerName = peers.get(id)?.name || (active === id ? name.textContent : `用户 ${id}`);
				histories.set(id, mergeMessages(histories.get(id) || [], [latest]));
				peers.set(id, {
					id,
					name: peerName,
					latest,
					unread: false
				});
				renderList();
				if (active === id && valid()) renderThread(id, peerName, histories.get(id), true);
				try {
					histories.set(id, await archive.merge(id, peerName, [latest]));
				} catch {
					deliveryStatus.set(id, "消息已发送，本地保存失败，请检查浏览器存储空间");
				}
				if (active === id && valid()) await loadThread(true);
			} catch {
				if (!ctx.signal.aborted && owner() === account) {
					uncertain.add(id);
					deliveryStatus.set(id, "发送结果未确认，草稿已保留。请刷新聊天记录核对后，再编辑草稿发送，避免重复。");
				}
			} finally {
				sending.delete(id);
				if (active === id && valid()) {
					if (deliveryStatus.has(id)) status.textContent = deliveryStatus.get(id);
					updateSend();
					refocusComposer(id);
				}
			}
		}, { signal: ctx.signal });
		input.addEventListener("input", () => {
			if (active) {
				uncertain.delete(active);
				deliveryStatus.delete(active);
			}
			saveDraft();
			status.textContent = "";
			updateSend();
		}, { signal: ctx.signal });
		markdown.addEventListener("change", saveDraft, { signal: ctx.signal });
		input.addEventListener("keydown", (event) => {
			if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
			event.preventDefault();
			if (!event.repeat && !send.disabled) composer.requestSubmit();
		}, { signal: ctx.signal });
		search.addEventListener("input", renderList, { signal: ctx.signal });
		retrySync.addEventListener("click", () => {
			if (!retrySync.disabled) loadThread();
		}, { signal: ctx.signal });
		refresh.addEventListener("click", () => {
			autoPaused = false;
			loadList();
			if (active) loadThread();
		}, { signal: ctx.signal });
		more.addEventListener("click", () => {
			autoPaused = false;
			loadList(true);
		}, { signal: ctx.signal });
		back.addEventListener("click", () => navigate(), { signal: ctx.signal });
		original.addEventListener("click", () => {
			suppressed = true;
			const params = new URLSearchParams(location.hash.split("?")[1] || "");
			params.set("native", "1");
			location.hash = `#/${category || "atMe"}?${params}`;
			syncRoute();
		}, { signal: ctx.signal });
		returnToNew.addEventListener("click", () => {
			const params = new URLSearchParams(location.hash.split("?")[1] || "");
			const id = Number(params.get("to"));
			const nativeHost = Array.from(nativeContainer?.querySelectorAll(".md-editor") || []).find((host) => !root.contains(host));
			const text = ((nativeHost?.querySelector(".CodeMirror"))?.CodeMirror)?.getValue() || nativeHost?.querySelector("textarea")?.value || "";
			if (Number.isSafeInteger(id) && id > 0 && text) drafts.set(id, {
				text,
				markdown: true
			});
			params.delete("native");
			suppressed = false;
			history.pushState(null, "", `/notification${location.hash.split("?")[0] || "#/message"}${params.size ? `?${params}` : ""}`);
			syncRoute();
		}, { signal: ctx.signal });
		markAll.addEventListener("click", async () => {
			if (!panelValid() || markAll.disabled) return;
			markAll.disabled = true;
			const kind = category;
			const requestSignal = signal();
			try {
				if (kind === "message") {
					await api("/markViewed?all=true", {
						method: "POST",
						signal: requestSignal
					});
					if (!requestSignal.aborted) {
						peers.forEach((peer) => {
							peer.unread = false;
						});
						renderList();
						await Promise.all([...peers.values()].map(async (peer) => {
							histories.set(peer.id, await archive.merge(peer.id, peer.name, [], "all"));
						}));
					}
				} else await inbox.markAll();
				if (panelValid()) refreshCounts();
			} catch (error) {
				if (panelValid() && !requestSignal.aborted) ctx.notify(nsmaxErrorText(error, "标记已读失败"));
			} finally {
				markAll.disabled = false;
			}
		}, { signal: ctx.signal });
		const followLink = (event) => {
			if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
			if (!(event.target instanceof Element)) return;
			const link = event.target.closest("a[href]");
			if (!link) return;
			const url = new URL(link.href, location.href);
			if (url.origin !== location.origin || url.pathname !== "/notification" || url.hash && !/^#\/(atMe|reply|message)(?:\?|$)/.test(url.hash) || suppressed || new URLSearchParams(location.hash.split("?")[1] || "").get("native") === "1") return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if (url.href !== location.href) history.pushState(null, "", url);
			syncRoute();
		};
		document.addEventListener("click", followLink, {
			capture: true,
			signal: ctx.signal
		});
		window.addEventListener("hashchange", syncRoute, { signal: ctx.signal });
		window.addEventListener("popstate", syncRoute, { signal: ctx.signal });
		const poll = () => {
			if (!panelValid() || document.hidden) return;
			refreshCounts();
			if (category === "message") {
				loadList();
				if (active && !sending.has(active)) loadThread();
			} else inbox.refresh();
		};
		const timer = setInterval(poll, 6e4);
		document.addEventListener("visibilitychange", poll, { signal: ctx.signal });
		const stopMount = ctx.watch(() => {
			if (!(root.isConnected && root.parentElement === nativeContainer) && attachToNative()) syncRoute();
		});
		const syncSystemAvatars = () => {
			if (!panelValid()) return;
			const src = notificationAvatar("system");
			for (const img of root.querySelectorAll("img[data-system-avatar]")) {
				if (img.src !== src) img.src = src;
			}
			if (category === "message") renderList();
		};
		const themeObserver = new MutationObserver(syncSystemAvatars);
		themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-nsmax-dark", "class"] });
		if (document.body) themeObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });
		ctx.signal.addEventListener("abort", () => {
			themeObserver.disconnect();
			try { archive.close(); } catch {}
		}, { once: true });
		syncRoute();
		return () => {
			stopMount();
			lifetime.abort();
			clearInterval(timer);
			moreObserver?.disconnect();
			routeController.abort();
			threadController.abort();
			inbox.stop();
			archive.close();
			userCard.stop();
			root.remove();
			tabs.remove();
			nativeToolbar.remove();
			nativeContainer?.classList.remove("nspp-messages-container");
			nativeContainer?.removeAttribute("data-nspp-message-view");
			document.documentElement.removeAttribute("data-nspp-messages-new");
			drafts.clear();
			histories.clear();
			visibleHistory.clear();
		};
	}
	var messagesFeature = {
		id: "private-messages",
		title: "紧凑消息中心",
		description: "会话与消息按账号本地存档、去重合并；默认 Markdown 编辑器支持图片上传与预览，可切回原版。",
		group: "操作辅助",
		defaults: { enabled: true },
		mount(ctx) {
			if (location.pathname !== "/notification") return;
			let account, dispose;
			const stop = ctx.watch(() => {
				const uid = unsafeWindow$1.__config__?.user?.member_id;
				if (uid === account) return;
				dispose?.();
				dispose = void 0;
				account = uid;
				if (uid) dispose = mountChat(ctx, uid);
			});
			return () => {
				stop();
				dispose?.();
			};
		}
	};
