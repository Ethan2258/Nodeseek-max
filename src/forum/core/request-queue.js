	// 请求节奏（v1.8.0）：三档预设代替原来的「最大并发」「请求间隔」两个数字框。随手填的数字（比如并发 10、间隔 0）会让资料卡、热榜、
	// 通知这些读取一下子全涌出去，被站点限流后整页的资料都读不出来，看上去就像脚本失效；预设只取验证过的组合。旧的两个数字不再读取。
	var NSMAX_REQUEST_PACES = {
		standard: [8, 40],
		gentle: [4, 200],
		slow: [2, 600]
	};
	var requestSettings$1 = {
		id: "request-settings",
		alwaysEnabled: true,
		title: "网络请求",
		group: "网络",
		description: "控制脚本站内数据补全的请求节奏；浏览器预加载、站点自身请求和跨站热榜不受此项控制。遇到限流时自动冷却。",
		defaults: {
			enabled: true,
			pace: "standard"
		},
		fields: { pace: {
			label: "请求节奏",
			type: "select",
			options: [
				{
					value: "standard",
					label: "同时最多 8 个请求、间隔 40 毫秒（默认）"
				},
				{
					value: "gentle",
					label: "同时最多 4 个、间隔 200 毫秒：经常看到「站点限流」时选它"
				},
				{
					value: "slow",
					label: "同时最多 2 个、间隔 600 毫秒：网络很差或总被限流时用"
				}
			]
		} },
		mount() {}
	};
	function requestConcurrency(value) {
		return typeof value === "number" && Number.isFinite(value) ? Math.max(1, Math.min(10, Math.floor(value))) : 8;
	}
	function requestInterval(value) {
		return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(5e3, Math.floor(value))) : 40;
	}
	// 站点限流后的等待时间：优先用 Retry-After，没有时等 15 秒；限制在 5 秒到 2 分钟之间（NodeSeek Max 调整，原为至少 60 秒）。
	function retryDelay(value, now = Date.now()) {
		if (!value) return 15e3;
		const seconds = Number(value);
		const delay = Number.isFinite(seconds) ? seconds * 1e3 : Date.parse(value) - now;
		return Number.isFinite(delay) ? Math.min(12e4, Math.max(5e3, delay)) : 15e3;
	}
	var COOLDOWN_KEY = () => `nspp:request-cooldown:${location.host}`;
	// 冷却剩余不超过 30 秒时排队等待后自动继续（期间不发任何站内请求），更长时才报错让用户稍后重试。
	var COOLDOWN_WAIT_LIMIT = 3e4;
	function waitCooldown(signal) {
		const remaining = nsmaxLocalGet(COOLDOWN_KEY(), 0) - Date.now();
		if (remaining <= 0) return;
		if (remaining > COOLDOWN_WAIT_LIMIT) return Promise.reject(new Error(`站点限流中，请约 ${Math.ceil(remaining / 1e3)} 秒后重试`));
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				signal?.removeEventListener("abort", abort);
				resolve();
			}, remaining + 50);
			function abort() {
				clearTimeout(timer);
				reject(signal.reason);
			}
			signal?.addEventListener("abort", abort, { once: true });
		});
	}
	// 真正的限流：429、503，或 403 且是 Cloudflare 验证页（HTML 或带 cf-mitigated）。接口自己的 403（无权限、资源不可见）不算。
	function isRateLimited(response) {
		if (response.status === 429 || response.status === 503) return true;
		if (response.status !== 403) return false;
		return !!response.headers.get("cf-mitigated") || /text\/html/i.test(response.headers.get("content-type") || "");
	}
	// 后台与前景扫描请求的节奏（2026-11-25 升级为探针慢启动 + 自适应降速）：
	// - "scan"（前景「抽奖」分类页识别与新帖发现）：首篇先单独探针确认未限流，成功后再按「请求节奏」档位放开到有界并发（标准 3/150ms、舒缓 2/280ms、慢速 1/600ms）；
	// - "low"（普通列表页静默识别、翻页预取）：同样首篇单独探针，通过后再按档位放开（标准 2/220ms、舒缓 1/380ms、慢速 1/600ms）；
	// - 单篇响应（等到站点开始回话为止，不算下载正文的时间）超过 1.5 秒自动退回单并发、间隔加倍 15 秒；
	// - 一旦遇 429 / 503 / 验证页，立刻清零探针、不重试，后台先停 30 秒，半小时内又碰到就翻倍（1、2、4、8 分钟，最多 10 分钟）。
	// 2026-11-27 在真站上量的限流：同一个人连着取帖子页，每秒约 1.9 篇时取到第 32 篇开始 429、二十秒左右恢复；每秒 1 篇连取 50 篇没事，
	// 响应里也不带 Retry-After。以前一碰到就整机停 10 分钟，「抽奖」页一停就是十分钟一行不动。
	// 所以后台和扫描请求在所有标签页之间共用一个配额（GCRA：存一个「理论上下一次的时间」在 localStorage），贴着限流走
	// （2026-11-28 用户：「你要尽可能的贴着限流的限制来设计速度」）：按「每 10 秒 N 篇」均匀发（最多先连着 3 篇），N 也记在本机、各标签页共用——
	// 起步 15（上面实测折合每 10 秒约 15 篇）；每 30 分钟没被限流加 1、最多 18（每秒 1.8 篇，实测每秒 1.9 篇就会被限流）；被限流一次减 3、最少 6。
	// 「舒缓」「慢速」档按 2/3、1/3 取。localStorage 写不进去（隐私模式、满了）时退回只记在这个页面里，暂停和配额照样管用
	// 预览卡、翻页这些前台取页面不排这个队，但记一次账（站点那边一样算数），后台就跟着让一让；页面本身打开也记一次。
	var NSMAX_BG_PAUSE_KEY = "nsmax:bg-pause-until";
	var NSMAX_BG_STRIKE_KEY = "nsmax:bg-strikes";
	var NSMAX_BG_TAT_KEY = "nsmax:bg-tat";
	var NSMAX_BG_RATE_KEY = "nsmax:bg-rate";
	var NSMAX_BG_RATE_START = 15;
	var NSMAX_BG_RATE_MAX = 18;
	var NSMAX_BG_RATE_MIN = 6;
	var NSMAX_BG_RATE_STEP_MS = 30 * 60e3;
	var NSMAX_BG_PACE_SHARES = {
		standard: [1, 3],
		gentle: [2 / 3, 2],
		slow: [1 / 3, 1]
	};
	// 现在每 10 秒放几篇：{ n, at }（at：上次调整的时间，过一个 30 分钟没被限流就加 1）
	function nsmaxBgRateState(now = Date.now()) {
		let n = NSMAX_BG_RATE_START, at = now, saved = null;
		try { saved = JSON.parse(localStorage.getItem(NSMAX_BG_RATE_KEY) || "null"); } catch {}
		if (saved && Number.isFinite(saved.n) && Number.isFinite(saved.at)) {
			n = Math.min(NSMAX_BG_RATE_MAX, Math.max(NSMAX_BG_RATE_MIN, Math.round(saved.n)));
			at = Math.min(saved.at, now);
		}
		const steps = Math.floor((now - at) / NSMAX_BG_RATE_STEP_MS);
		if (!saved || steps > 0 && n < NSMAX_BG_RATE_MAX) {
			n = Math.min(NSMAX_BG_RATE_MAX, n + Math.max(0, steps));
			at += Math.max(0, steps) * NSMAX_BG_RATE_STEP_MS;
			try { localStorage.setItem(NSMAX_BG_RATE_KEY, JSON.stringify({ n, at })); } catch {}
		}
		return { n, at };
	}
	// [每篇间隔毫秒, 最多先连着几篇]
	function nsmaxBgRate(pace) {
		const [share, burst] = NSMAX_BG_PACE_SHARES[pace] || NSMAX_BG_PACE_SHARES.standard;
		return [1e4 / Math.max(1, nsmaxBgRateState().n * share), burst];
	}
	var nsmaxBgMemory = { tat: 0, pause: 0 };
	function nsmaxBgTat() {
		let tat = 0;
		try { tat = Number(localStorage.getItem(NSMAX_BG_TAT_KEY)) || 0; } catch {}
		return Math.max(tat, nsmaxBgMemory.tat);
	}
	function nsmaxSetBgTat(value) {
		try {
			localStorage.setItem(NSMAX_BG_TAT_KEY, String(value));
			nsmaxBgMemory.tat = 0;
		} catch {
			nsmaxBgMemory.tat = value;
		}
	}
	// 取一个配额：返回还要等几毫秒（0 = 已经记上账，可以发）。charge：前台请求只记账、不等（最多记到一分钟以后；
	// 暂停时排到暂停结束以后的不往回拉）
	function nsmaxBgSlot(pace, charge = false) {
		const [step, burst] = nsmaxBgRate(pace);
		const now = Date.now();
		const tat = Math.max(nsmaxBgTat(), now);
		const wait = tat - now - step * (burst - 1);
		if (wait > 0 && !charge) return wait;
		nsmaxSetBgTat(tat > now + 6e4 ? tat : Math.min(tat + step, now + 6e4));
		return 0;
	}
	var NSMAX_BG_SPACING = 600;
	var NSMAX_SCAN_PACES = {
		standard: [3, 150],
		gentle: [2, 280],
		slow: [1, 600]
	};
	var NSMAX_LOW_PACES = {
		standard: [2, 220],
		gentle: [1, 380],
		slow: [1, 600]
	};
	function nsmaxBackgroundPauseUntil() {
		let until = 0;
		try { until = Number(localStorage.getItem(NSMAX_BG_PAUSE_KEY)) || 0; } catch {}
		return Math.max(until, nsmaxBgMemory.pause);
	}
	function nsmaxBackgroundPaused() {
		return nsmaxBackgroundPauseUntil() > Date.now();
	}
	// 被限流一次：后台停一会儿。ms 不给就按最近半小时碰到几次来（30 秒起、每次翻倍、最多 10 分钟）；
	// 几路请求同时撞上只算一次（已经在停就不再加码）。retryAfter：站点给了 Retry-After 时至少停这么久
	function nsmaxPauseBackground(ms, retryAfter = 0) {
		const now = Date.now();
		const current = nsmaxBackgroundPauseUntil();
		let pause = ms;
		if (!pause) {
			if (current > now) return;
			let strikes = 0;
			try {
				const saved = JSON.parse(localStorage.getItem(NSMAX_BG_STRIKE_KEY) || "null");
				if (saved && now - saved.at < 30 * 60e3) strikes = Math.max(0, Number(saved.n) || 0);
			} catch {}
			strikes = Math.min(strikes + 1, 6);
			try { localStorage.setItem(NSMAX_BG_STRIKE_KEY, JSON.stringify({ n: strikes, at: now })); } catch {}
			pause = Math.min(10 * 60e3, 30e3 * 2 ** (strikes - 1));
			// 每 10 秒少放 3 篇，从现在起重新算 30 分钟
			try { localStorage.setItem(NSMAX_BG_RATE_KEY, JSON.stringify({ n: Math.max(NSMAX_BG_RATE_MIN, nsmaxBgRateState(now).n - 3), at: now })); } catch {}
		}
		if (retryAfter > pause) pause = Math.min(30 * 60e3, retryAfter);
		const until = now + pause;
		if (until <= current) return;
		try {
			localStorage.setItem(NSMAX_BG_PAUSE_KEY, String(until));
			nsmaxBgMemory.pause = 0;
		} catch {
			nsmaxBgMemory.pause = until;
		}
		// 停完以后从稳定的速度重新开始，不一下子把攒着的配额全用掉
		const [step, burst] = nsmaxBgRate(requestSettings()?.pace);
		nsmaxSetBgTat(until + step * (burst - 1));
		enqueue?.resetBg?.();
		enqueue?.dropBg?.();
	}
	// 「重试」：马上接着来，从稳定的速度开始（停的时候把配额排到了暂停结束以后，这里拉回到现在）
	function nsmaxResumeBackground() {
		try { localStorage.removeItem(NSMAX_BG_PAUSE_KEY); } catch {}
		nsmaxBgMemory.pause = 0;
		const [step, burst] = nsmaxBgRate(requestSettings()?.pace);
		const floor = Date.now() + step * (burst - 1);
		if (nsmaxBgTat() > floor) {
			nsmaxBgMemory.tat = 0;
			nsmaxSetBgTat(floor);
		}
		enqueue?.resetBg?.();
	}
	function nsmaxPageLoaded() {
		if (document.readyState === "complete") return Promise.resolve();
		return new Promise((resolve) => {
			const done = () => {
				clearTimeout(timer);
				window.removeEventListener("load", done);
				resolve();
			};
			const timer = setTimeout(done, 1e4);
			window.addEventListener("load", done);
		});
	}
	// 等 DOM 解析完再等 load（最多 maxWait 毫秒）：外链图床慢时不再把后台识别干等 10 秒；返回是否因超时放行
	function nsmaxPageReady(maxWait = 1500) {
		if (document.readyState === "complete") return Promise.resolve(false);
		const waitLoad = () => new Promise((resolve) => {
			if (document.readyState === "complete") { resolve(false); return; }
			const finish = (timedOut) => {
				clearTimeout(timer);
				window.removeEventListener("load", onLoad);
				resolve(timedOut);
			};
			const onLoad = () => finish(false);
			const timer = setTimeout(() => finish(true), maxWait);
			window.addEventListener("load", onLoad);
		});
		if (document.readyState !== "loading") return waitLoad();
		return new Promise((resolve) => {
			document.addEventListener("DOMContentLoaded", () => waitLoad().then(resolve), { once: true });
		});
	}
	function nsmaxRateLimitedError(message = "站点限流中，后台识别先停一会儿") {
		return Object.assign(new Error(message), { rateLimited: true });
	}
	function createRequestQueue(limit = () => 1, interval = () => 0, paceOf = () => "standard") {
		const pending = [];
		let active = 0;
		let activeScan = 0;
		let activeLow = 0;
		let lastStarted = -Infinity;
		let lastScan = -Infinity;
		let lastLow = -Infinity;
		let scanProbed = false;
		let lowProbed = false;
		let slowBackoffUntil = 0;
		let timer;
		const drain = () => {
			clearTimeout(timer);
			while (pending.length && active < requestConcurrency(limit())) {
				const delay = lastStarted + requestInterval(interval()) - Date.now();
				if (delay > 0) {
					timer = setTimeout(drain, delay);
					return;
				}
				pending.sort((a, b) => a.priority - b.priority);
				const head = pending[0];
				const isScan = head.priority === 0.5;
				const isLow = head.priority >= 1;
				if (isScan || isLow) {
					const now = Date.now();
					const pace = paceOf();
					const slowed = now < slowBackoffUntil;
					const [baseMax, baseGap] = (isScan ? NSMAX_SCAN_PACES[pace] : NSMAX_LOW_PACES[pace]) || (isScan ? NSMAX_SCAN_PACES.standard : NSMAX_LOW_PACES.standard);
					const probed = isScan ? scanProbed : lowProbed;
					const maxLane = !probed || slowed ? 1 : baseMax;
					const gap = slowed ? Math.min(1200, baseGap * 2) : baseGap;
					if (isScan ? activeScan >= maxLane : (activeLow >= maxLane || activeScan > 0)) return;
					const lastLane = isScan ? lastScan : lastLow;
					// 取站点页面的才排共用配额（资料接口这些不算，见 NSMAX_BG_TAT_KEY）
					// 本通道的间隔还没到就先不去领（领了又不发，白白用掉一份，别的标签页也跟着少）
					const laneWait = lastLane + gap - now;
					const wait = laneWait > 0 ? laneWait : head.paced ? nsmaxBgSlot(pace) : 0;
					if (wait > 0) {
						timer = setTimeout(drain, wait);
						return;
					}
					if (isScan) {
						activeScan++;
						lastScan = now;
					} else {
						activeLow++;
						lastLow = now;
					}
				}
				active++;
				lastStarted = Date.now();
				const item = pending.shift();
				item.started = true;
				item.run().then((ok) => {
					if (ok && (isScan || isLow)) {
						if (isScan) scanProbed = true;
						else lowProbed = true;
					}
				}).finally(() => {
					active--;
					if (isScan) activeScan--;
					else if (isLow) activeLow--;
					drain();
				});
			}
		};
		// handle：给了就挂上 promote()——还在排队的后台请求（滚动停下时预取的帖子、后台查抽奖）
		// 被鼠标停上去的预览卡等着时提到最前面，不再排在后台请求的间隔后面（2026-11-01）
		const push = (task, priority = 0, handle, paced = false, signal) => new Promise((resolve, reject) => {
			// 还没轮到的翻页、预览等被取消时，当场离队。否则会一直挂到配额恢复，还会占掉下一次的发送间隔。
			if (signal?.aborted) return reject(signal.reason);
			const cancel = () => {
				const index = pending.indexOf(item);
				if (index < 0) return;
				pending.splice(index, 1);
				reject(signal.reason);
				if (index === 0) queueMicrotask(drain);
			};
			const detach = () => signal?.removeEventListener("abort", cancel);
			const item = {
				priority,
				paced,
				started: false,
				fail: (error) => { detach(); reject(error); },
				run: async () => {
					detach();
					try {
						resolve(await task());
						return true;
					} catch (error) {
						if (error?.rateLimited) {
							scanProbed = false;
							lowProbed = false;
						}
						reject(error);
						return false;
					}
				}
			};
			if (handle) handle.promote = () => {
				if (item.started || item.priority < 0) return false;
				item.priority = -1;
				handle.onPromote?.();
				drain();
				return true;
			};
			pending.push(item);
			drain();
			if (!item.started) signal?.addEventListener("abort", cancel, { once: true });
		});
		push.resetBg = () => {
			scanProbed = false;
			lowProbed = false;
			slowBackoffUntil = 0;
		};
		// 后台开始暂停（被限流）：还排着、没发出去的后台请求马上作废，等着它们的识别不用干等到暂停结束才知道
		push.dropBg = () => {
			for (let i = pending.length - 1; i >= 0; i--) {
				if (pending[i].priority < 0.5 || pending[i].started) continue;
				const [item] = pending.splice(i, 1);
				item.fail(nsmaxRateLimitedError());
			}
			drain();
		};
		// 后台请求等站点回话等了 1.5 秒以上（见 request）：接下来 15 秒退回单并发、间隔加倍
		push.slow = () => {
			slowBackoffUntil = Date.now() + 15e3;
		};
		return push;
	}
	// 默认「标准」：并发 8、间隔 40ms（资料接口单次常要 1～2 秒，4 个 / 200ms 时一页 50 个用户的信任分、注册天数要二三十秒才出齐）。
	// 按「请求节奏」预设取值；读取结果缓存 1 秒，排队调度时不反复读存储。
	var requestSettingsCache = null;
	var requestSettings = () => {
		if (requestSettingsCache && performance.now() - requestSettingsCache.at < 1e3) return requestSettingsCache.value;
		const settings = GM_getValue$1(`nspp:settings:${location.hostname}`, {})?.["request-settings"];
		const pace = NSMAX_REQUEST_PACES[settings?.pace] ? settings.pace : "standard";
		const [maxConcurrent, requestInterval] = NSMAX_REQUEST_PACES[pace];
		const value = { pace, maxConcurrent, requestInterval };
		requestSettingsCache = { at: performance.now(), value };
		return value;
	};
	var enqueue = createRequestQueue(() => requestConcurrency(requestSettings()?.maxConcurrent), () => requestInterval(requestSettings()?.requestInterval), () => requestSettings()?.pace || "standard");
	// 不走请求队列、直接取站点页面的地方（回复数、Telegram 联系方式）记一次账；打开这一页本身站点也算一次（见 NSMAX_BG_TAT_KEY）：
	// 在别的标签页里来回点帖子时，后台识别相应慢一点
	function nsmaxChargePage() {
		nsmaxBgSlot(requestSettings()?.pace, true);
	}
	nsmaxChargePage();
	// 只读到 marker 出现为止，后面的不再下载（支持字符串、正则、两阶段判定函数；滑窗匹配避免整段重复扫描）
	async function readUntil(response, marker) {
		const reader = response.body.getReader();
		const decoder = new TextDecoder();
		let text = "";
		const isFn = typeof marker === "function";
		const isRe = marker instanceof RegExp;
		const overlap = isRe ? 128 : typeof marker === "string" ? marker.length : 0;
		try {
			for (;;) {
				const { done, value } = await reader.read();
				if (done) {
					const tail = decoder.decode();
					if (tail) text += tail;
					break;
				}
				const prevLen = text.length;
				text += decoder.decode(value, { stream: true });
				const matched = isFn
					? marker(text, prevLen)
					: isRe
						? marker.test(text.slice(Math.max(0, prevLen - overlap)))
						: text.indexOf(marker, Math.max(0, prevLen - overlap)) !== -1;
				if (matched) break;
			}
		} finally {
			reader.cancel().catch(() => {});
		}
		return text;
	}
	async function request(url, options = {}) {
		const target = new URL(url, location.origin);
		if (!/^https?:$/.test(target.protocol)) throw new Error("不支持的请求地址");
		const profile = target.pathname.startsWith("/api/account/getInfo/");
		const isPreview = /^\/post-\d+/.test(target.pathname);
		// until：responseType 为 text 时只读到这段文字（或正则/判定函数命中）为止（见 readUntil）
		// queue：排队句柄（见 createRequestQueue），提前时这条请求不再算后台请求
		const { responseType = "json", until, queue, ...init } = options;
		const sameOrigin = target.origin === location.origin;
		let lane = sameOrigin && (init.priority === "low" || init.priority === "scan") ? init.priority : "";
		let background = !!lane;
		if (init.priority === "scan") init.priority = "auto";
		if (queue) queue.onPromote = () => {
			lane = "";
			background = false;
			init.priority = "auto";
		};
		const reads = !init.method || /^(?:GET|HEAD)$/i.test(init.method);
		const execute = async (attempt = 0) => {
			init.signal?.throwIfAborted();
			const timeout = nsmaxSignalTimeout(2e4);
			const leaves = nsmaxLeaves;
			let responded = false;
			try {
				return await send(attempt, timeout, leaves, () => { responded = true; });
			} catch (error) {
				if (init.signal?.aborted) throw error;
				// 离页（进往返缓存）时被 nsmaxFetch 取消的读取请求：不算失败，等页面回来再发一次（2026-11-29：以前通知 / 私信列表
				// 回来以后写着「page hidden」、自动加载也停了，预览卡写「可能要登录」，翻页写「加载失败」）
				if (reads && leaves !== nsmaxLeaves) {
					await nsmaxPageBack();
					return execute(attempt);
				}
				// 浏览器自己的英文报错（signal timed out、Failed to fetch、Load failed）换成说得清的中文，界面上直接显示的是这句
				if (error?.name === "TimeoutError" || timeout.aborted && error?.name === "AbortError") throw new Error("请求超时，请稍后重试");
				if (!responded && error?.name === "TypeError") throw new Error("网络连接失败，请检查网络后重试");
				throw error;
			}
		};
		const send = async (attempt, timeout, leaves, onResponse) => {
			// 前台取页面（预览卡、翻页）：不排后台的配额，但记一次账（见 NSMAX_BG_TAT_KEY）
			if (sameOrigin && !background && !target.pathname.startsWith("/api/")) nsmaxBgSlot(requestSettings()?.pace, true);
			const askedAt = performance.now();
			const response = await nsmaxFetch(target, {
				...init,
				credentials: sameOrigin ? "same-origin" : "omit",
				signal: init.signal ? nsmaxSignalAny([init.signal, timeout]) : timeout
			});
			onResponse();
			if (background && performance.now() - askedAt > 1500) enqueue.slow?.();
			if (sameOrigin && isRateLimited(response)) {
				const challenge = response.status === 403;
				const retryAfter = response.headers.get("Retry-After");
				nsmaxLocalSet(COOLDOWN_KEY(), Date.now() + retryDelay(retryAfter));
				// 后台/批量扫描请求被限流：不重试，后台的活先停一会儿（30 秒起，见 nsmaxPauseBackground）
				if (background) {
					nsmaxPauseBackground(0, retryAfter ? retryDelay(retryAfter) : 0);
					throw nsmaxRateLimitedError();
				}
				// 被限流的读取请求等冷却结束后自动重试一次；验证页需要用户在页面上完成验证，不自动重试。
				if (!challenge && attempt === 0 && (!init.method || init.method === "GET")) {
					await waitCooldown(init.signal);
					return execute(1);
				}
				throw new Error(challenge ? "需要完成站点验证：请刷新页面通过验证后再试" : "站点限流中，请稍后重试");
			}
			if (!response.ok) {
				// 站点拒绝时也回 JSON 说明原因（比如今天签过再签：HTTP 500 加「今天已完成签到，请勿重复操作」）：状态码和内容带在错误上，要看原因的地方自己看
				const error = Object.assign(new Error(`请求失败（HTTP ${response.status}）`), { status: response.status });
				if (/json/i.test(response.headers.get("content-type") || "")) error.body = await response.json().catch(() => null);
				throw error;
			}
			if (responseType === "text") return until && response.body ? await readUntil(response, until) : await response.text();
			if (response.status === 204) return null;
			try {
				return await response.json();
			} catch (error) {
				// 读到一半超时、离页被取消的不是「返回的不是数据」
				if (timeout.aborted || leaves !== nsmaxLeaves || init.signal?.aborted) throw error;
				throw new Error("服务器未返回有效数据，请检查登录状态或站点验证页面");
			}
		};
		if (!sameOrigin) return execute();
		if (background && nsmaxBackgroundPaused()) throw nsmaxRateLimitedError();
		// 排队顺序：悬停预览/资料卡（-1）> 常规（0）> 「抽奖」前景扫描（0.5）> 列表静默识别/预取（1）
		return enqueue(async () => {
			init.signal?.throwIfAborted();
			if (background && nsmaxBackgroundPaused()) throw nsmaxRateLimitedError();
			// 站点冷却还要很久（前台请求被限流、站点给了长的 Retry-After）：后台跟着停到冷却结束，算「被限流」不算「没查成」，到点接着查
			if (background) {
				const remaining = nsmaxLocalGet(COOLDOWN_KEY(), 0) - Date.now();
				if (remaining > COOLDOWN_WAIT_LIMIT) {
					nsmaxPauseBackground(remaining);
					throw nsmaxRateLimitedError();
				}
			}
			const cooldown = waitCooldown(init.signal);
			// 没有冷却时直接发起：无意义的 await 会把首个 fetch 推迟到整轮 UI 初始化之后，缩短实际请求间隔。
			if (cooldown) await cooldown;
			return execute();
		}, lane === "low" ? 1 : lane === "scan" ? 0.5 : (profile || isPreview) ? -1 : 0, queue, !target.pathname.startsWith("/api/"), init.signal);
	}
