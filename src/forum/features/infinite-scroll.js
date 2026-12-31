	// 正在看的地方不动（2026-12-13）：接上来的楼层里有回复上面楼层的楼中楼，整理时会挪进视口上方的楼层，把正在看的内容往下顶。
	// iPhone Safari 没有滚动锚定，接一页跳 150–1058px（实测）；Chrome 自己会补，补过了这里量到的位移就是 0，不会补两次。
	// 先记下视口三成高处的那个元素，接完、整理完按它的位移滚回去；返回 undefined 表示没找到可以对齐的元素。
	// 只认列表里面或列表上面的元素：看着列表下面的「加载下一页」、页码、回复框时，接上来的楼层本来就该把它们往下推，
	// 跟着它们滚的话新楼层全到了视口上方，按钮还在原处，马上又接下一页，一路接到最后一页
	// writing：正在写回复、改自己写过的（自己点了「加载下一页」才会这时候接）。看的是列表下面的回复框，它留在原处
	function nsmaxReadingPoint(list, writing) {
		const main = document.querySelector("#nsk-body-left");
		if (!main || !list) return;
		const box = main.getBoundingClientRect(), editor = writing && main.querySelector(".md-editor"), rect = editor && !list.contains(editor) && editor.getBoundingClientRect();
		const el = rect && rect.bottom > 0 && rect.top < innerHeight ? editor : document.elementFromPoint(box.left + Math.min(box.width / 2, 300), innerHeight * 0.3);
		// 包着列表的外层（量到的是空白处）也不要：它的顶不会动，跟着它对齐等于没对齐
		if (!el || !main.contains(el) || el !== editor && !(list.contains(el) || el.compareDocumentPosition(list) === Node.DOCUMENT_POSITION_FOLLOWING)) return;
		const top = el.getBoundingClientRect().top;
		// 这里自己滚到的位置：之后 scrollY 对不上，就是人在滚（手指拖着、惯性还在滑）或浏览器自己补过了，马上撒手
		let expected = scrollY;
		const settle = () => {
			if (!el.isConnected) return false;
			const moved = el.getBoundingClientRect().top - top;
			if (Math.abs(moved) >= 1) window.scrollBy({ top: moved, behavior: "instant" });
			expected = scrollY;
			return true;
		};
		return () => {
			if (!settle()) return;
			// 接完以后还有晚一两轮的整理（楼中楼收起、页码收成一行，实测再缩 84–105px）：0.6 秒内人没再动就接着对齐；一滑、一点就撒手
			nsmaxReadingKeeper?.();
			const inputs = ["touchstart", "wheel", "pointerdown", "keydown"];
			const until = performance.now() + 600;
			let frame = 0;
			const stop = () => {
				cancelAnimationFrame(frame);
				for (const type of inputs) window.removeEventListener(type, stop, true);
				if (nsmaxReadingKeeper === stop) nsmaxReadingKeeper = null;
			};
			const tick = () => {
				if (performance.now() > until || Math.abs(scrollY - expected) >= 1 || !settle()) return stop();
				frame = requestAnimationFrame(tick);
			};
			for (const type of inputs) window.addEventListener(type, stop, { capture: true, passive: true });
			nsmaxReadingKeeper = stop;
			frame = requestAnimationFrame(tick);
		};
	}
	var nsmaxReadingKeeper = null;
	function infinite(ctx) {
		const comments = /^\/post-/.test(location.pathname);
		// 评论下面「加载下一页」那一行第一帧就由 nsmaxReserveMoreRow 放好了（data-nsmax-early）：这里接着用它；这次不用的话收掉
		const early = document.querySelector("button.nspp-action[data-nsmax-early]");
		if (!ctx.get(comments ? "comments" : "posts")) return early?.remove();
		const selector = comments ? "ul.comments" : "ul.post-list:not(.topic-carousel-panel)";
		const list = document.querySelector(selector);
		if (!list) return early?.remove();
		nsmaxTrackScrollTime();
		const visited = new Set([location.href.split("#")[0]]);
		// 只跟本站的下一页。锚点不改变服务器返回的页面，带不同楼号的同一页也只取一次。
		const nextPage = (href, base) => {
			if (!href?.trim()) return;
			try {
				const url = new URL(href, base);
				url.hash = "";
				if (url.origin === location.origin && !visited.has(url.href)) return url.href;
			} catch {}
		};
		let next = nextPage(document.querySelector(comments ? ".post-bottom-pager a.pager-next" : ".nsk-pager a.pager-next")?.getAttribute("href"), location.href);
		let busy = false, failed = false, paused = false;
		// 帖子列表一直自动接下一页的话，页脚和底部页码永远滚不到（首页有上百页）：自动接 3 页后改成点按钮继续。评论不限。
		const autoLimit = comments ? Infinity : 3;
		let autoLoads = 0;
		const replying = () => comments && (document.documentElement.hasAttribute("data-nsmax-hold-pages") || document.documentElement.hasAttribute("data-nsmax-composing"));
		let loading, byHand = false;
		// 预取（2026-10-19）：以前滚到最底下、按钮露出来才开始取下一页，整页下完、解析完才接上，每翻一页都要停下来等。
		// 现在当前页一接上就在后台把下一页取好（只取一页、不接到页面上），离底部还有一屏多（PREFETCH_MARGIN）时就接上
		const PREFETCH_MARGIN = 1200;
		let prefetch = null;
		const startPrefetch = () => {
			if (busy || failed || !next || prefetch?.href === next || paused || replying() || ctx.signal.aborted || document.hidden || autoLoads >= autoLimit) return;
			const href = next;
			const controller = new AbortController(), queue = {};
			const promise = ctx.request(href, { responseType: "text", signal: controller.signal, priority: "low", queue });
			const queued = prefetch = { href, promise, controller, queue };
			promise.catch(() => { if (prefetch === queued) prefetch = null; });
			// 取好以后，空下来时先解析好（一页列表 4 倍降速下约 30ms）：接的时候直接用，不和接第一批行挤在同一下里。
			// 评论：顺手把那一页楼层作者的资料也读好，接上来时作者栏就是完整的；列表：空的就是末页
			promise.then((html) => (typeof requestIdleCallback === "function" ? (fn) => requestIdleCallback(fn, { timeout: 1000 }) : setTimeout)(() => {
				if (prefetch !== queued || next !== href || ctx.signal.aborted || controller.signal.aborted) return;
				nsmaxTry("prefetch-parse", () => {
					queued.page = new DOMParser().parseFromString(html, "text/html");
					if (comments) return nsmaxTry("nsmaxWarmAuthors", () => nsmaxWarmAuthors(queued.page, 10));
					const source = queued.page.querySelector(selector);
					if (source && !source.children.length) finishList(href);
				});
			})).catch(() => {});
		};
		// 列表上每个标题链接是哪一篇：算过的记下来，接下一页时只算新的（以前每次把整个列表的地址重新解析一遍）
		const linkKeys = new WeakMap();
		const keyOf = (link) => {
			let key = linkKeys.get(link);
			if (key === undefined) linkKeys.set(link, key = postPath(link.href, location.href) || "");
			return key;
		};
		// 取来的页面不直接放进来：去掉行内事件、srcdoc 和不是网页 / 邮件 / 电话的地址，相对地址补全。
		// 一次只处理一行 / 一层，放到接它的那一帧里做（以前整页一口气处理完才开始接，正往下滚时就是一顿）
		const sanitize = (item, url) => {
			for (const el of [item, ...item.querySelectorAll("*")]) for (const attr of Array.from(el.attributes)) {
				if (/^on/i.test(attr.name) || attr.name === "srcdoc") el.removeAttribute(attr.name);
				else if (/^(href|src|action|formaction|xlink:href)$/i.test(attr.name)) try {
					const resolved = new URL(attr.value, url);
					if (!["http:", "https:", "mailto:", "tel:"].includes(resolved.protocol)) el.removeAttribute(attr.name);
					else if (!attr.value.startsWith("#")) el.setAttribute(attr.name, resolved.href);
				} catch {
					el.removeAttribute(attr.name);
				}
			}
			return item;
		};
		const attachActions = (item, data, url) => {
			// 有这一层的数据就照原站的菜单建一份（见 nsmaxPageFloorMenus）。2026-12-27：以前直接读元素上的 __vue__，油猴、Userscripts 里脚本在
			// 隔离世界，读到的一直是空的，每层都退回下面那排「打开该评论原页」的链接
			const record = data?.comments?.find(row => String(row.floorIndex) === item.id);
			if (record && nsmaxTry("comment-actions", () => nsmaxFloorMenus().mount(item, record))) return;
			const menu = item.querySelector(".comment-menu-mount,.comment-menu") || document.createElement("div");
			if (!menu.parentElement) item.append(menu);
			const counts = new Map(Array.from(menu.querySelectorAll(".menu-item"), action => [action.title, action.querySelector("span")?.textContent.trim()]).filter(([, count]) => /^[\d.,]+(?:[kKwW万千])?$/.test(count || "")));
			menu.className = "comment-menu";
			menu.replaceChildren();
			for (const [label, icon] of [["点赞","thumbup"],["加鸡腿","drumstick"],["反对","thumbdown"],["引用","quote"],["回复","reply"]]) {
				const link = document.createElement("a");
				link.className = "menu-item";
				link.href = url.pathname + "#" + item.id;
				link.title = label;
				link.setAttribute("aria-label", label + "（打开该评论原页）");
				link.append(toolIcon(icon));
				if (counts.has(label)) { const count = document.createElement("span"); count.textContent = counts.get(label); count.setAttribute("data-nsmax-action-count", ""); link.append(count); }
				menu.append(link);
			}
		};
		const button = early && early.previousElementSibling === list ? early : document.createElement("button");
		if (early && button !== early) early.remove();
		const wanted = button.hasAttribute("data-nsmax-wanted");
		for (const name of ["data-nsmax-early", "data-nsmax-wanted"]) button.removeAttribute(name);
		button.type = "button";
		button.className = "nspp-action";
		button.textContent = "加载下一页";
		if (button.previousElementSibling !== list) list.after(button);
		const pause = document.createElement("button");
		pause.type = "button";
		pause.className = "nspp-tool-icon";
		const renderPause = () => {
			pause.replaceChildren(toolIcon(paused ? "play" : "stop"));
			pause.title = paused ? "继续自动翻页" : "暂停自动翻页";
			pause.setAttribute("aria-label", pause.title);
			pause.setAttribute("aria-pressed", String(paused));
		};
		renderPause();
		if (next) {
			(document.querySelector("#nspp-tools") || document.body).append(pause);
			nsmaxSyncToolsVisible();
		}
		pause.addEventListener("click", () => {
			paused = !paused;
			renderPause();
			if (paused) {
				observer.disconnect();
				if (!byHand) loading?.abort();
				prefetch?.controller.abort();
				prefetch = null;
			} else if (next && !replying()) observer.observe(button);
			if (!busy && next && !failed) button.textContent = paused ? "已暂停，点击加载下一页" : "加载下一页";
		}, { signal: ctx.signal });
		// 原站会给出当前页后两页的占位链接；成功返回的空列表表示末页，网络错误仍走重试。
		const finishList = href => {
			const last = Math.max(1, nsmaxPageNumber(new URL(href, location.href)) - 1);
			next = undefined; failed = false; prefetch = null;
			visited.add(href);
			for (const pager of document.querySelectorAll("#nsk-body-left .nsk-pager")) pager.setAttribute("data-nsmax-last-page", String(last));
			nsmaxTidyPagers();
			button.textContent = "已加载全部内容"; button.disabled = true; button.hidden = true;
			button.setAttribute("data-nsmax-all-loaded", ""); pause.hidden = true;
			nsmaxSyncToolsVisible();
		};
		const load = async (manual = false) => {
			// 自己点的照样加载（2026-12-28）：点过「编辑」「举报」以后一直停着自动翻页，以前连点「加载下一页」都没反应
			if (busy || !next || visited.has(next) || ctx.signal.aborted || !manual && replying()) return;
			const url = new URL(next, location.href);
			if (url.origin !== location.origin) return;
			busy = true;
			byHand = manual;
			// 预取转为翻页后共用同一个请求和取消开关。手动点击才提升排队优先级，仍遵守全局并发、间隔和站点冷却。
			const queued = prefetch?.href === url.href ? prefetch : null;
			if (queued) prefetch = null;
			loading = queued?.controller || new AbortController();
			button.disabled = true;
			button.setAttribute("aria-busy", "true");
			button.textContent = "正在加载…";
			try {
				let html;
				// 预取过这一页就直接用（预取失败了再正常取一次）
				if (queued) {
					if (manual) queued.queue.promote?.();
					try { html = await queued.promise; } catch (error) {
						if (ctx.signal.aborted || loading.signal.aborted || error?.rateLimited || error?.status) throw error;
					}
				}
				if (html === undefined) html = await ctx.request(url.href, {
					responseType: "text",
					signal: loading.signal
				});
				if (ctx.signal.aborted || loading.signal.aborted || !manual && (replying() || paused)) return;
				const page = queued?.page || new DOMParser().parseFromString(html, "text/html");
				let data;
				try {
					const encoded = page.querySelector("#temp-script")?.textContent?.trim();
					if (encoded) data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded), char => char.charCodeAt(0))))?.postData;
				} catch {}
				const source = page.querySelector(selector);
				if (!comments && source && !source.children.length) { finishList(url.href); return; }
				if (!source || !source.children.length) throw new Error("页面内容不可用");
				source.querySelectorAll("script, iframe, object, embed, base, link, style").forEach((el) => el.remove());
				// 已经在列表上的帖子先记成一张表（以前每接一行都把整个列表的标题链接翻一遍）
				const listed = comments ? null : new Set(Array.from(list.querySelectorAll(".post-title a"), keyOf));
				const fresh = [];
				for (const child of Array.from(source.children)) {
					const id = child.id;
					if (id && document.getElementById(id)) continue;
					if (!comments) {
						const href = child.querySelector(".post-title a")?.getAttribute("href");
						if (href) {
							const key = postPath(href, url.href);
							if (key && listed.has(key)) continue;
							listed.add(key);
						}
					}
					fresh.push(child);
				}
				if (!list._nsmaxAppendEndBound) {
					list._nsmaxAppendEndBound = true;
					list.addEventListener("animationend", (event) => {
						if (event.target instanceof Element && event.target.hasAttribute("data-nsmax-append-in")) event.target.removeAttribute("data-nsmax-append-in");
					}, { passive: true, signal: ctx.signal });
				}
				const appendOne = (child, sliceNodes) => {
					const imported = document.importNode(sanitize(child, url), true);
					for (const image of imported.querySelectorAll("img")) { image.loading = "lazy"; image.decoding = "async"; }
					imported.setAttribute("data-nsmax-append-in", "");
					sliceNodes.push(imported);
					if (!comments) nsmaxAppendedNodes.add(imported);
					list.append(imported);
					if (comments) attachActions(imported, data, url);
				};
				// 接上来的楼层与列表行当场按主题整理完再绘制（过滤屏蔽词、别名、中文时间、等级、楼中楼 / 奖品 / 回帖足迹 / 悬停预览绑定）：
				// 否则会先露出未整理的生肉行，等 100ms 后的整页整理再跳变
				// 能按行整理的只看刚接上的这几行（2026-12-21）：以前每接一批就把整个列表重扫十来遍，一页分七八批接，列表越长越慢
				const tidy = (rows) => {
					const each = (name, step) => nsmaxTry(name, () => { for (const row of rows) step(row); });
					// 每一步单独兜着：一步出错（记进诊断信息）不连累后面几步
					nsmaxTry("nsmaxContentFilter", () => nsmaxContentFilter?.apply(rows));
					each("nsmaxApplySbSuiteAliases", comments ? nsmaxAliasFloor : nsmaxAliasListRow);
					// 站点写的英文时间（「3 hours ago」）换成中文：以前等下一轮整页整理才换，字变短、楼中楼每条矮 21px，正在看的内容跟着上移
					each("nsmaxApplyChineseTimes", (row) => nsmaxApplyChineseTimes(undefined, row));
					each("nsmaxMarkLevels", nsmaxMarkLevels);
					if (comments) {
						// 操作按钮换成主题图标：以前要等下一轮整页整理（约 100–170ms），这期间新楼层露着原站的图标，换完每条楼中楼矮 21px
						nsmaxTry("nsmaxMarkPostLayout", nsmaxMarkPostLayout);
						nsmaxTry("nsmaxCleanPostActions", nsmaxCleanPostActions);
						nsmaxTry("nsmaxGroupFloorActions", nsmaxGroupFloorActions);
						nsmaxTry("nsmaxGroupNestedReplies", nsmaxGroupNestedReplies);
						nsmaxTry("nsmaxDecorateFloorBoxes", nsmaxDecorateFloorBoxes);
						nsmaxTry("nsmaxMarkPinnedReplies", nsmaxMarkPinnedReplies);
						nsmaxTry("nsmaxBuildAuthorColumns", nsmaxBuildAuthorColumns);
						nsmaxTry("nsmaxClassifyPostImages", nsmaxClassifyPostImages);
						nsmaxTry("nsmaxWrapCodeBlocks", nsmaxWrapCodeBlocks);
						nsmaxTry("nsmaxDecorateQuotes", nsmaxDecorateQuotes);
					} else {
						nsmaxTry("nsmaxProcessPostListRows", () => nsmaxProcessPostListRows(rows));
						each("nsmaxTagTitleMark", (row) => row.querySelectorAll(".post-title > span").forEach(nsmaxTagTitleMark));
						each("nsmaxPrizeBadges", (row) => row.querySelectorAll(".post-title").forEach(nsmaxPrizeBadgeTitle));
						nsmaxTry("nsmaxApplyCachedMyReplies", () => nsmaxApplyCachedMyReplies(rows));
						nsmaxTry("nsmaxOnListAppended", nsmaxOnListAppended);
						each("nsmaxBindPreviewScope", (row) => nsmaxBindPreviewScope?.(row));
						if (location.pathname === "/search") nsmaxTry("nsmaxPrepareSearch", nsmaxPrepareSearch);
					}
				};
				// 分几帧接：帖子页每帧预算 8ms；列表页每帧最多 15 行且不超过 6ms，且列表只在视口下方追加不需要强制量 nsmaxReadingPoint
				for (let index = 0; index < fresh.length;) {
					await nsmaxNextPaint();
					if (ctx.signal.aborted) return;
					const started = performance.now();
					const keep = comments ? nsmaxReadingPoint(list, replying()) : null;
					const sliceNodes = [];
					const maxRows = comments ? Infinity : 15;
					const budget = comments ? 8 : 6;
					do appendOne(fresh[index++], sliceNodes);
					while (index < fresh.length && sliceNodes.length < maxRows && performance.now() - started < budget);
					tidy(sliceNodes);
					keep?.();
					setTimeout(() => {
						for (const node of sliceNodes) node.removeAttribute("data-nsmax-append-in");
					}, 280);
				}
				visited.add(url.href);
				if (!manual) autoLoads++;
				failed = false;
				const pager = page.querySelector(comments ? ".post-bottom-pager" : ".pager-bottom");
				const targetPager = document.querySelector(comments ? ".post-bottom-pager" : ".pager-bottom");
				if (pager && targetPager) {
					if (!comments) nsmaxAppendedNodes.add(targetPager);
					const keep = comments ? nsmaxReadingPoint(list, replying()) : null;
					targetPager.replaceChildren(...Array.from(pager.childNodes, child => document.importNode(child, true)));
					for (const link of targetPager.querySelectorAll("a[href]")) {
						try {
							const address = new URL(link.getAttribute("href"), url);
							if (address.origin === location.origin) link.href = address.href;
							else link.removeAttribute("href");
						} catch { link.removeAttribute("href"); }
					}
					// 换上来的页码当场收成「1 … 4 5 6 … 20」：以前等下一轮整页整理，手机上页码先折成几行再缩回一行，下面的内容跟着跳（实测 84–105px）
					nsmaxTry("nsmaxTidyPagers", () => nsmaxTidyPagers(targetPager.parentElement || document));
					keep?.();
				}
				const href = (pager || page).querySelector("a.pager-next")?.getAttribute("href");
				next = nextPage(href, url);
				button.textContent = next ? autoLoads >= autoLimit ? "继续加载下一页" : "加载下一页" : "已加载全部内容";
				pause.hidden = !next || autoLoads >= autoLimit;
			} catch {
				if (ctx.signal.aborted || loading.signal.aborted) return;
				failed = true;
				button.textContent = "加载失败，点击重试";
			} finally {
				busy = false;
				button.disabled = !next;
				button.hidden = !next;
				if (!next) button.setAttribute("data-nsmax-all-loaded", "");
				else button.removeAttribute("data-nsmax-all-loaded");
				button.removeAttribute("aria-busy");
				const cancelled = loading.signal.aborted;
				loading = null;
				byHand = false;
				if (!failed && next && (paused || cancelled)) button.textContent = paused ? "已暂停，点击加载下一页" : "加载下一页";
				if (cancelled && !ctx.signal.aborted && !paused && !replying() && next) {
					observer.unobserve(button);
					observer.observe(button);
				}
				if (!cancelled) startPrefetch();
			}
		};
		button.addEventListener("click", () => {
			load(true);
		}, { signal: ctx.signal });
		let engaged = false;
		const initScrollFrame = requestAnimationFrame(() => {
			if (!ctx.signal.aborted && !engaged && window.scrollY > 48) {
				engaged = true;
				startPrefetch();
				nearBottom();
			}
		});
		ctx.signal.addEventListener("abort", () => cancelAnimationFrame(initScrollFrame), { once: true });
		// 按钮离底部够不够近，直接用下面这个观察器记下的状态（2026-11-26）：以前滚动时每帧量一次按钮位置，
		// 刚接上楼层、样式还没算完的那一帧要当场把整页排一遍（真站约 10ms，测试页 4 倍降速 13ms）
		let inRange = false;
		const nearBottom = () => {
			if (!engaged || !inRange || busy || failed || paused || replying() || document.hidden || autoLoads >= autoLimit) return;
			void load();
		};
		const observer = new IntersectionObserver(entries => {
			inRange = entries[entries.length - 1].isIntersecting;
			if (inRange) nearBottom();
		}, { rootMargin: `0px 0px ${PREFETCH_MARGIN}px 0px` });
		let scrollFrame;
		// 滚动事件里不读 scrollY（2026-11-10）：Chrome 读滚动位置前要先把样式和排版算完，滚动时鼠标下面的行刚换了悬停样式，
		// 每滚一下都在这里当场重算一遍（帖子页 4 倍降速下滚 30 下约 150–200ms）。放到下一帧开头读，和这一帧本来就要做的排版合在一起
		window.addEventListener("scroll", () => {
			if (scrollFrame) return;
			scrollFrame = requestAnimationFrame(() => {
				scrollFrame = 0;
				if (!engaged && window.scrollY > 48) {
					// 开始往下看了：先把下一页取好
					engaged = true;
					startPrefetch();
				}
				nearBottom();
			});
		}, { passive: true, signal: ctx.signal });
		document.addEventListener("nspp:reply-state", () => {
			if (replying()) {
				observer.disconnect();
				// 自己点的「加载下一页」接着加载（2026-12-29）：以前一起停掉，按钮变回「加载下一页」，要再点一次
				if (!byHand) loading?.abort();
			} else if (next && !paused) observer.observe(button);
		}, { signal: ctx.signal });
		if (!comments && document.readyState !== "loading" && !list.children.length) finishList(location.href);
		if (next) {
			observer.observe(button);
			if (wanted) void load(true);
		} else {
			button.hidden = true;
			button.setAttribute("data-nsmax-all-loaded", "");
		}
		// 页面停一会儿、主线程空下来以后也先取好下一页（不用等开始滚动）。不等 load（2026-10-20）：load 要等页面上所有图片下完，
		// 图床慢的帖子（测评截图）要多等好几秒；这次请求是低优先级，不和图片抢
		let idleHandle = 0;
		let idleReady = false;
		const idlePrefetch = setTimeout(() => {
			idleReady = true;
			idleHandle = typeof requestIdleCallback === "function" ? requestIdleCallback(startPrefetch, { timeout: 1500 }) : setTimeout(startPrefetch, 0);
		}, 1200);
		// 在后台打开的标签页（中键一次开好几篇）错过了上面那次（页面不可见时不取）：切到这个标签页时就取，不用等开始滚动
		document.addEventListener("visibilitychange", () => {
			if (!document.hidden && idleReady) startPrefetch();
		}, { signal: ctx.signal });
		return () => {
			observer.disconnect();
			loading?.abort();
			prefetch?.controller.abort();
			clearTimeout(idlePrefetch);
			if (idleHandle) (typeof cancelIdleCallback === "function" ? cancelIdleCallback : clearTimeout)(idleHandle);
			cancelAnimationFrame(scrollFrame);
			button.remove();
			pause.remove();
		};
	}
