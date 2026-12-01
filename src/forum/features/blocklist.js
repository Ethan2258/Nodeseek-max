	var normalizeMemberName = (value) => String(value ?? "").trim().replace(/^@/, "").replace(/\s+/g, " ").toLowerCase();
	function parseBlocklistEntries(value) {
		const result = value;
		if (result?.success !== true || !Array.isArray(result.data)) throw new Error("黑名单查询失败");
		const ids = new Set();
		const names = new Set();
		for (const row of result.data) {
			const id = String(row?.block_member_id ?? "");
			if (!/^[1-9]\d*$/.test(id)) throw new Error("黑名单格式异常");
			ids.add(id);
			const name = normalizeMemberName(row?.block_member_name);
			if (name) names.add(name);
		}
		return {
			ids,
			names
		};
	}
	// 黑名单成员登记表：「站点黑名单」模块写入，消息中心与原生通知页读取，
	// 用于隐藏黑名单用户发来的 @、回复和私信通知（合并自「NodeSeek 自动屏蔽黑名单用户通知」）。
	var blockedMembers = {
		active: false,
		ids: new Set(),
		names: new Set(),
		listeners: new Set(),
		has(id, name) {
			if (!this.active) return false;
			const key = String(id ?? "");
			if (/^[1-9]\d*$/.test(key) && this.ids.has(key)) return true;
			const normalized = normalizeMemberName(name);
			return !!normalized && this.names.has(normalized);
		},
		set(ids, names) {
			this.ids = ids;
			this.names = names;
			for (const listener of this.listeners) try {
				listener();
			} catch {}
		},
		subscribe(listener, signal) {
			this.listeners.add(listener);
			signal?.addEventListener("abort", () => this.listeners.delete(listener), { once: true });
		}
	};
	var BLOCKLIST_MAX_AGE = 3e5;
	var blockedRowSelector = "li, [role=\"listitem\"], [class*=\"notification-item\" i], [class*=\"message-item\" i], [class*=\"notice-item\" i], [class*=\"list-item\" i]";
	var memberLinkSelector = "a[href*=\"/space/\"], a[href*=\"to=\"]";
	function linkMember(link) {
		try {
			const url = new URL(link.getAttribute("href") || "", location.origin);
			if (url.origin !== location.origin) return null;
			let id = "", name = "";
			const profile = decodeURIComponent(url.pathname).match(/^\/space\/([^/?#]+)/i)?.[1];
			if (profile) {
				if (/^\d+$/.test(profile)) id = profile;
				else name = profile;
			}
			const to = url.searchParams.get("to") || (url.hash.includes("?") ? new URLSearchParams(url.hash.slice(url.hash.indexOf("?") + 1)).get("to") : null);
			if (!id && to && /^\d+$/.test(to)) id = to;
			if (!id && !name) return null;
			return {
				id,
				name: name || link.textContent || ""
			};
		} catch {
			return null;
		}
	}
	function blockedNoticeRow(link) {
		let node = link.parentElement;
		for (let depth = 0; node && depth < 8 && node !== document.body; depth++, node = node.parentElement) {
			if (node.matches("main, header, nav, aside, footer, [id^=\"nsk-\"], .nspp-messages-container")) return null;
			if (node.matches(blockedRowSelector)) return node;
		}
		return null;
	}
	var officialBlocklist = {
		id: "official-blocklist",
		title: "站点黑名单",
		description: "按站点当前屏蔽状态显示操作；可隐藏黑名单用户发来的 @、回复与私信通知。",
		group: "用户",
		defaults: {
			enabled: true,
			hideNotifications: true
		},
		fields: { hideNotifications: {
			label: "隐藏黑名单用户的 @、回复与私信通知",
			type: "boolean"
		} },
		mount(ctx) {
			const buttons = new Map();
			let blocked = new Set();
			let names = new Set();
			let loaded = false, checked = 0;
			let fetching;
			const pending = new Set();
			const hideNotices = ctx.get("hideNotifications") === true;
			const onNotificationPage = () => location.pathname === "/notification";
			const currentUser = () => {
				const uid = unsafeWindow$1.__config__?.user?.member_id;
				return uid ? String(uid) : "";
			};
			const persist = () => {
				const uid = currentUser();
				if (uid) ctx.set("cache", {
					uid,
					ids: [...blocked],
					names: [...names],
					time: Date.now()
				});
			};
			const publish = (ids, list) => {
				if (hideNotices) blockedMembers.set(new Set(ids), new Set(list));
			};
			const cachedAt = () => {
				const cache = ctx.get("cache");
				return cache && cache.uid === currentUser() && typeof cache.time === "number" ? cache.time : 0;
			};
			if (hideNotices) {
				blockedMembers.active = true;
				const cache = ctx.get("cache");
				if (cache && currentUser() && cache.uid === currentUser() && Array.isArray(cache.ids)) publish(cache.ids.map(String).filter((id) => /^[1-9]\d*$/.test(id)), (Array.isArray(cache.names) ? cache.names : []).filter((name) => typeof name === "string"));
				ctx.signal.addEventListener("abort", () => {
					blockedMembers.active = false;
				}, { once: true });
			}
			function render() {
				buttons.forEach(({ id, name, button }) => {
					button.disabled = !!fetching || pending.has(id);
					const label = button.disabled ? "…" : !loaded ? "重试" : blocked.has(id) ? "取消屏蔽" : "屏蔽";
					if (button.textContent !== label) button.replaceChildren(siteIcon("forbid"), document.createTextNode(label));
					button.title = button.disabled ? "查询中" : !loaded ? "重试查询黑名单" : `${blocked.has(id) ? "解除屏蔽" : "屏蔽"} ${name}`;
					button.setAttribute("aria-label", button.title);
					if (button.disabled) button.setAttribute("aria-busy", "true");
					else button.removeAttribute("aria-busy");
					button.dataset.blocked = String(loaded && blocked.has(id));
				});
			}
			function refresh() {
				if (fetching) return fetching;
				fetching = Promise.resolve().then(async () => {
					const entries = parseBlocklistEntries(await ctx.request("/api/block-list/list"));
					blocked = entries.ids;
					names = entries.names;
					loaded = true;
					checked = Date.now();
					persist();
					publish(blocked, names);
				}).catch((error) => {
					loaded = false;
					throw error;
				}).finally(() => {
					fetching = void 0;
					render();
				});
				render();
				return fetching;
			}
			// Native profile cards own user actions; do not create invisible per-anchor cards.
			const stop = () => {};
			if (!hideNotices) return () => {
				stop();
				buttons.forEach(({ button, release }) => {
					button.remove();
					release();
				});
			};
			// 原生通知页（未启用紧凑消息中心或切回原版时）：按 /space/ID、私信 to=ID 与用户名定位通知行并隐藏。
			// 紧凑消息中心在数据层过滤，不经过这里。
			_css("[data-nsmax-blocked]{display:none!important}");
			const hiddenRows = new Set();
			const rowBlocked = (row) => Array.from(row.querySelectorAll(memberLinkSelector)).some((link) => {
				const member = linkMember(link);
				return !!member && blockedMembers.has(member.id, member.name);
			});
			const scanNative = () => {
				for (const row of hiddenRows) if (!row.isConnected || !onNotificationPage() || !rowBlocked(row)) {
					row.removeAttribute("data-nsmax-blocked");
					hiddenRows.delete(row);
				}
				if (!onNotificationPage() || !blockedMembers.ids.size && !blockedMembers.names.size) return;
				document.querySelectorAll(memberLinkSelector).forEach((link) => {
					if (link.closest(".nspp-messages, #nspp-tools, .nspp-user-hover, .nspp-profile-dialog, [data-nsmax-blocked]")) return;
					const member = linkMember(link);
					if (!member || !blockedMembers.has(member.id, member.name)) return;
					const row = blockedNoticeRow(link);
					if (!row) return;
					row.setAttribute("data-nsmax-blocked", "");
					hiddenRows.add(row);
				});
			};
			const stopScan = ctx.watch(scanNative);
			blockedMembers.subscribe(scanNative, ctx.signal);
			// 只在通知页同步名单：缓存超过 5 分钟、窗口重新获得焦点或页面重新可见时才请求，避免每页都查接口。
			const sync = () => {
				if (!onNotificationPage() || !currentUser() || document.hidden || fetching) return;
				if (Date.now() - cachedAt() < BLOCKLIST_MAX_AGE) return;
				refresh().catch(() => {});
			};
			sync();
			const timer = setInterval(sync, 6e4);
			window.addEventListener("focus", sync, { signal: ctx.signal });
			document.addEventListener("visibilitychange", sync, { signal: ctx.signal });
			window.addEventListener("hashchange", scanNative, { signal: ctx.signal });
			window.addEventListener("popstate", scanNative, { signal: ctx.signal });
			return () => {
				stop();
				stopScan();
				clearInterval(timer);
				for (const row of hiddenRows) row.removeAttribute("data-nsmax-blocked");
				hiddenRows.clear();
				buttons.forEach(({ button, release }) => {
					button.remove();
					release();
				});
			};
		}
	};
	var authors = ".author-info > a[href*=\"/space/\"], .info-author, .post-author";
	// 「本地好友」（2026-10-18 按用户要求删掉）：只剩站点黑名单
	var relationshipFeatures = [officialBlocklist];
