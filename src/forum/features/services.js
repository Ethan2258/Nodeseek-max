	function control(label, fn, ctx) {
		const el = document.createElement("button");
		el.type = "button";
		el.textContent = label;
		const icon = label === "关闭" ? "close" : label === "刷新" || label === "更新" ? "refresh" : label === "停止" ? "stop" : void 0;
		if (icon) el.prepend(toolIcon(icon));
		if (label === "关闭") {
			el.replaceChildren(toolIcon("close"));
			el.title = label;
			el.setAttribute("aria-label", label);
		}
		el.addEventListener("click", fn, { signal: ctx.signal });
		return el;
	}
	// 站点「每页楼数」设置在 __config__ 里拼成 commmentPerPage（三个 m）；改过每页楼数的人，通知链接要按这个数算页（上游 NodeSeek++ 26.1030 同样修了）
	function nsmaxCommentsPerPage() {
		const config = unsafeWindow$1.__config__;
		const value = Number(config?.commmentPerPage ?? config?.commentPerPage);
		return Number.isSafeInteger(value) && value > 0 ? value : 10;
	}
	// 消息中心标完已读后把新的未读数发到这里，别的标签页的资料卡角标马上跟着清零，不用等下一分钟的轮询（上游 NodeSeek++ 26.1030）
	var nsmaxUnreadChannel = (uid) => `nspp:unread:${location.host}:${uid}`;
	function footprintHref(post, floor, perPage = nsmaxCommentsPerPage()) {
		return `/post-${post}-${Math.max(1, Math.ceil(floor / Math.max(1, perPage)))}#${floor}`;
	}
	// 悬停预加载有没有用上（2026-10-25）：sessionStorage 保留本标签页记录，localStorage 共享给新标签页（noopener 不会复制 sessionStorage）。
	// 就看浏览器是不是拿的那份预取（deliveryType）。最近 20 次记在 localStorage（nsmax:prefetch-stats），设置 → 关于里显示：
	// 一个都没用上多半是 Chrome 的「预加载网页」关了或开着节能模式，脚本自己看不到这两个设置
	function nsmaxPrefetchRecent() {
		try {
			const recent = JSON.parse(localStorage.getItem("nsmax:prefetch-stats") || "{}")?.recent;
			return Array.isArray(recent) ? recent.filter(value => value === 0 || value === 1).slice(-20) : [];
		} catch {
			return [];
		}
	}
	function nsmaxPrefetchEntries(storage) {
		try {
			const list = JSON.parse(storage.getItem("nsmax:prefetched") || "[]");
			return Array.isArray(list) ? list.filter(entry => typeof entry?.href === "string" && Number.isFinite(entry.at) && Date.now() - entry.at >= 0 && Date.now() - entry.at < 3e5).slice(-20) : [];
		} catch { return []; }
	}
	function nsmaxRememberPrefetch(href) {
		for (const storage of [sessionStorage, localStorage]) try {
			const list = nsmaxPrefetchEntries(storage).filter(entry => entry.href !== href).slice(-19);
			list.push({ href, at: Date.now() });
			storage.setItem("nsmax:prefetched", JSON.stringify(list));
		} catch {}
	}
	function nsmaxRecordPrefetchUse() {
		try {
			const nav = performance.getEntriesByType("navigation")[0];
			const here = location.href.split("#")[0];
			let found = false;
			for (const storage of [sessionStorage, localStorage]) try {
				const list = nsmaxPrefetchEntries(storage);
				if (!list.some(item => item.href === here)) continue;
				found = true;
				storage.setItem("nsmax:prefetched", JSON.stringify(list.filter(item => item.href !== here)));
			} catch {}
			// 不支持 deliveryType 的浏览器不把「无法判断」算成「没用上」；刷新、前进后退不重复记。
			if (!found || nav?.type !== "navigate" || typeof nav.deliveryType !== "string") return;
			const recent = [...nsmaxPrefetchRecent(), nav.deliveryType === "navigational-prefetch" ? 1 : 0].slice(-20);
			localStorage.setItem("nsmax:prefetch-stats", JSON.stringify({ recent, at: Date.now() }));
		} catch {}
	}
	var serviceFeatures = [
		{
			id: "notification-categories",
			title: "通知分类",
			description: "侧边卡片分别显示回复、@我、私信；每60秒检查，新回复、@我和私信使用系统通知，失败保留上次结果。",
			group: "操作辅助",
			defaults: { enabled: true },
			mount(ctx) {
				const initialize = () => {
					const user = unsafeWindow$1.__config__?.user;
					const uid = user?.member_id;
					if (!uid) return;
					const cacheKey = `counts:${uid}`;
					// 关注 / 粉丝页把别人的资料卡也画成 .user-stat：只认带通知链接的那张（自己的）
					const ownStat = () => Array.from(document.querySelectorAll(".user-stat")).find((stat) => stat.querySelector("a[href^=\"/notification\"]"));
					const originals = new Map();
					const rows = [
						"reply",
						"atMe",
						"message"
					].map(() => document.createElement("div"));
					rows.forEach((row) => {
						row.className = "nspp-notification-row";
					});
					const place = () => {
						const card = ownStat();
						const columns = card?.querySelectorAll(".stat-block");
						if (columns && columns.length >= 2) rows.forEach((row, index) => {
							const target = columns[index === 1 ? 1 : 0];
							if (row.parentElement !== target) target.append(row);
						});
						else rows.forEach((row) => row.remove());
						card?.querySelectorAll("a[href^=\"/notification\"]").forEach((anchor) => {
							if (anchor.classList.contains("nspp-notification-link")) return;
							if (!originals.has(anchor)) originals.set(anchor, anchor.hidden);
							// 每次页面变动都会跑到这里：已经处理过的不再重写（写同样的值也算一次属性变动）
							if (!anchor.hidden) anchor.hidden = true;
							if (!anchor.classList.contains("nspp-original-notification")) anchor.classList.add("nspp-original-notification");
							const wrap = anchor.parentElement;
							if (wrap && !wrap.classList.contains("stat-block") && !wrap.classList.contains("nspp-original-notification-wrap") && wrap.parentElement?.classList.contains("stat-block") && wrap.children.length === 1) wrap.classList.add("nspp-original-notification-wrap");
						});
						if (columns && columns.length >= 2 && typeof nsmaxIconSwapper === "object" && nsmaxIconSwapper) nsmaxIconSwapper.apply("right");
					};
					let pending = false;
					let failed = false;
					let lastAttempt = 0;
					let lastRenderKey = "";
					const render = (counts) => {
						if (!counts) return;
						const hasNativeTemplate = !!ownStat()?.querySelector("a[href^=\"/notification\"]:not(.nspp-notification-link)");
						const renderKey = `${counts.reply}|${counts.atMe}|${counts.message}|${hasNativeTemplate}`;
						if (renderKey === lastRenderKey && rows.every((row) => row.isConnected && row.querySelector("a.nspp-notification-link"))) return;
						lastRenderKey = renderKey;
						const links = [];
						for (const [key, label, path] of [
							[
								"reply",
								"回复",
								"reply"
							],
							[
								"atMe",
								"我",
								"atMe"
							],
							[
								"message",
								"私信",
								"message?mode=list"
							]
						]) {
							const count = counts[key];
							if (!Number.isFinite(count) || count < 0) throw new Error("Invalid count");
							const a = document.createElement("a");
							a.href = `/notification#/${path}`;
							a.className = "nspp-notification-link";
							const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
							icon.setAttribute("viewBox", "0 0 24 24");
							icon.setAttribute("fill", "none");
							icon.setAttribute("stroke", "currentColor");
							icon.setAttribute("stroke-width", "1.5");
							icon.setAttribute("stroke-linecap", "round");
							icon.setAttribute("stroke-linejoin", "round");
							icon.setAttribute("aria-hidden", "true");
							icon.classList.add("nspp-notification-icon");
							const shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
							shape.setAttribute("d", key === "reply" ? NSMAX_LINE_ICONS.reply : key === "atMe" ? NSMAX_LINE_ICONS.at : NSMAX_LINE_ICONS.messages);
							icon.append(shape);
							const template = ownStat()?.querySelector("a[href^=\"/notification\"]:not(.nspp-notification-link)");
							const native = template?.cloneNode(true);
							// 主题换上的线条图标不属于站点结构：复制时去掉它、还原原图标，按原来的子元素位置改文字与角标（NodeSeek Max）。
							native?.querySelectorAll(".nsmax-icon").forEach((icon) => icon.remove());
							native?.querySelectorAll("[data-nsmax-icon-orig]").forEach((icon) => icon.removeAttribute("data-nsmax-icon-orig"));
							if (native && native.children.length >= 3 && native.querySelector("svg")) {
								native.removeAttribute("id");
								native.hidden = false;
								native.classList.remove("nspp-original-notification");
								native.classList.add("nspp-notification-link");
								native.href = a.href;
								const nativeIcon = native.querySelector("svg");
								if (key !== "reply") {
									const symbol = key === "atMe" ? "at-sign" : "envelope-one";
									if (document.getElementById(symbol)) {
										const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
										use.setAttribute("href", `#${symbol}`);
										nativeIcon.replaceChildren(use);
									} else {
										for (const attr of [
											"viewBox",
											"fill",
											"stroke",
											"stroke-width",
											"stroke-linecap",
											"stroke-linejoin"
										]) nativeIcon.setAttribute(attr, icon.getAttribute(attr));
										nativeIcon.replaceChildren(shape);
									}
								}
								native.children[1].textContent = `${label} `;
								const badge = native.lastElementChild;
								badge.textContent = String(count);
								badge.classList.toggle("notify-count", count > 0);
								badge.classList.add(count > 0 ? "nspp-unread-count" : "nspp-read-count");
								links.push(native);
								const rowTemplate = template.parentElement;
								if (rowTemplate && !rowTemplate.classList.contains("stat-block")) {
									const index = links.length - 1;
									const row = rowTemplate.cloneNode(false);
									row.removeAttribute("id");
									row.hidden = false;
									row.classList.add("nspp-notification-row");
									row.append(...rows[index].childNodes);
									rows[index].replaceWith(row);
									rows[index] = row;
								}
							} else {
								const text = document.createElement("span");
								text.textContent = label;
								a.append(icon, text);
								const badge = document.createElement("span");
								badge.textContent = String(count);
								badge.className = count > 0 ? "notify-count nspp-unread-count" : "nspp-read-count";
								a.append(badge);
								links.push(a);
							}
						}
						links.forEach((link, index) => {
							const old = rows[index].querySelector("a");
							if (old) old.replaceWith(link);
							else rows[index].prepend(link);
						});
						if (typeof nsmaxIconSwapper === "object" && nsmaxIconSwapper) nsmaxIconSwapper.apply("right");
						if (typeof nsmaxBuildAccountCard === "function") nsmaxBuildAccountCard();
					};
					// 新数字：画出来、记下；announce 时和上次比，多出来的发系统通知
					const update = (counts, announce) => {
						const previous = ctx.get(cacheKey);
						render(counts);
						ctx.set(cacheKey, counts);
						if (announce && previous && !ctx.signal.aborted) for (const [key, label, title, path] of [
									[
										"reply",
										"评论/回复",
										"收到了评论/回复",
										"reply"
									],
									[
										"atMe",
										"@提醒",
										"有人 @你",
										"atMe"
									],
									[
										"message",
										"私信",
										"收到了私信",
										"message?mode=list"
									]
								]) {
									const before = previous[key];
									const count = counts[key];
									if (!Number.isFinite(before) || before < 0 || !Number.isFinite(count) || count <= before) continue;
									const message = `收到 ${count - before} 条新${label}，当前有 ${count} 条${label}未读`;
									if (!systemNotify(message, `${location.origin}/notification#/${path}`, `nspp:${location.hostname}:${uid}:${key}`, title)) ctx.notify(message);
								}
					};
					// fresh：切回标签页、从后退缓存回来时立刻查（1 秒内不重复，标签页之间只让 2 秒）；后台每分钟的轮询照旧各标签页合用一次
					const run = async (fresh = false) => {
						if (pending || ctx.signal.aborted || Date.now() - lastAttempt < (fresh ? 1e3 : 5e3)) return;
						lastAttempt = Date.now();
						pending = true;
						try {
							const refresh = async () => {
								const result = await ctx.request("/api/notification/unread-count");
								if (!result.success || !result.unreadCount) throw new Error("Invalid response");
								update(result.unreadCount, true);
								failed = false;
							};
							// 别的页面一分钟内查过就用它存下的结果；它没等到回应就关掉了、什么都没存时自己查，不挂着 0 等下一分钟
							if (!await withTabLock(`unread:${uid}`, fresh ? 2e3 : 6e4, refresh) && !ctx.get(cacheKey)) await refresh();
							render(ctx.get(cacheKey));
						} catch {
							if (!ctx.signal.aborted && !failed) ctx.notify("未读消息检查失败，保留上次结果");
							failed = true;
						} finally {
							pending = false;
						}
					};
					// 页面自带的未读数（__config__.user.unViewedCount）每次打开都是新的，比各标签页合用的缓存准：有就先用它
					const seeded = user?.unViewedCount;
					let seededReady = false;
					try {
						if (seeded && ["reply", "atMe", "message"].every((key) => Number.isFinite(seeded[key]))) {
							update({
								reply: seeded.reply,
								atMe: seeded.atMe,
								message: seeded.message
							}, true);
							seededReady = true;
						}
					} catch {}
					if (!seededReady) {
						const cachedCounts = ctx.get(cacheKey);
						render(cachedCounts || {
							reply: 0,
							atMe: 0,
							message: 0
						});
					}
					// 各标签页同步未读数的频道：页面离开时关掉、回来时再开。开着的 BroadcastChannel 一收到消息，浏览器就把这页赶出
					// 往返缓存（bfcache），后退变成整页重新加载（2026-11-10 在用户 Chrome 里测到：个人主页后退 1.3 秒、先空一帧再淡入）
					let channel = null;
					const openChannel = () => {
						if (channel || typeof BroadcastChannel !== "function") return;
						channel = new BroadcastChannel(nsmaxUnreadChannel(uid));
						channel.addEventListener("message", (event) => {
							try {
								if (event.data?.counts) update(event.data.counts, false);
							} catch {}
						});
					};
					const closeChannel = () => {
						channel?.close();
						channel = null;
					};
					openChannel();
					window.addEventListener("pagehide", closeChannel, { signal: ctx.signal });
					const stopPlacement = ctx.watch(place);
					document.addEventListener("visibilitychange", () => {
						if (!document.hidden) run(true);
					}, { signal: ctx.signal });
					window.addEventListener("pageshow", (event) => {
						openChannel();
						if (event.persisted) run(true);
					}, { signal: ctx.signal });
					run();
					const timer = setInterval(() => {
						run();
					}, 6e4);
					return () => {
						clearInterval(timer);
						closeChannel();
						stopPlacement();
						rows.forEach((row) => row.remove());
						originals.forEach((hidden, el) => {
							el.hidden = hidden;
							el.classList.remove("nspp-original-notification");
							el.parentElement?.classList.remove("nspp-original-notification-wrap");
						});
					};
				};
				let cleanup, readyTimer, stop;
				const start = () => {
					if (cleanup || ctx.signal.aborted) return;
					cleanup = initialize();
					if (cleanup) {
						clearInterval(readyTimer);
						readyTimer = void 0;
						stop?.();
						stop = void 0;
					}
				};
				stop = ctx.watch(start);
				// 同签到：每秒再试只兜前 30 秒，后台时不试（页面一变 ctx.watch 照样会试）
				let tries = 0;
				if (!cleanup) readyTimer = setInterval(() => {
					if (document.hidden) return;
					if (++tries > 30) {
						clearInterval(readyTimer);
						readyTimer = void 0;
					} else start();
				}, 1e3);
				return () => {
					stop?.();
					clearInterval(readyTimer);
					cleanup?.();
				};
			}
		},
		{
			// 原 NodeSeek++「帖子悬停预加载」用脚本请求预取，浏览器跳转时用不上；这里改用浏览器原生的预取，预取到的网页点开时直接拿来用。
			// v1.8.0 起只预取网页本身，不再后台预渲染（prerender）：预渲染会在后台把整页连同站点脚本、本脚本一起跑一遍，
			// 鼠标扫过列表就同时跑好几页，页面发卡，还会替没点开的帖子加浏览量。换了 id（默认开启），原来存的「prefetch: 关」不会把它关掉。
			id: "instant-pages",
			title: "悬停预加载",
			description: "鼠标在站内帖子、列表、版块或页码链接上停一下（或按下）时提前下载那一页的网页，点开更快；只下载网页、不在后台运行页面，每页最多 40 个，节省流量模式下不运行。",
			group: "导航",
			defaults: { enabled: true },
			mount(ctx) {
				nsmaxRecordPrefetchUse();
				if (navigator.connection?.saveData || matchMedia("(hover: none) and (pointer: coarse)").matches) return;
				const seen = new Set();
				const nodes = [];
				const native = typeof HTMLScriptElement.supports === "function" && HTMLScriptElement.supports("speculationrules");
				const target = (anchor) => {
					if (!anchor || anchor.hasAttribute("download") || anchor.closest("[contenteditable=true], .md-editor")) return null;
					let url;
					try {
						url = new URL(anchor.href, location.href);
					} catch {
						return null;
					}
					if (url.origin !== location.origin || !/^\/(?:post-\d+(?:-\d+)?|page-\d+|award(?:\/page-\d+)?|categor(?:y|ies)\/[\w-]+(?:\/page-\d+)?|space\/\w+|t\/\d+|board|notifications?|credit|progress|fans|setting|new-discussion|lucky|ruling|search|providers|friends|member|stardust(?:\/list)?)?\/?$/.test(url.pathname)) return null;
					url.hash = "";
					return url.href === location.href.replace(/#.*$/, "") ? null : url.href;
				};
				// 用 Speculation Rules 预取（只取网页，不预渲染）。新标签页打开的链接（站点偏好「新标签页打开帖子」、中键点开）也一样（2026-10-20）：
				// Chrome 在新标签页里也用得上这份预取；以前给它们用 <link rel=prefetch>，可站点网页不带缓存头，进了 HTTP 缓存也用不上，
				// 点开时照样重新请求，每次悬停白取一遍。不支持 Speculation Rules 的浏览器才退回 <link rel=prefetch>
				const prefetch = (href) => {
					if (!href || seen.has(href) || seen.size >= 40) return;
					seen.add(href);
					let node;
					if (native) {
						node = document.createElement("script");
						node.type = "speculationrules";
						node.textContent = JSON.stringify({ prefetch: [{
							source: "list",
							urls: [href],
							eagerness: "immediate"
						}] });
					} else {
						node = document.createElement("link");
						node.rel = "prefetch";
						node.href = href;
					}
					(document.head || document.documentElement).append(node);
					nodes.push(node);
					// <link rel=prefetch> 进的是 HTTP 缓存，点开时不算「预取」（deliveryType 不一样），不记
					if (native) nsmaxRememberPrefetch(href);
				};
				let hovered = null;
				let timer;
				let pending = false;
				nsmaxHoverFromScroll();
				const chromeNav = "#nsk-head, body > header > ul.mobile-nav, #nsk-left-panel-container, .post-list-controler, .nsk-pager, .nsmax-account-menu, .nsmax-crumb, .fans-switcher, .nsmax-account-numbers";
				const over = (event) => {
					if (nsmaxBackgroundPaused()) return;
					const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
					if (anchor === hovered) return;
					hovered = anchor;
					clearTimeout(timer);
					// 卡片预览管的帖子标题只在按下时取（2026-11-09 真站：停一下就是预取一份、卡片再取一份，第二份还被回过 503）
					if (anchor?.hasAttribute("data-nsmax-preview")) return;
					const href = target(anchor);
					// 鼠标停稳了才取（见 nsmaxPointerRestWait）：一路划过列表时经过的作者、时间、版块链接不再一个个去取
					if (href && !seen.has(href)) {
						const delay = anchor.closest(chromeNav) ? 20 : 65;
						nsmaxPointerRestWait(0);
						const rest = () => { const wait = nsmaxPointerRestWait(delay); if (wait > 1) timer = setTimeout(rest, wait); else prefetch(href); };
						timer = setTimeout(rest, delay);
					}
				};
				// 页面滚动把链接带到鼠标下面的不预取（见 nsmaxHoverFromScroll）：滚过去的一路链接不再一个个去取，鼠标真的动了再算
				document.addEventListener("pointerover", (event) => {
					pending = nsmaxHoverFromScroll(event);
					if (pending) {
						hovered = null;
						clearTimeout(timer);
					} else over(event);
				}, {
					passive: true,
					signal: ctx.signal
				});
				document.addEventListener("pointermove", (event) => {
					if (!pending || !(event.movementX || event.movementY)) return;
					pending = false;
					over(event);
				}, {
					passive: true,
					signal: ctx.signal
				});
				// 按下（左键，或者中键在新标签页打开）到松开、跳转之间还有一百来毫秒，先开始取
				document.addEventListener("pointerdown", (event) => {
					const anchor = event.button <= 1 && event.target instanceof Element ? event.target.closest("a[href]") : null;
					if (anchor) prefetch(target(anchor));
				}, {
					passive: true,
					signal: ctx.signal
				});
				return () => {
					clearTimeout(timer);
					for (const node of nodes) node.remove();
				};
			}
		}
	];
