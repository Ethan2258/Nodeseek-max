	var readingFeatures = [
		{
			id: "infinite-scroll",
			title: "自动翻页",
			description: "滚到底部时自动接上下一页。帖子列表自动接 3 页后改为点「继续加载下一页」，这样还能翻到页脚和页码；评论一直自动接。加载失败时点按钮重试。",
			group: "阅读",
			defaults: {
				enabled: true,
				posts: false,
				comments: true
			},
			fields: {
				posts: {
					label: "帖子列表自动翻页（自动接 3 页，之后点按钮继续）",
					type: "text"
				},
				comments: {
					label: "评论自动翻页（仅阅读）",
					type: "text"
				}
			},
			mount: infinite
		},
		{
			id: "reading-content",
			title: "内容增强",
			description: "外链直达、点图看大图、代码复制和中文时间。帖子要不要在新标签页打开，跟随 NodeSeek 自己的「设置 → 常用偏好 → 新标签页打开主题帖」。",
			group: "阅读",
			// 2026-11-09：看大图、代码复制、中文时间不再单独给开关（没有要关的理由），一直开着；整个模块也不能关，
			// 设置里只剩「外链直达」。Callout（> [!NOTE] 提示框）在 NodeSeek 上基本没人写，去掉了
			alwaysEnabled: true,
			defaults: {
				enabled: true,
				cleanLinks: true
			},
			fields: {
				cleanLinks: {
					label: "外链直达",
					type: "boolean"
				}
			},
			mount(ctx) {
				if (ctx.get("cleanLinks") && location.pathname === "/jump") {
					const target = directLink(location.href, location.href);
					if (target && target !== location.href && new URL(target).pathname !== "/jump") location.replace(target);
				}
				const processed = new WeakSet();
				const skipped = new WeakMap();
				const undo = [];
				let lastNewTab = null;
				// 帖子在不在新标签页打开：跟随 NodeSeek 自己的「设置 → 常用偏好 → 新标签页打开主题帖」（存在 IndexedDB 里，读到之前不动链接）。
				// v1.8.1 以前脚本有自己的「链接在新标签页打开」，默认开，把站点这一项盖掉了：站点里关了，帖子照样在新标签页打开
				let sitePref = null;
				const newTabWanted = () => sitePref === true;
				const handleLinkClick = (event) => {
					if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
					const a = event.target instanceof Element ? event.target.closest("a[href]") : null;
					if (!a) return;
					const href = a.getAttribute("href");
					if (!href) return;
					if (a.closest(".tabs, .tabset, [role='tab'], .tab-select") || a.hasAttribute("data-tab") || a.hasAttribute("data-toggle")) return;
					// 消息中心的通知行自己处理跳转（要先把这条标为已读）；target 照样由下面的 scanLinks 按站点设置改
					if (a.closest(".nsmax-notice-list")) return;
					try {
						const url = new URL(a.href, location.href);
						if (url.origin === location.origin) {
							if (url.pathname === location.pathname && (url.hash || href.startsWith("#") || href.startsWith("javascript:"))) return;
							const isPost = (/^\/post-\d+/.test(url.pathname) || href.includes("/post-") || a.classList.contains("post-title-link") || !!a.parentElement?.closest(postLinkBoxes)) && !url.pathname.includes("/space/");
							if (isPost) {
								if (nsmaxSamePost(url.pathname, location.pathname) || a.closest(".nsk-pager")) return;
								if (sitePref === null) return;
												if (!newTabWanted()) {
									if (a.getAttribute("target") && a.getAttribute("target") !== "_self") a.setAttribute("target", "_self");
								} else if (!url.hash) {
									a.target = "_blank";
									a.rel = "noopener noreferrer";
								}
							}
						}
					} catch {}
				};
				const handlePointerDown = (event) => {
					if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
					const a = event.target instanceof Element ? event.target.closest("a[href]") : null;
					if (!a) return;
					if (a.closest(".tabs, .tabset, [role='tab'], .tab-select") || a.hasAttribute("data-tab") || a.hasAttribute("data-toggle")) return;
					try {
						const url = new URL(a.href, location.href);
						if (url.origin === location.origin) {
							if (url.pathname === location.pathname && (url.hash || a.getAttribute("href")?.startsWith("#"))) return;
							const href = a.getAttribute("href") || "";
							const isPost = (/^\/post-\d+/.test(url.pathname) || href.includes("/post-") || a.classList.contains("post-title-link") || !!a.parentElement?.closest(postLinkBoxes)) && !url.pathname.includes("/space/");
							if (isPost && sitePref === false) {
								if (nsmaxSamePost(url.pathname, location.pathname) || a.closest(".nsk-pager")) return;
								if (a.getAttribute("target") && a.getAttribute("target") !== "_self") a.setAttribute("target", "_self");
							}
						}
					} catch {}
				};
				document.addEventListener("pointerdown", handlePointerDown, { capture: true, signal: ctx.signal });
				document.addEventListener("click", handleLinkClick, { capture: true, signal: ctx.signal });
				// 帖子链接（站点偏好「新标签页打开」管的那些）：地址是 /post-…，或者在标题、热榜、最近浏览、个人空间帖子列表这些框里
				const postLinkBoxes = ".post-title, .post-item, .nsmax-hot-panel, .nsmax-recent-list, .discussion-item";
				const scanLinks = () => {
					const wantNewTab = newTabWanted();
					const newTabChanged = lastNewTab !== sitePref;
					lastNewTab = sitePref;
					const cleanLinks = ctx.get("cleanLinks");
					const base = document.baseURI;
					// 2026-10-23：站点偏好（IndexedDB）读到之前只换站内跳转链接——别的链接这时没什么要改，以前也整页过一遍、读到后再整页过一遍。
					// 每个链接先看 href 字面有没有 post- / jump，都没有的再看在不在上面那些框里（以前每个链接都拿十几段的选择器 matches 一遍）
					const links = sitePref === null ? document.querySelectorAll("a[href*='jump']") : document.getElementsByTagName("a");
					for (const a of Array.from(links)) {
						if (processed.has(a) && !newTabChanged) continue;
						let href = a.getAttribute("href");
						if (!href) continue;
						const jump = href.includes("jump");
						let boxed = null;
						const inBox = () => boxed ??= a.classList.contains("post-title-link") || !!a.parentElement?.closest(postLinkBoxes);
						if (!jump && !href.includes("post-")) {
							if (/^(?:#|(?:https?:\/\/www\.(?:nodeseek|deepflood)\.com)?\/(?:space|member|categor(?:y|ies)|notifications?|credit|progress|fans|setting|board|lucky|ruling)(?:\/|\?|#|$))/.test(href)) continue;
							// 不用管的链接（用户名、版块、楼号……一页上千个）记下来，地址和位置都没变就不再往上找那几个框（2026-11-29：
							// 以前每轮整理都对每个这种链接 closest 一遍，帖子页 100 层时每轮约 900 次、4 倍降速下 5–6ms）
							const last = skipped.get(a);
							if (last && last.href === href && last.parent === a.parentElement) continue;
							if (!inBox()) {
								skipped.set(a, { href, parent: a.parentElement });
								continue;
							}
						}
						processed.add(a);
						const old = [
							href,
							a.getAttribute("target"),
							a.getAttribute("rel")
						];
						try {
							// 地址只解析一次：链接元素的 protocol / pathname / hash 每读一个都要把地址重新解析一遍（一页上千个链接）。
							// 只有站内跳转链接（/jump?to=…）才要还原成直达地址
							let url = new URL(href, base);
							if (cleanLinks && jump && url.pathname === "/jump" && url.origin === location.origin) {
								const resolved = directLink(url.href, location.href);
								if (resolved && resolved !== url.href) {
									a.href = href = resolved;
									url = new URL(href, base);
								}
							}
							const { protocol, pathname, hash } = url;
							if (/^https?:$/.test(protocol)) {
								const isPostLink = (/^\/post-\d+/.test(pathname) || href.includes("/post-") || inBox()) && !pathname.includes("/space/");
								// 值一样就不写（以前每次都先删再写 target）
								const set = (name, value) => { if (a.getAttribute(name) !== value) a.setAttribute(name, value); };
								if (sitePref !== null && wantNewTab) {
									if (isPostLink && !hash && !nsmaxSamePost(pathname, location.pathname) && !a.closest(".nsk-pager")) {
										set("target", "_blank");
										set("rel", "noopener noreferrer");
									}
								} else if (sitePref !== null) {
									if (isPostLink && a.getAttribute("target") && a.getAttribute("target") !== "_self") set("target", "_self");
								}
							}
							// 真改了才登记还原（以前每个链接都存一个，一页上千个）；跳转链接换成了不是网页的地址也要能还原
							if (a.getAttribute("href") !== old[0] || a.getAttribute("target") !== old[1] || a.getAttribute("rel") !== old[2]) undo.push(() => [
								"href",
								"target",
								"rel"
							].forEach((key, i) => old[i] === null ? a.removeAttribute(key) : a.setAttribute(key, old[i])));
						} catch {}
					}
					nsmaxEachTag("pre", `${contentSelector} pre`, null, (pre) => {
						// 站点自己也给代码块加复制按钮（pre > button.code-copy-btn，2026-10 起）：脚本的「复制」在时站点的由样式藏起来（pre 标
						// data-nsmax-copy）；站点偏好「一直显示」（按钮带 .always）时脚本的「复制」也一直显示。站点的按钮比脚本晚加，所以每次都看一眼。
						// 站点的按钮还没加上时不动（页面解析阶段已经按上次看到的偏好留好了按钮那一条，见 nsmaxWrapCodeBlocks），看到了记下来给下次用
						const site = pre.querySelector(":scope > .code-copy-btn");
						if (site) {
							const always = site.classList.contains("always");
							if (pre.hasAttribute("data-nsmax-copy-always") !== always) pre.toggleAttribute("data-nsmax-copy-always", always);
							try { if (localStorage.getItem("nsmax:copy-always") !== (always ? "1" : "0")) localStorage.setItem("nsmax:copy-always", always ? "1" : "0"); } catch {}
						}
						if (processed.has(pre)) return;
						processed.add(pre);
						// 主题把代码块包进了 .nsmax-code（sb.sb 的 .code-block）时，复制按钮放在外层右上角（不随代码横向滚动），写成「复制」
						const wrap = pre.parentElement?.classList.contains("nsmax-code") ? pre.parentElement : null;
						const button = copyButton(ctx, () => pre.querySelector("code")?.textContent || Array.from(pre.childNodes).filter(node => node !== button && !node.classList?.contains("code-copy-btn")).map(node => node.textContent || "").join(""), wrap ? "复制" : "复制代码", !wrap);
						button.dataset.nsppCopy = "true";
						(wrap || pre).append(button);
						pre.setAttribute("data-nsmax-copy", "");
						undo.push(() => {
							button.remove();
							pre.removeAttribute("data-nsmax-copy");
							pre.removeAttribute("data-nsmax-copy-always");
						});
					});
					const translateTimes = (collection) => {
						for (let i = 0; i < collection.length; i++) {
							const el = collection[i];
							if (el.hasAttribute("data-nsmax-time-done") || el.children.length) continue;
							el.setAttribute("data-nsmax-time-done", "");
							const value = nsmaxChineseTimeText(el);
							if (value !== null) el.textContent = value;
						}
					};
					translateTimes(document.getElementsByTagName("time"));
					translateTimes(document.getElementsByClassName("date-created"));
					translateTimes(document.getElementsByClassName("date-updated"));
				};
				const stop = ctx.watch(scanLinks);
				nsmaxReadSitePreference("openPostInNewPage").then((value) => {
					if (ctx.signal.aborted) return;
					sitePref = value === true;
					scanLinks();
				});
				const remove = style(".nspp-image-viewer{max-width:95vw;max-height:95vh;padding:12px}.nspp-image-viewer img{max-width:90vw;max-height:82vh;object-fit:contain}.nspp-image-viewer::backdrop{background:rgb(0 0 0 / .8)}");
				let closeViewer;
				window.addEventListener("click", (e) => {
					if (!(e.target instanceof Element) || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
					const img = e.target.closest(`${contentSelector} img`);
					if (!img || !nsmaxViewableImage(img)) return;
					e.preventDefault();
					e.stopImmediatePropagation();
					// NodeSeek Max：改用悬停预览里的 Viewer.js 大图查看（深色遮罩、可缩放、同一楼多图切换），
					// 不再弹出没有样式的简易对话框；图集取被点图片所在的这一楼正文。
					if (closeViewer) return;
					closeViewer = openImagePreview(img.closest(contentSelector) || img.parentElement, img, () => {
						closeViewer = void 0;
					});
				}, {
					capture: true,
					signal: ctx.signal
				});
				return () => {
					stop();
					remove();
					closeViewer?.();
					undo.reverse().forEach((fn) => fn());
				};
			}
		}
	];
	// 折叠超长回复（v1.8.0 重做）。原来的「只看楼主」是全局开关：打开后每个帖子都只剩楼主的楼层，看上去像回复丢了；
	// 现在「只看楼主」是回复区标题栏上的按钮，只对当前帖子生效（见 nsmaxApplyOwnerOnly）。原来的长内容折叠是一整行没样式的原生按钮、
	// 内容硬切（连主帖一起折），高度还要自己填；现在只折叠回复，超过 720px 的先收到 420px，底部渐隐，下面一颗 sb.sb 小胶囊「展开全文」。
	readingFeatures.push({
		id: "reading-focus",
		title: "折叠超长回复",
		description: "回复正文特别长（超过约一屏）时先收起，底部渐隐，点「展开全文」看完整内容；主帖不折叠。「只看楼主」在回复区标题栏右侧，随时可用。",
		group: "阅读",
		defaults: { enabled: false },
		mount(ctx) {
			const observed = new WeakSet();
			const folds = [];
			// 用 ResizeObserver 量高度：被「只看楼主」藏起来的楼层（高度 0）等显示出来再量，图片后加载变高的也能折上
			const resize = new ResizeObserver((entries) => {
				for (const entry of entries) {
					const content = entry.target;
					if (!content.isConnected || !entry.contentRect.height || content.scrollHeight <= 720) continue;
					resize.unobserve(content);
					fold(content);
				}
			});
			const stop = ctx.watch(() => {
				for (const content of document.querySelectorAll("#nsk-body-left ul.comments li.content-item > article.post-content")) {
					if (observed.has(content)) continue;
					observed.add(content);
					resize.observe(content);
				}
			});
			const hashTargetId = () => {
				const hash = location.hash;
				if (!hash || hash.length < 2 || hash.startsWith("#/")) return "";
				try { return decodeURIComponent(hash.slice(1)); } catch { return hash.slice(1); }
			};
			const unfoldTarget = () => {
				const id = hashTargetId();
				if (!id) return;
				const item = document.getElementById(id)?.closest("li.content-item");
				if (!item) return;
				for (const [content, toggle] of folds) {
					if (content.parentElement !== item || !content.hasAttribute("data-nsmax-folded")) continue;
					content.removeAttribute("data-nsmax-folded");
					toggle.setAttribute("aria-expanded", "true");
					toggle.textContent = "收起";
				}
			};
			window.addEventListener("hashchange", unfoldTarget, { signal: ctx.signal });
			function fold(content) {
				const targeted = !!hashTargetId() && content.closest("li.content-item")?.id === hashTargetId();
				if (!targeted) content.setAttribute("data-nsmax-folded", "");
				const toggle = document.createElement("button");
				toggle.type = "button";
				toggle.className = "nsmax-fold-toggle";
				toggle.textContent = targeted ? "收起" : "展开全文";
				toggle.setAttribute("aria-expanded", String(targeted));
				toggle.addEventListener("click", () => {
					const open = content.hasAttribute("data-nsmax-folded");
					const beforeTop = !open ? toggle.getBoundingClientRect().top : 0;
					content.toggleAttribute("data-nsmax-folded", !open);
					toggle.setAttribute("aria-expanded", String(open));
					toggle.textContent = open ? "收起" : "展开全文";
					if (!open) {
						const shift = toggle.getBoundingClientRect().top - beforeTop;
						if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: "instant" });
					}
				}, { signal: ctx.signal });
				content.after(toggle);
				folds.push([content, toggle]);
			}
			return () => {
				stop();
				resize.disconnect();
				for (const [content, toggle] of folds) {
					content.removeAttribute("data-nsmax-folded");
					toggle.remove();
				}
			};
		}
	});
	readingFeatures.push({
		id: "post-status-style",
		title: "紧凑帖子状态",
		description: "统一只读与置顶标记的尺寸、颜色和间距。",
		group: "外观",
		defaults: { enabled: true },
		mount(ctx) {
			const marked = new Set();
			const stop = ctx.watch(() => {
				// 先找标题再在里面找（2026-11-29）：整页查「.post-title span」要拿页面上每个 span 往上找一遍标题，帖子页 100 层时 4 倍降速下约 1.8ms，这样不到 0.1ms
				for (const title of document.getElementsByClassName("post-title")) for (const node of title.querySelectorAll("span, small, em")) {
					if (node.children.length || node.textContent?.trim() !== "只读" || node.closest("a[href*=\"/post-\"]")) continue;
					node.classList.add("nspp-readonly");
					marked.add(node);
				}
				document.querySelectorAll(".post-title use").forEach((use) => {
					const href = use.getAttribute("href") || use.getAttribute("xlink:href") || "";
					if (!/^#(?:pin|pushpin|push-pin|top)(?:-|$)/i.test(href)) return;
					const svg = use.closest("svg");
					if (!svg) return;
					if (!svg.classList.contains("nspp-pinned")) svg.classList.add("nspp-pinned");
					marked.add(svg);
					const parent = svg.parentElement;
					if (parent && parent.children.length === 1 && !parent.textContent?.trim() && !parent.matches("a, .post-title")) {
						if (!parent.classList.contains("nspp-pin-wrap")) parent.classList.add("nspp-pin-wrap");
						marked.add(parent);
					}
				});
			});
			return () => {
				stop();
				marked.forEach((node) => node.classList.remove("nspp-readonly", "nspp-pinned", "nspp-pin-wrap"));
			};
		}
	});
	var controls = new Set();
	var followed = new Set();
	var viewer;
	var checked = 0;
	var loading;
	var pending = new Set();
	var ownId = () => unsafeWindow$1.__config__?.user?.member_id;
	var render = () => controls.forEach(({ id, button }) => {
		button.disabled = !!loading || pending.has(id);
		button.textContent = followed.has(id) ? "取消关注" : "关注";
		button.setAttribute("aria-label", checked ? button.textContent : "查询关注状态");
		if (button.disabled) button.setAttribute("aria-busy", "true");
		else button.removeAttribute("aria-busy");
	});
	var userHoverSelector = "a:is(.info-author,.post-author), :is(.author-info,.info-author,.post-author,.info-last-commenter) > a[href*=\"/space/\"], .nspp-messages-bubble a[href*=\"/space/\"], a[data-uid]";
	var cards = new WeakMap();
	var reactions = [
		{
			title: "点赞",
			icon: "good-one"
		},
		{
			title: "加鸡腿",
			icon: "chicken-leg"
		},
		{
			title: "反对",
			icon: "bad-one"
		},
		{
			title: "收藏",
			icon: "star-6negdgdk"
		}
	];
	function siteIcon(name) {
		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.setAttribute("class", "iconpark-icon");
		svg.setAttribute("aria-hidden", "true");
		const use = document.createElementNS(svg.namespaceURI, "use");
		use.setAttribute("href", `#${name}`);
		svg.append(use);
		return svg;
	}
	var authorSelector = ".author-info > a[href*=\"/space/\"], .info-author, .post-author";
