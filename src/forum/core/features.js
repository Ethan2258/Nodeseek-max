	function startFeatures(features, settings, notify) {
		nsmaxActiveSettings = settings;
		const callbacks = new Set();
		const cleanups = [];
		const controllers = [];
		let timer;
		let dirty = false;
		// 列表自动翻页接上来的行，接的时候已经当场整理好了（infinite-scroll.js 的 tidy）：只有这种变动时，跟着的整页整理等滚动停稳 0.25 秒
		// 再跑（最多等 1.5 秒）。以前接完最多 0.5 秒就跑，正往下滑时又是一顿，列表越长越久。夹着别的变动就照旧马上排
		let urgent = false, waitingSince = 0;
		const flush = () => {
			timer = void 0;
			if (document.hidden || idleHandle !== void 0) return;
			if (dirty && !urgent) {
				const now = performance.now(), wait = Math.min(nsmaxLastScrollAt + 250, (waitingSince ||= now) + 1500) - now;
				if (wait > 1) {
					timer = setTimeout(flush, wait);
					return;
				}
			}
			idleHandle = idle(() => {
				idleHandle = void 0;
				void runBatch();
			});
		};
		nsmaxTriggerFlush = () => {
			// 正等着滚动停下的那次不等了
			if (timer && !urgent) { clearTimeout(timer); timer = void 0; }
			dirty = urgent = true;
			if (!timer && !document.hidden) timer = setTimeout(flush, 50);
		};
		// 各模块登记的页面变化回调是哪个模块的（出错时记模块名，诊断信息里才看得出是谁）
		const owners = new WeakMap();
		const failed = new Set();
		const run = (callback) => {
			try {
				callback();
			} catch (error) {
				const id = owners.get(callback) || "watch";
				nsmaxRecordError(id, error);
				// 页面每变一次回调就再跑一次，出错的模块会一直出错：提示每个模块只弹一次（以前每 8 秒弹一次）
				if (failed.has(id)) return;
				failed.add(id);
				notify("部分页面增强未能应用，可关闭对应模块后刷新重试");
			}
		};
		// 页面变化后不立即同步执行所有模块回调，而是等浏览器空闲时再跑，避免和滚动、输入抢主线程。
		const idle = typeof requestIdleCallback === "function" ? (fn) => requestIdleCallback(fn, { timeout: 400 }) : (fn) => setTimeout(fn, 16);
		const cancelIdle = typeof cancelIdleCallback === "function" ? cancelIdleCallback : clearTimeout;
		let idleHandle;
		let stopped = false;
		let flushing = false;
		// 资料页整块重绘（站点水合）时先藏一帧再显示，避免原生布局闪一下（CSS 见 design.css 第 19 节）
		let spaceSwap = false;
		const yieldToMain = () => typeof globalThis.scheduler?.yield === "function" ? globalThis.scheduler.yield() : new Promise(resolve => setTimeout(resolve, 0));
		// 让出时也留一帧给浏览器画（2026-11-23）：scheduler.yield 接着跑的优先级比画下一帧高，挂载、整理一片接一片，浏览器要攒到约 100ms
		// 才硬插一帧（真站帖子页第一帧之后连着四帧 51–109ms，测试页 4 倍降速 70–135ms）；这期间点一下、滚一下，屏幕上要等这一串跑完才有反应。
		// 现在连续跑过约 24ms 没画过就等下一帧画完再接着跑；标签页在后台时照旧（那时不画）
		let frameAt = performance.now();
		const yieldToFrame = () => new Promise(resolve => {
			let finished = false;
			const finish = () => { if (finished) return; finished = true; clearTimeout(fallback); frameAt = performance.now(); resolve(); };
			const fallback = setTimeout(finish, 50);
			requestAnimationFrame(() => setTimeout(finish, 0));
		});
		// 只在第一帧画出来以后（后台模块那一段）这样等：之前浏览器还挡着不画（nsmaxHoldFirstPaint），等不到下一帧
		const pause = () => deferred && !document.hidden && performance.now() - frameAt > 24 ? yieldToFrame() : yieldToMain();
		// 正在跑的那一轮（中途会让出主线程）：已经有一轮在跑时不另起一轮，返回这一轮，调用方要等它跑完可以 await（见挂载结束前的那次补扫）
		let batchRun = null;
		const runBatch = () => {
			if (flushing) return batchRun;
			if (stopped || document.hidden) return null;
			batchRun = runBatchNow();
			return batchRun;
		};
		const runBatchNow = async () => {
			flushing = true;
			dirty = urgent = false;
			waitingSince = 0;
			// 每轮整理打一个标记（排查「哪些变动引起了整页整理」用，测试也靠它数轮次）
			try { performance.mark("nsmax:batch", { detail: batchCause || "" }); } catch {}
			batchCause = "";
			let slice = performance.now();
			try {
				for (const callback of Array.from(callbacks)) {
					if (stopped) break;
					if (callbacks.has(callback)) {
						noteRecords(observer.takeRecords());
						run(callback);
						observer.takeRecords();
					}
					if (performance.now() - slice >= 4) { await pause(); slice = performance.now(); }
				}
			} finally {
				flushing = false;
				if (spaceSwap) {
					spaceSwap = false;
					requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.removeAttribute("data-nsmax-space-swap")));
				}
				if (dirty && !stopped && !document.hidden && !timer) timer = setTimeout(flush, 100);
			}
		};

		const syncBackground = (hidden) => {
			const tools = document.getElementById("nspp-tools");
			if (tools && tools.hasAttribute("data-nspp-background") !== hidden) tools.toggleAttribute("data-nspp-background", hidden);
			for (const hover of document.querySelectorAll(".nspp-user-hover")) {
				if (hover.hasAttribute("data-nspp-background") !== hidden) hover.toggleAttribute("data-nspp-background", hidden);
			}
		};
		const visibility = () => {
			syncBackground(document.hidden);
			if (!document.hidden && dirty && !timer) timer = setTimeout(flush, 100);
		};
		document.addEventListener("visibilitychange", visibility);
		visibility();
		const themedShell = (node) => node.nodeType !== 1 || node.matches?.("dialog.nsmax-mobile-nav, dialog.nspp-post-preview, dialog.nspp-image-preview, dialog.nsmax-ruling-dialog, dialog.nsmax-lucky-dialog, .nsmax-scroll-shield, .nsmax-mention, .nsmax-toast, .nsmax-person-pop, .nsmax-floor-hover, #nsmax-nav-progress, body > svg[aria-hidden=true]");
		const textOnly = (record) => [...record.addedNodes, ...record.removedNodes].every((node) => node.nodeType === 3);
		const iconSwapOnly = (record) => record.addedNodes.length + record.removedNodes.length > 0 && [...record.addedNodes, ...record.removedNodes].every((node) => node.nodeType === 1 && node.classList?.contains("nsmax-icon"));
		let batchCause = "";
		const hasMeaningfulRecords = (records) => {
			const themed = document.documentElement.hasAttribute("data-nsmax-theme");
			return records.some((record) => {
				if (!record.addedNodes.length && !record.removedNodes.length) return false;
				const target = record.target instanceof Element ? record.target : record.target.parentElement;
				if (themed && target?.closest(".topic-carousel-wrapper")) return false;
				if (target === document.body && [...record.addedNodes, ...record.removedNodes].every(themedShell)) return false;
				if (textOnly(record) && target?.closest(".nsmax-author-col, button.nspp-action, time, .info-last-comment-time")) return false;
				if (iconSwapOnly(record)) return false;
				// 通知页换成新版消息中心以后，站点原版的私信页还在里面藏着，每 10 秒自己取一次消息、重画一遍：
				// 藏着的部分怎么变都不用整页整理（以前私信开着时每 10 秒整页整理一轮）
				// （只在主题开着时：藏起原版页面的样式在主题里，主题关着时原版页面看得见，照常整理）
				if (themed && target?.closest(".nspp-messages-container[data-nspp-message-view=new] > :not(.nspp-messages, .nsmax-message-tabs)")) return false;
				// .xterm：NodeSeek 把 ANSI 代码块渲染成的终端，内部节点频繁重画，和脚本的整理无关；
				// 悬停预览卡片、看大图灯箱、语法高亮着色、快捷弹窗等内部变动均由各自模块负责，不触发全页整轮扫描
				if (target?.matches?.("code.hljs") || target?.closest?.("code.hljs")) return false;
				const meaningful = !target?.closest(".xterm, #nspp-tools, #nspp-settings, .CodeMirror, .markHtml-wrapper, .exp-container, .nsmax-sb-account, .nspp-messages, .nsmax-editor-preview, .nsmax-pop, .nsmax-person-pop, .nsmax-recent-panel, .nspp-monitor, .nspp-user-hover, .nspp-user-badges, .nspp-message-editor, .nspp-compose, .nsmax-hot-panel, .nsmax-post-stats, .nsmax-op-actions, .nsmax-author-col, .nsmax-poll-skeleton, .nsmax-my-replies, .nspp-notification-row, .nsmax-toast, .nsmax-floor-hover, .nspp-post-preview, .nspp-image-preview, .viewer-container, dialog.nsmax-mobile-nav, .nsmax-mention, .nsmax-ruling-dialog, .nsmax-lucky-dialog");
				// 记下第一条引起整理的变动在哪（nsmax:batch 标记的 detail 里，排查真站上晚到的那一轮是谁引起的）
				if (meaningful && !batchCause) batchCause = (target ? target.localName + (target.id ? "#" + target.id : "") + (typeof target.className === "string" && target.className ? "." + target.className.trim().split(/\s+/).slice(0, 2).join(".") : "") : "?") + ` +${record.addedNodes.length}/-${record.removedNodes.length}`;
				return meaningful;
			});
		};
		// 自动翻页接上来的行（和换上来的页码条）自己的变动
		const appendedOnly = (record) => {
			const target = record.target instanceof Element ? record.target : record.target.parentElement;
			for (let node = target; node && node !== document.body; node = node.parentElement) if (nsmaxAppendedNodes.has(node)) return true;
			return record.addedNodes.length > 0 && !record.removedNodes.length && Array.from(record.addedNodes).every((node) => nsmaxAppendedNodes.has(node));
		};
		const noteRecords = (records) => {
			if (!hasMeaningfulRecords(records)) return false;
			dirty = true;
			if (!urgent && !records.every((record) => appendedOnly(record) || !hasMeaningfulRecords([record]))) urgent = true;
			return true;
		};
		const observer = new MutationObserver((records) => {
			// 不用跟着把所有模块整理一遍的变动（2026-10-23）：
			// - 首页顶上站点自己的置顶轮播：主题开着时整块藏着（各项整理也都跳过它），它每隔几秒换一条；
			// - 脚本自己插进页面的空壳（弹窗、进度条、@ 提示框）和站点的图标精灵表：插进来时是空的，里面以后的变化照常整理；
			// - 脚本自己的组件里只换了文字：作者栏读到资料后填等级和数字（一页十几个作者，每回来一个填一次）、按钮上的字
			const waiting = timer && !urgent;
			if (!noteRecords(records)) return;
			// 资料页：整块主栏被替换（站点水合）时，先遮住这一帧，整理完再显示（每次加载最多遮一次）。
			// 资料卡已经被 nsmaxWatchSpace 当场改好时不用遮（遮了反而整块闪一下）
			if (!spaceSwap && document.documentElement.getAttribute("data-nsmax-page") === "space" && !document.querySelector(".head-container > .nsmax-space-top") && records.some((record) => {
				const target = record.target instanceof Element ? record.target : record.target.parentElement;
				const frame = target?.closest("#nsk-frame");
				if (!frame) return false;
				if (frame === target) return record.removedNodes.length >= 2;
				return record.removedNodes.length >= 2 && !!target?.closest(".nsk-container, .head-container, .discussion-wrapper, .selector, .card-block, .comments-list, .post-list");
			})) {
				spaceSwap = true;
				document.documentElement.setAttribute("data-nsmax-space-swap", "");
				if (!timer) timer = setTimeout(flush, 0);
			}
			// 正等着滚动停下，来了别的变动：不等了
			if (waiting && urgent) { clearTimeout(timer); timer = void 0; }
			if (timer || document.hidden) return;
			timer = setTimeout(flush, 100);
		});
		observer.observe(document.body, {
			childList: true,
			subtree: true
		});
		// 让出主线程：优先用 scheduler.yield（保持优先级），否则用 MessageChannel（后台标签页里也不会像 setTimeout 那样被限流到一秒一次）。
		let slice = performance.now();
		const criticalIds = new Set(["request-settings", "modern-theme", "sb-page-controls", "compose", "image-upload", "content-filter", "hot-rankings"]);
		// Stable phases: no background module can delay a critical module that follows it.
		const orderedFeatures = [...features.filter(feature => criticalIds.has(feature.id)), ...features.filter(feature => !criticalIds.has(feature.id))];
		const afterPaint = () => new Promise(resolve => {
			let finished = false;
			const finish = () => { if (finished) return; finished = true; clearTimeout(fallback); resolve(); };
			const fallback = setTimeout(finish, 120); // rAF may pause in a background tab.
			requestAnimationFrame(() => requestAnimationFrame(finish));
		});
		let deferred = false;
		// 分片挂载期间右下角工具栏的按钮是一个个加进来的（工具栏固定在底部，会一格格往上长）：先隐藏，全部就绪后一次显示。
		_css("html[data-nsmax-mounting] #nspp-tools{visibility:hidden!important}");
		document.documentElement.setAttribute("data-nsmax-mounting", "");
		(async () => {
			for (const feature of orderedFeatures) {
				if (stopped) return;
				if (!settings[feature.id]?.enabled) continue;
				if (!criticalIds.has(feature.id) && !deferred) {
					deferred = true;
					performance.mark("nsmax:primary-ready");
					await afterPaint();
					frameAt = performance.now();
					performance.mark("nsmax:deferred-start");
					if (stopped) return;
				}
				// 一口气挂载所有模块会占住主线程好几百毫秒（期间点击、滚动都没反应）：每过约 12ms 让出一次，顺序不变。
				if (performance.now() - slice > 4) {
					await pause();
					if (stopped) return;
					slice = performance.now();
				}
				const controller = new AbortController();
				controllers.push(controller);
				cleanups.push(() => controller.abort());
				const state = nsmaxFeatureStore(feature.id);
				const ctx = {
					root: document,
					get: (key) => {
						if (nsmaxActiveSettings && nsmaxActiveSettings[feature.id] && Object.hasOwn(nsmaxActiveSettings[feature.id], key)) {
							return nsmaxActiveSettings[feature.id][key];
						}
						return Object.hasOwn(settings[feature.id], key) ? settings[feature.id][key] : state.get(key);
					},
					set: (key, value) => {
						if ([
							"__proto__",
							"constructor",
							"prototype"
						].includes(key)) return;
						if (Object.hasOwn(feature.defaults, key)) {
							settings[feature.id][key] = value;
							saveSettings(features, settings, { [feature.id]: [key] });
						} else state.set(key, value);
					},
					// 在存储里最新的值上改一项设置（名单、备注这类整段文字），见 nsmaxEditSetting
					edit: (key, edit) => {
						if (!Object.hasOwn(feature.defaults, key)) return state.set(key, edit(state.get(key)));
						settings[feature.id][key] = nsmaxEditSetting(feature, key, edit);
					},
					watch: (callback) => {
						callbacks.add(callback);
						owners.set(callback, feature.id);
						run(callback);
						const stop = () => {
							callbacks.delete(callback);
						};
						cleanups.push(stop);
						return stop;
					},
					request: (url, options = {}) => request(url, {
						...options,
						signal: options.signal ? nsmaxSignalAny([controller.signal, options.signal]) : controller.signal
					}),
					notify,
					signal: controller.signal
				};
				try {
					noteRecords(observer.takeRecords());
					const cleanup = feature.mount(ctx);
					observer.takeRecords();
					if (cleanup) cleanups.push(cleanup);
				} catch (error) {
					nsmaxRecordError(feature.id, error);
					notify(`${feature.title}启动失败，其他模块可继续使用`);
				}
			}
			// 挂载期间页面脚本或站点水合若已改动 DOM，在撤掉 data-nsmax-mounting 前立即完成这一轮扫描，避免延迟 100ms 后才更新。
			// 空闲时起的那一轮可能正停在让出主线程的地方、后面的模块还没轮到：先等它跑完，再看还有没有没整理的变动（最多补三轮）
			for (let round = 0; round < 3 && !stopped && !document.hidden; round++) {
				if (flushing) await batchRun;
				if (stopped || document.hidden) break;
				noteRecords(observer.takeRecords());
				if (!dirty) break;
				if (timer) { clearTimeout(timer); timer = void 0; }
				if (idleHandle !== void 0) { cancelIdle(idleHandle); idleHandle = void 0; }
				await runBatch();
			}
		})().finally(() => {
			document.documentElement.removeAttribute("data-nsmax-mounting");
			// 已经下线的功能（帖子监控、阅读历史）在油猴存储里还留着缓存（监控看过的帖子最多五千条）：空闲时搬到 localStorage 一次，
			// 追踪的抽奖帖和关键词留在油猴里（见 nsmaxStateDurable）
			idle(() => {
				try {
					if (localStorage.getItem("nsmax:retired-state-moved")) return;
					for (const id of ["monitor", "reading-history"]) nsmaxReadFeatureState(id);
					localStorage.setItem("nsmax:retired-state-moved", "1");
				} catch {}
			});
		});
		return ({ unloading = false } = {}) => {
			stopped = true;
			observer.disconnect();
			document.removeEventListener("visibilitychange", visibility);
			clearTimeout(timer);
			if (idleHandle !== void 0) cancelIdle(idleHandle);
			if (unloading) {
				for (const controller of controllers) try { controller.abort(); } catch {}
				callbacks.clear();
				return;
			}
			syncBackground(false);
			cleanups.reverse().forEach((cleanup) => nsmaxTry("cleanup", cleanup));
			callbacks.clear();
		};
	}
