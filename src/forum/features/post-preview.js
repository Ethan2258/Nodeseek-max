	// 帖子悬停预览（2026-11-01 改版）：
	// - 卡片一打开，标题下面就是作者头像、名字、分类，底部是浏览 / 回复数——都从列表这一行里直接读，不等网络；
	//   热榜、侧栏这类没有列表行的链接，等帖子网页到了再从主帖补上（发帖时间也从主帖读）。
	// - 正文没到时只摆骨架（不再上面一行转圈、下面又一片骨架）；1.2 秒还没到才补一句「网络有点慢」；
	//   读不到时给一个「重试」按钮。正文到了淡入，正文比卡片长时底部渐隐，提示还能往下滚。
	// - 读过的预览按会话记 10 分钟（sessionStorage，最多 30 篇）：点进帖子再返回、刷新列表，同一篇悬停时直接出来。
	var NSMAX_PREVIEW_STORE = "nsmax:post-previews";
	var NSMAX_PREVIEW_TTL = 10 * 60e3;
	function nsmaxPreviewStore() {
		try {
			const data = JSON.parse(sessionStorage.getItem(NSMAX_PREVIEW_STORE) || "{}");
			return data && typeof data === "object" && !Array.isArray(data) ? data : {};
		} catch {
			return {};
		}
	}
	function nsmaxPreviewRead(key) {
		const hit = nsmaxPreviewStore()[key];
		return hit && typeof hit.html === "string" && Date.now() - hit.at < NSMAX_PREVIEW_TTL ? hit : null;
	}
	var nsmaxPreviewSaving = null;
	function nsmaxPreviewSave(key, value) {
		// 太长的正文不记（按会话存，留给站点自己用的空间不能挤掉）
		if (value.html.length > 24e3) return;
		nsmaxPreviewSaving ||= new Map();
		nsmaxPreviewSaving.set(key, value);
		if (nsmaxPreviewSaving.size > 1) return;
		const flush = () => {
			const pending = nsmaxPreviewSaving;
			nsmaxPreviewSaving = null;
			if (!pending) return;
			try {
				const data = nsmaxPreviewStore();
				const now = Date.now();
				for (const [id, entry] of Object.entries(data)) if (!entry || now - entry.at >= NSMAX_PREVIEW_TTL) delete data[id];
				for (const [id, entry] of pending) {
					delete data[id];
					data[id] = { ...entry, at: now };
				}
				const keys = Object.keys(data);
				for (const id of keys.slice(0, Math.max(0, keys.length - 30))) delete data[id];
				sessionStorage.setItem(NSMAX_PREVIEW_STORE, JSON.stringify(data));
			} catch {}
		};
		if (typeof requestIdleCallback === "function") requestIdleCallback(flush, { timeout: 2e3 });
		else setTimeout(flush, 200);
	}
	// 列表这一行里现成的作者、头像、分类、浏览 / 回复数
	function nsmaxPreviewRowMeta(link) {
		const row = link.closest?.(".post-list-item");
		if (!row) return null;
		const author = row.querySelector(".info-author a[href*='/space/']");
		const number = (selector) => {
			const text = row.querySelector(selector)?.textContent?.trim() || "";
			return /^\d[\d,.]*\s*[kKwW万]?$/.test(text) ? text : "";
		};
		return {
			author: author?.textContent?.trim() || "",
			uid: author?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1] || "",
			avatar: row.querySelector("img.avatar-normal, .post-list-item-avatar img, a[href*='/space/'] > img")?.getAttribute("src") || "",
			category: row.querySelector(".post-category")?.textContent?.trim() || "",
			views: number(".info-views > span"),
			comments: number(".info-comments-count > span")
		};
	}
	// 帖子网页里主帖的作者、头像、分类、发帖时间
	function nsmaxPreviewDocMeta(doc) {
		const head = doc.querySelector(".nsk-post .content-item > .nsk-content-meta-info, .nsk-post .nsk-content-meta-info");
		if (!head) return {};
		const author = head.querySelector(".author-info > a[href*='/space/']");
		const time = head.querySelector(".date-created time, time");
		return {
			author: author?.textContent?.trim() || "",
			uid: author?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1] || "",
			avatar: head.querySelector(".avatar-wrapper img")?.getAttribute("src") || "",
			category: head.querySelector(".content-category a")?.textContent?.trim() || "",
			time: time?.getAttribute("datetime") || time?.getAttribute("title") || ""
		};
	}
	function createPostPreview(ctx) {
		const view = document.createElement("dialog");
		view.className = "nspp-post-preview";
		view.hidden = true;
		view.setAttribute("role", "dialog");
		view.setAttribute("aria-label", "帖子预览");
		const header = document.createElement("header");
		const title = document.createElement("a");
		title.target = "_blank";
		title.rel = "noopener noreferrer";
		const byline = document.createElement("div");
		byline.className = "nspp-preview-byline";
		const status = document.createElement("p");
		status.setAttribute("role", "status");
		// 只在慢、出错时出现：「小转圈 + 弱化文字」（.nsmax-loading / .nsmax-spinner，见 design.css 第 64 节）
		const setStatus = (text, { busy = false, retry } = {}) => {
			status.replaceChildren();
			status.classList.toggle("nsmax-loading", busy);
			if (busy) {
				const spinner = document.createElement("span");
				spinner.className = "nsmax-spinner";
				spinner.setAttribute("aria-hidden", "true");
				status.append(spinner);
			}
			if (text) status.append(document.createTextNode(text));
			if (retry) {
				const button = document.createElement("button");
				button.type = "button";
				button.className = "nspp-preview-retry";
				button.textContent = "重试";
				button.addEventListener("click", retry, { once: true });
				status.append(button);
			}
			if (busy) status.setAttribute("aria-busy", "true");
			else status.removeAttribute("aria-busy");
		};
		const content = document.createElement("div");
		content.className = "nspp-preview-content";
		const footer = document.createElement("footer");
		const stats = document.createElement("span");
		stats.className = "nspp-preview-stats";
		const openLink = document.createElement("a");
		openLink.className = "nspp-preview-open";
		openLink.target = "_blank";
		openLink.rel = "noopener noreferrer";
		openLink.textContent = "打开原帖";
		footer.append(stats, openLink);
		// 正文还没到时先放骨架（正文的宽度节奏：100% / 92% / 76% / 48%），高度和一小段正文差不多，正文到了卡片不跳
		const skeleton = () => {
			const box = document.createElement("div");
			box.className = "nspp-preview-skeleton";
			for (const width of ["100%", "92%", "76%", "48%"]) {
				const line = document.createElement("span");
				line.className = "nsmax-skeleton-line";
				line.setAttribute("aria-hidden", "true");
				line.style.width = width;
				box.append(line);
			}
			return box;
		};
		header.append(title, byline);
		view.append(header, status, content, footer);
		document.body.append(view);
		let source;
		let current = "";
		let request;
		let slowTimer;
		// 解析好的正文（article）和主帖信息，按地址记：同一页里再停上去直接用
		const postPreviewCache = new Map();
		const docMeta = new Map();
		const mobileMedia = matchMedia("(max-width: 600px), (hover: none)");
		const mobile = () => mobileMedia.matches;
		let closeTimer;
		let closeImage;
		let rowMeta = null;
		const keepOpen = () => clearTimeout(closeTimer);
		const hide = () => {
			closeImage?.();
			request?.abort();
			clearTimeout(slowTimer);
			keepOpen();
			// 手机上是弹出层，close() 自己带退场；电脑上是悬停卡片，在这里淡出
			if (view.open && !view.matches(":popover-open")) nsmaxLeave(view, () => view.close());
			else view.close();
			view.hidden = true;
		};
		document.addEventListener("keydown", event => {
			if (event.key === "Escape" && !event.isComposing && event.keyCode !== 229 && !view.hidden && !closeImage) { event.preventDefault(); hide(); }
		}, { signal:ctx.signal });
		const scheduleClose = () => {
			if (mobile() || closeImage) return;
			keepOpen();
			closeTimer = setTimeout(hide, 220);
		};
		view.addEventListener("mouseenter", keepOpen, { signal: ctx.signal });
		view.addEventListener("mouseleave", scheduleClose, { signal: ctx.signal });
		// 电脑上离页时收起卡片（和资料卡一样）：从往返缓存回来时鼠标早不在那个标题上了，不留一张卡片挂在那里
		window.addEventListener("pagehide", () => { if (!view.hidden && !mobile()) hide(); }, { signal: ctx.signal });
		window.addEventListener("click", (event) => {
			if (!(event.target instanceof HTMLImageElement) || !content.contains(event.target) || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if (closeImage) return;
			// 预览卡片的样式在按需注入的 overlay 段里：显示之前先确保注入
			nsmaxTry("nsmaxEnsureOverlayCss", nsmaxEnsureOverlayCss);
			keepOpen();
			closeImage = openImagePreview(content, event.target, () => {
				closeImage = void 0;
			});
		}, {
			capture: true,
			signal: ctx.signal
		});
		content.addEventListener("keydown", (event) => {
			if (!(event.target instanceof HTMLImageElement) || !["Enter", " "].includes(event.key)) return;
			event.preventDefault();
			event.stopPropagation();
			event.target.click();
		}, {
			capture: true,
			signal: ctx.signal
		});
		// 正文比卡片长：底部渐隐，提示还能往下滚；滚到底就不渐隐
		const hasMoreContent = () => content.scrollHeight - content.clientHeight - content.scrollTop > 4;
		const applyMore = (more) => {
			if (content.hasAttribute("data-more") !== more) content.toggleAttribute("data-more", more);
		};
		const updateMore = () => applyMore(hasMoreContent());
		let contentScrolled = false;
		content.addEventListener("scroll", () => {
			contentScrolled = content.scrollTop > 0;
			updateMore();
		}, { passive: true, signal: ctx.signal });
		let positionFrame = 0;
		const position = () => {
			if (view.hidden || !source) return;
			// 先统一读完几何尺寸与滚动高度，再统一写属性和坐标，避免读写交错触发强制同步回流
			const more = hasMoreContent();
			const isMobile = mobile();
			let anchor, viewRect;
			if (!isMobile) {
				anchor = source.getBoundingClientRect();
				viewRect = view.getBoundingClientRect();
			}
			applyMore(more);
			if (isMobile) {
				view.style.removeProperty("left");
				view.style.removeProperty("top");
				return;
			}
			const margin = 12, gap = 8;
			const width = viewRect.width;
			const height = viewRect.height;
			let left, top;
			if (anchor.left > width + gap + margin && anchor.left > innerWidth * 0.5) {
				left = anchor.left - width - gap;
				top = Math.max(margin, Math.min(anchor.top, innerHeight - height - margin));
			} else {
				const below = innerHeight - anchor.bottom - gap - margin;
				const above = anchor.top - gap - margin;
				top = below >= height || below >= above ? anchor.bottom + gap : anchor.top - height - gap;
				left = Math.max(margin, Math.min(anchor.left, innerWidth - width - margin));
				top = Math.max(margin, Math.min(top, innerHeight - height - margin));
			}
			view.style.left = `${left}px`;
			view.style.top = `${top}px`;
		};
		const schedulePosition = () => {
			if (view.hidden || !source || positionFrame) return;
			positionFrame = requestAnimationFrame(() => {
				positionFrame = 0;
				position();
			});
		};
		view.addEventListener("cancel", (event) => {
			event.preventDefault();
			hide();
		}, { signal: ctx.signal });
		view.addEventListener("click", (event) => {
			if (!mobile() || event.target !== view) return;
			const box = view.getBoundingClientRect();
			if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) hide();
		}, { signal: ctx.signal });
		window.addEventListener("resize", schedulePosition, { passive: true, signal: ctx.signal });
		window.addEventListener("scroll", (event) => {
			if (event.target === content) return;
			schedulePosition();
		}, {
			capture: true,
			passive: true,
			signal: ctx.signal
		});
		ctx.signal.addEventListener("abort", () => cancelAnimationFrame(positionFrame), { once: true });
		const resize = typeof ResizeObserver === "function" ? new ResizeObserver(position) : void 0;
		resize?.observe(view);
		// 作者行和底部数字：列表行里有的先用，主帖里读到的补上（作者、头像、分类以列表为准，发帖时间只有主帖有）
		const renderMeta = () => {
			const doc = docMeta.get(current) || {};
			const row = rowMeta || {};
			const author = row.author || doc.author || "";
			const uid = row.uid || doc.uid || "";
			const avatarSrc = row.avatar || doc.avatar || (uid ? `/avatar/${uid}.png` : "");
			const parts = [];
			if (author) {
				const who = document.createElement("span");
				who.className = "nspp-preview-author";
				if (avatarSrc) {
					const avatar = document.createElement("img");
					avatar.className = "nspp-preview-avatar";
					avatar.alt = "";
					avatar.decoding = "async";
					try { avatar.src = new URL(avatarSrc, location.origin).href; } catch {}
					who.append(avatar);
				}
				who.append(document.createTextNode(author));
				parts.push(who);
			}
			const category = row.category || doc.category;
			if (category) {
				const tag = document.createElement("span");
				tag.className = "nspp-preview-category";
				tag.textContent = category;
				parts.push(tag);
			}
			const when = doc.time ? forumTime(doc.time) : null;
			if (when) {
				const time = document.createElement("time");
				time.dateTime = doc.time;
				time.title = when.full;
				time.textContent = when.text;
				parts.push(time);
			}
			byline.replaceChildren(...parts);
			const numbers = [];
			if (row.views) numbers.push(`${row.views} 浏览`);
			if (row.comments) numbers.push(`${row.comments} 回复`);
			stats.textContent = numbers.join(" · ");
		};
		// 取帖子网页：只读到主帖的 </article> 就停（站点把整页回复也塞在同一份 HTML 里，预览只要主帖），
		// 卡片打开时和「点开之前先备好」共用这一份（nsmaxPostHtml 按 URL 缓存）。
		// 卡片要显示，用普通优先级；「点开之前先备好」的预热也直接用这份解析好的 doc，不再解析第二遍
		const parsedArticles = new Map();
		const parsedDocs = new Map();
		const storedArticles = new Set();
		const finish = (key, article, meta) => {
			nsmaxTagImageLinks(article);
			postPreviewCache.set(key, article);
			docMeta.set(key, meta);
			return article;
		};
		const articleFor = (url) => {
			let promise = parsedArticles.get(url.href);
			if (promise) return promise;
			// 这个会话里读过（10 分钟内）：直接从记下的那份出来，不发请求。记下的也再过一遍白名单
			const stored = nsmaxPreviewRead(url.href);
			if (stored) {
				const template = document.createElement("template");
				template.innerHTML = stored.html;
				const article = document.createElement("article");
				article.append(readingContent(template.content, url.href, { eagerImages: 3 }));
				storedArticles.add(url.href);
				promise = Promise.resolve(finish(url.href, article, stored.meta || {}));
				parsedArticles.set(url.href, promise);
				return promise;
			}
			promise = nsmaxPostHtml(ctx.request, url.href, "auto", { until: "</article>", scope: "op" }).then((html) => {
				const doc = new DOMParser().parseFromString(html, "text/html");
				parsedDocs.set(url.href, doc);
				nsmaxLearnSpecialFromPreview(url.href, doc);
				const body = doc.querySelector(".nsk-post .post-content, .nsk-post .nsk-content, .post-content, .nsk-post .markdown-body, .nsk-content");
				if (!body) throw new Error("未找到正文");
				const article = document.createElement("article");
				// 前 3 张图不等可见判定、直接高优先级开取（以前一律 loading=lazy，卡片弹出后还要等一帧可见判定才发请求）
				article.append(readingContent(body, url.href, { eagerImages: 3 }));
				const meta = nsmaxPreviewDocMeta(doc);
				nsmaxPreviewSave(url.href, { html: article.innerHTML, meta });
				return finish(url.href, article, meta);
			});
			parsedArticles.set(url.href, promise);
			promise.catch(() => parsedArticles.delete(url.href));
			return promise;
		};
		const show = (article) => {
			clearTimeout(slowTimer);
			setStatus("");
			content.removeAttribute("aria-busy");
			const copy = article.cloneNode(true);
			if (!copy.textContent.trim() && !copy.querySelector("img")) {
				const empty = document.createElement("p");
				empty.className = "nspp-preview-empty";
				empty.textContent = "主帖没有文字内容，打开原帖查看。";
				copy.append(empty);
			}
			// 回到顶部只在真滚过时写，而且写在换内容之前：换完内容再写 scrollTop，浏览器得先把新正文当场排一遍版（4 倍降速约 30ms），
			// 紧接着 position() 量卡片位置又要排一遍
			if (contentScrolled) {
				contentScrolled = false;
				content.scrollTop = 0;
			}
			content.replaceChildren(copy);
			renderMeta();
		};
		async function load(url) {
			request?.abort();
			clearTimeout(slowTimer);
			const cached = postPreviewCache.get(url.href);
			if (cached) {
				show(cached);
				position();
				return;
			}
			const controller = new AbortController();
			request = controller;
			setStatus("");
			content.setAttribute("aria-busy", "true");
			content.replaceChildren(skeleton());
			// 1.2 秒还没到：说一声，不让人以为卡住了。写在骨架最后一行右边的空处（那行只有 48% 宽），卡片不因为多一行字长高 30px；
			// 站点刚限流过、请求还在等冷却（这时其实还没发出去）就照实说要等几秒（2026-11-01 真站：以前一律写「网络有点慢」）
			slowTimer = setTimeout(() => {
				if (controller.signal.aborted) return;
				const box = content.querySelector(".nspp-preview-skeleton");
				if (!box) return;
				const wait = Math.ceil((nsmaxLocalGet(COOLDOWN_KEY(), 0) - Date.now()) / 1e3);
				let note = box.querySelector(".nspp-preview-slow");
				if (!note) {
					note = document.createElement("span");
					note.className = "nspp-preview-slow";
					note.setAttribute("role", "status");
					box.append(note);
				}
				const spinner = document.createElement("span");
				spinner.className = "nsmax-spinner";
				spinner.setAttribute("aria-hidden", "true");
				note.replaceChildren(spinner, wait > 0 ? `站点限流中，约 ${wait} 秒后读取…` : "网络有点慢，还在读取…");
			}, 1200);
			try {
				const article = await articleFor(url);
				if (controller.signal.aborted || ctx.signal.aborted) return;
				// 刚刚取到的才淡入；本来就有的（缓存）直接换上
				content.setAttribute("data-fresh", "");
				show(article);
				setTimeout(() => content.removeAttribute("data-fresh"), 240);
			} catch (error) {
				if (controller.signal.aborted || ctx.signal.aborted) return;
				clearTimeout(slowTimer);
				current = "";
				content.removeAttribute("aria-busy");
				content.replaceChildren();
				// 照实说为什么没读到（2026-11-27：站点限流时以前也写「可能要登录或完成站点验证」，让人以为掉登录了）
				const why = String(error?.message || "");
				setStatus(/站点验证/.test(why) ? "暂时读不到正文：要先完成站点验证，刷新页面通过后再试。" : error?.rateLimited || /限流/.test(why) ? "站点限流中，暂时读不到正文，过一会儿再点重试。" : "暂时读不到正文：可能要登录或完成站点验证。", { retry: () => {
					current = url.href;
					load(url);
				} });
			} finally {
				if (!controller.signal.aborted) position();
			}
		}
		const postUrl = (link) => {
			const url = new URL(link.href, location.origin);
			return url.origin === location.origin && /^\/post-\d+(?:-\d+)?(?:\.html)?\/?$/.test(url.pathname) ? url : null;
		};
		return {
			open(link, action) {
				const url = postUrl(link);
				if (!url) return;
				if (action !== "preview") {
					window.open(url.href, "_blank", "noopener,noreferrer");
					return;
				}
				if (closeImage) return;
				keepOpen();
				if (!view.hidden && source === link) return;
				nsmaxLeaveNow(view);
				source = link;
				// 今日热门那一行的链接里除了标题还有名次和浏览数，只取标题（以前卡片标题成了「3日榜热帖……960」）
				title.textContent = (link.querySelector(":scope > .nsmax-hot-text") || link).textContent?.trim() || "打开原帖";
				// 卡片标题最多两行（design.css 第 68 节），长标题的全文放 title 属性里
				title.title = title.textContent;
				title.href = url.href;
				openLink.href = url.href;
				rowMeta = nsmaxPreviewRowMeta(link);
				view.hidden = false;
				if (!view.open) {
					if (mobile()) nsmaxShowDialog(view);
					// 电脑上悬停弹出的卡片不抢焦点：show() 会把焦点挪进卡片，为了判断里面哪个能聚焦，浏览器要当场把卡片排一遍版
					// （4 倍降速约 20–30ms，就在弹出的那一帧），焦点离开标题也不对。直接打上 open，close() 照常能关
					else view.setAttribute("open", "");
				}
				if (current !== url.href) {
					current = url.href;
					renderMeta();
					load(url);
				} else renderMeta();
				position();
			},
			// 鼠标在标题上停了一小会儿（卡片还没弹出来）就先开始取，卡片弹出时正文往往已经到了
			prefetch(link) {
				const url = postUrl(link);
				if (url && !postPreviewCache.has(url.href)) articleFor(url).catch(() => {});
			},
			// 点开之前先备好这篇帖子的前几张图、作者头像和资料（nsmaxWarmPost）。
			// 卡片已经解析过这份网页就复用那份 doc，不再把同一份 HTML 用 DOMParser 解析第二遍
			warm(link) {
				const url = postUrl(link);
				if (!url) return;
				const doc = parsedDocs.get(url.href);
				if (doc) { nsmaxWarmPost(url.href, doc, "high"); return; }
				// 这个会话里读过、从记下的那份出来的：卡片里前几张图已经开取，不为预热再把整页取一遍（2026-11-01 真站：刷新后停上去仍发整页请求）
				if (storedArticles.has(url.href)) return;
				nsmaxPostHtml(ctx.request, url.href).then((html) => nsmaxWarmPost(url.href, new DOMParser().parseFromString(html, "text/html"))).catch(() => {});
			},
			keepOpen,
			scheduleClose,
			destroy() {
				closeImage?.();
				keepOpen();
				clearTimeout(slowTimer);
				view.close();
				resize?.disconnect();
				request?.abort();
				view.remove();
			}
		};
	}
	var nsmaxBindPreviewScope = null;
	var postPreview = {
		id: "post-preview",
		title: "帖子卡片预览",
		group: "阅读",
		description: "桌面悬停打开卡片，移动端点击标题直接进入详情；点击图片放大，支持缩放和切换，可从卡片进入原帖。",
		defaults: { enabled: true },
		mount(ctx) {
			const preview = createPostPreview(ctx);
			const bound = new Map();
			let timer;
			let fetchTimer;
			let warmTimer;
			nsmaxHoverFromScroll();
			const hoverMedia = matchMedia("(hover: hover)");
			const previewSelector = ".post-list-item .post-title > a, .nsmax-hot-list a, .nsmax-hot-panel a, .nsmax-recent-panel a, #nsk-right-panel-container a[href*='/post-']";
			const bindLink = (link) => {
				if (link.origin !== location.origin || !/^\/post-\d+(?:-\d+)?(?:\.html)?\/?$/.test(link.pathname)) return;
				bound.set(link, link.getAttribute("title"));
				link.removeAttribute("title");
				// 「悬停预加载」见到这个标记就只在按下时取（卡片自己会取正文，两边都在悬停时取就是同一篇请求两次）
				link.setAttribute("data-nsmax-preview", "");
				const enter = () => {
					preview.keepOpen();
					clearTimeout(timer);
					clearTimeout(fetchTimer);
					// 2026-11-09：停 0.5 秒才弹卡片（以前 0.08 秒，鼠标划过去点标题的路上也会弹出来）。
					// 0.3 秒起先取正文，卡片弹出时内容多半已经到了；只是路过、马上点开的，不另外再下一份
					// （点开要用的那份由「悬停预加载」在按下时取）。open/load 与预热共用同一份请求。
					fetchTimer = setTimeout(() => preview.prefetch(link), 300);
					timer = setTimeout(() => preview.open(link, "preview"), 500);
					// 卡片弹出来（真的在看这一篇）才准备图片、头像和作者资料
					clearTimeout(warmTimer);
					warmTimer = setTimeout(() => preview.warm(link), 500);
				};
				// 页面滚动把标题带到鼠标下面的不算（见 nsmaxHoverFromScroll）：鼠标在标题上真的动一下再打开
				let pending = false;
				link.addEventListener("mouseenter", (event) => {
					if (!hoverMedia.matches) return;
					pending = nsmaxHoverFromScroll(event);
					if (!pending) enter();
				}, { signal: ctx.signal });
				link.addEventListener("pointermove", (event) => {
					if (!pending || !(event.movementX || event.movementY)) return;
					pending = false;
					enter();
				}, { passive: true, signal: ctx.signal });
				link.addEventListener("mouseleave", () => {
					pending = false;
					clearTimeout(timer);
					clearTimeout(fetchTimer);
					clearTimeout(warmTimer);
					preview.scheduleClose();
				}, { signal: ctx.signal });
				// 按下去就是要点开了（2026-11-20）：还没弹的卡片、还没开始的取正文都不要了。以前停 0.3 秒内就点，
				// 新页面回来之前（真站常要 0.3–0.8 秒）卡片照样取一份正文、0.5 秒时弹出来——跟点开的那一页抢网速，
				// 弹卡片的那一下排版还落在换页前最后一帧（视图过渡截的就是这一帧）；那份没回来的请求还会让这页进不了往返缓存
				link.addEventListener("pointerdown", (event) => {
					if (event.button > 1) return;
					pending = false;
					clearTimeout(timer);
					clearTimeout(fetchTimer);
					clearTimeout(warmTimer);
				}, { passive: true, signal: ctx.signal });
			};
			nsmaxBindPreviewScope = (scope) => {
				if (!scope?.getElementsByTagName || ctx.signal.aborted) return;
				for (const link of Array.from(scope.getElementsByTagName("a"))) {
					if (bound.has(link) || !link.getAttribute("href")?.includes("post-")) continue;
					if (link.matches(previewSelector)) bindLink(link);
				}
			};
			const stop = ctx.watch(() => {
				for (const link of bound.keys()) if (!link.isConnected) bound.delete(link);
				// 先看 href 字面像不像帖子地址，像的才拿选择器 matches（一页上千个链接，帖子标题只有几十个）
				nsmaxEachTag("a", previewSelector, (link) => bound.has(link) || !link.getAttribute("href")?.includes("post-"), bindLink);
			});
			// 2026-11-09 去掉了空闲时、滚动停下后在后台先取屏幕上几篇主帖（一页最多 10 篇）：卡片改成停 0.5 秒才弹，
			// 不用提前备好，列表页少十来个请求
			return () => {
				nsmaxBindPreviewScope = null;
				stop();
				clearTimeout(timer);
				clearTimeout(fetchTimer);
				clearTimeout(warmTimer);
				bound.forEach((title, link) => {
					if (title !== null) link.setAttribute("title", title);
				});
				bound.clear();
				preview.destroy();
			};
		}
	};
