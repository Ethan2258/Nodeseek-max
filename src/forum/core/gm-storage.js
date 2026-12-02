	var __create = Object.create;
	var __defProp = Object.defineProperty;
	var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
	var __getOwnPropNames = Object.getOwnPropertyNames;
	var __getProtoOf = Object.getPrototypeOf;
	var __hasOwnProp = Object.prototype.hasOwnProperty;
	var __commonJSMin = (cb, mod) => () => (mod || (cb((mod = { exports: {} }).exports, mod), cb = null), mod.exports);
	var __copyProps = (to, from, except, desc) => {
		if (from && typeof from === "object" || typeof from === "function") for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
			key = keys[i];
			if (!__hasOwnProp.call(to, key) && key !== except) __defProp(to, key, {
				get: ((k) => from[k]).bind(null, key),
				enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
			});
		}
		return to;
	};
	var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", {
		value: mod,
		enumerable: true
	}) : target, mod));
	var _GM_getValue = (() => typeof GM_getValue != "undefined" ? GM_getValue : void 0)();
	var _GM_notification = (() => typeof GM_notification != "undefined" ? GM_notification : void 0)();
	var _GM_registerMenuCommand = (() => typeof GM_registerMenuCommand != "undefined" ? GM_registerMenuCommand : void 0)();
	var _GM_setValue = (() => typeof GM_setValue != "undefined" ? GM_setValue : void 0)();
	var _GM_xmlhttpRequest = (() => typeof GM_xmlhttpRequest != "undefined" ? GM_xmlhttpRequest : void 0)();
	var _unsafeWindow = (() => typeof unsafeWindow != "undefined" ? unsafeWindow : void 0)();
	var _monkeyWindow = (() => window)();
	var memory = new Map();
	var nsmaxAsyncStorage = false;
	var nsmaxStorageInitError = "";
	var nsmaxFlushStorage = async () => {};
	var nsmaxPatchStorage = null;
	var nsmaxEditStorage = null;
	var nsmaxModernGM = typeof GM !== "undefined" ? GM : null;
	var nsmaxManagerName = String(nsmaxModernGM?.info?.scriptHandler || (typeof GM_info !== "undefined" ? GM_info?.scriptHandler : "") || "");
	function nsmaxInstallStorageQueue(read, writeValue, allWrites = false) {
		const pending = new Map(), failed = new Map(), syncGet = _GM_getValue;
		// 同步管理器仍直接读原存储；只有正在保存或等待重试的键才需要乐观视图。
		_GM_getValue = (key, fallback) => allWrites || pending.has(key) || failed.has(key) ? memory.has(key) ? structuredClone(memory.get(key)) : fallback : syncGet(key, fallback);
		const enqueueWrite = (key, operation) => {
			if (!operation.retry) memory.set(key, operation.edit ? operation.edit(_GM_getValue(key, {})) : operation.patch ? mergeSettings(_GM_getValue(key, {}), operation.patch) : structuredClone(operation.value));
			const write = (pending.get(key) || Promise.resolve()).then(async () => {
				const operations = [...(failed.get(key) || []), ...(operation.retry ? [] : [operation])];
				try {
					const commit = async () => {
						const patches = operations.some(item => item.patch || item.edit);
						const previous = patches ? await read(key, {}) : undefined;
						let next = previous;
						// edit：在刚读回来的值上改（见 nsmaxEditSetting），别的标签页先写进去的也在里面
						for (const item of operations) next = item.edit ? item.edit(next) : item.patch ? mergeSettings(next, item.patch) : structuredClone(item.value);
						if (!patches || JSON.stringify(previous) !== JSON.stringify(next)) await writeValue(key, next);
						if (pending.get(key) === write) memory.set(key, structuredClone(next));
					};
					// 不同标签页的同步 GM 也可能同时读到旧值；全部设置 patch 在同源锁内重新读取、合并并等待写入。
					if (operations.some(item => item.patch || item.edit) && navigator.locks?.request) await navigator.locks.request(`nsmax:settings:${key}`, commit);
					else await commit();
					failed.delete(key);
				} catch { failed.set(key, operations); }
			});
			pending.set(key, write);
			void write.then(() => { if (pending.get(key) === write) pending.delete(key); });
		};
		if (allWrites) _GM_setValue = (key, value) => enqueueWrite(key, { value: structuredClone(value) });
		nsmaxPatchStorage = (key, patch) => enqueueWrite(key, { patch: structuredClone(patch) });
		nsmaxEditStorage = (key, edit) => enqueueWrite(key, { edit });
		nsmaxFlushStorage = async (retry = false) => {
			let timeout;
			const flush = async () => {
				while (pending.size) await Promise.all([...pending.values()]);
				if (retry && failed.size) { for (const key of [...failed.keys()]) enqueueWrite(key, { retry: true }); while (pending.size) await Promise.all([...pending.values()]); }
				if (failed.size) throw new Error("设置没有写入脚本管理器，请稍后重试");
			};
			try { await Promise.race([flush(), new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error("保存设置超时，请稍后重试")), 2000); })]); } finally { clearTimeout(timeout); }
		};
		nsmaxAsyncStorage = true;
	}
	// 进帖子先闪一下原站（2026-11-07，iPhone Safari + Userscripts）：Userscripts 只有异步存储，脚本要先等设置读回来
	// （每个键一次扩展消息，几十到上百毫秒）才开始套主题；这段时间 Safari 照常解析、画出了站点原来的样子。
	// 等的时候先盖一层：body 不画，html 铺主题底色（上次是深色就深色，没记过就跟系统），设置读回来、
	// 早期主题和启动遮罩都放好以后（同一个任务里接着跑完，setTimeout 0 时已经就位）再撤；最多盖 1.5 秒
	var nsmaxReleaseBootCover = null;
	function nsmaxBootCover() {
		if (nsmaxRedirecting || !/(^|\.)(nodeseek\.com|deepflood\.com)$/.test(location.hostname)) return;
		try {
			let dark = null;
			try { const hint = localStorage.getItem("nsmax:boot-dark"); if (hint === "1" || hint === "0") dark = hint === "1"; } catch {}
			const style = document.createElement("style");
			style.id = "nsmax-boot-cover";
			const paint = (bg) => `html{background:${bg}!important}body{visibility:hidden!important}`;
			style.textContent = dark === null ? `${paint("#f7f8fa")}@media (prefers-color-scheme:dark){${paint("#0d0e14")}}` : paint(dark ? "#0d0e14" : "#f7f8fa");
			const fallback = setTimeout(() => nsmaxReleaseBootCover?.(), 1500);
			nsmaxReleaseBootCover = () => {
				clearTimeout(fallback);
				nsmaxReleaseBootCover = null;
				style.remove();
				try { performance.mark("nsmax:boot-cover-release"); } catch {}
			};
			// document-start 时 <html> 可能还没建出来：等根元素出现再挂（仍在第一帧之前）
			whenRoot((root) => { if (nsmaxReleaseBootCover) (document.head || root).append(style); });
			try { performance.mark("nsmax:boot-cover"); } catch {}
		} catch {}
	}
	// Userscripts 只提供异步 GM 存储。先读入扩展自己的存储，再用内存同步视图服务现有模块；不把配置复制到站点存储。
	if (typeof nsmaxModernGM?.getValue === "function" && typeof nsmaxModernGM?.setValue === "function" && (typeof _GM_getValue !== "function" || typeof _GM_setValue !== "function" || nsmaxManagerName === "Userscripts")) {
		let timer;
		try {
			const load = async () => {
				const keys = typeof nsmaxModernGM.listValues === "function" ? await nsmaxModernGM.listValues() : [`nspp:settings:${location.hostname}`];
				if (!Array.isArray(keys)) throw new Error("无效的存储响应");
				return Promise.all(keys.filter(key => typeof key === "string").map(async key => [key, await nsmaxModernGM.getValue(key)]));
			};
			nsmaxBootCover();
			const values = await Promise.race([load(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("读取设置超时")), 2000); })]);
			for (const [key, value] of values) if (value !== undefined) memory.set(key, value);
			nsmaxInstallStorageQueue(nsmaxModernGM.getValue.bind(nsmaxModernGM), nsmaxModernGM.setValue.bind(nsmaxModernGM), true);
		} catch (error) { nsmaxStorageInitError = String(error?.message || error); }
		// 早期主题（见 startEarlyPass 前面）就位时同步撤掉；主题关着、没走到那里时下一个任务撤
		finally { clearTimeout(timer); if (nsmaxReleaseBootCover) setTimeout(() => nsmaxReleaseBootCover?.(), 0); }
	}
	if (!nsmaxPatchStorage && typeof _GM_getValue === "function" && typeof _GM_setValue === "function") {
		// 篡改猴等同时提供两种 API 时，用 Promise API 确认扩展写完后再释放锁；缓存/状态仍走原同步 API。
		const modern = typeof nsmaxModernGM?.getValue === "function" && typeof nsmaxModernGM?.setValue === "function";
		nsmaxInstallStorageQueue(modern ? nsmaxModernGM.getValue.bind(nsmaxModernGM) : _GM_getValue, modern ? nsmaxModernGM.setValue.bind(nsmaxModernGM) : _GM_setValue);
	}
	if (typeof _GM_xmlhttpRequest !== "function" && typeof nsmaxModernGM?.xmlHttpRequest === "function") _GM_xmlhttpRequest = details => {
		let done = false;
		const finish = (name, value) => { if (!done) { done = true; details[name]?.(value); } };
		const request = nsmaxModernGM.xmlHttpRequest({ ...details, onload: value => finish("onload", value), onerror: value => finish("onerror", value), ontimeout: value => finish("ontimeout", value), onabort: value => finish("onabort", value) });
		if (typeof request?.then === "function") void request.then(value => finish("onload", value), error => finish("onerror", error));
		return { abort: () => request?.abort?.() };
	};
	var getter = () => typeof _GM_getValue === "function" ? _GM_getValue : _monkeyWindow.GM_getValue;
	var setter = () => typeof _GM_setValue === "function" ? _GM_setValue : _monkeyWindow.GM_setValue;
	var unsafeWindow$1 = _unsafeWindow || _monkeyWindow.unsafeWindow || window;
	// 脚本跑在隔离世界里、读不到页面的 __config__ / CodeMirror / mscConfirm 时，走页面桥：
	// Safari Userscripts 本来就这样；油猴从 1.9.75 起用 @sandbox DOM（Chrome 160 起页面环境注入坏了，
	// 见 Tampermonkey/tampermonkey#2954），Violentmonkey 选了「注入到内容脚本」时也一样。
	var nsmaxIsolatedWorld = (() => {
		if (!_unsafeWindow) return true;
		try {
			const info = nsmaxModernGM?.info || (typeof GM_info !== "undefined" ? GM_info : null);
			return String(info?.sandboxMode || "").toLowerCase() === "dom" || String(info?.injectInto || "").toLowerCase() === "content";
		} catch { return false; }
	})();
	var nsmaxUserscriptsBridge = nsmaxIsolatedWorld ? nsmaxCreateUserscriptsBridge() : null;
	if (nsmaxUserscriptsBridge) unsafeWindow$1 = new Proxy(unsafeWindow$1, { get(target, key) {
		const value = Reflect.get(target, key, target);
		if (key === "__config__") return value || nsmaxUserscriptsBridge.config();
		if (key === "mscConfirm" && typeof value !== "function") return nsmaxUserscriptsBridge.confirm;
		return typeof value === "function" ? value.bind(target) : value;
	} });
	function hasStorage() {
		return typeof getter() === "function" && typeof setter() === "function";
	}
	// 启动计时（2026-10-24）：同步启动阶段读存储、注入样式各花了多少毫秒，到 sync-end 时记成 nsmax:sync-gm / nsmax:sync-css 两个时间点
	// （detail 里是毫秒数和次数，performance.getEntriesByName 能读到）。用户那边同步启动 87ms、本地重放只要 10ms，靠这两个数看差在哪
	var nsmaxBootCost = { on: true, gm: 0, gmCalls: 0, css: 0, cssCalls: 0 };
	function GM_getValue$1(key, fallback) {
		const get = getter();
		if (!nsmaxBootCost?.on) return typeof get === "function" ? get(key, fallback) : memory.has(key) ? structuredClone(memory.get(key)) : fallback;
		const started = performance.now();
		try {
			return typeof get === "function" ? get(key, fallback) : memory.has(key) ? structuredClone(memory.get(key)) : fallback;
		} finally {
			nsmaxBootCost.gm += performance.now() - started;
			nsmaxBootCost.gmCalls++;
		}
	}
	function GM_setValue$1(key, value) {
		const set = setter();
		if (typeof set === "function") set(key, value);
		else memory.set(key, structuredClone(value));
	}
	// 缓存和运行状态放站点自己的 localStorage（2026-10-25）：热榜、未读数、足迹、我的回复、监控快照、请求锁、限流冷却、字体。
	// 油猴存储只留用户自己改的设置（见 nsmaxStateDurable）。油猴「UserScripts API Dynamic」模式下，脚本每写一次油猴存储，
	// 油猴就把整个脚本连同全部存储重新打包、重新注册，浏览器随之丢掉往返缓存里注入过旧版本的页面：所有标签页返回上一页都只能整页重新加载；
	// 存储越大，每个页面注入的代码也越大。键名不变。localStorage 用不了（站点数据被禁用）或写满时退回油猴存储，读不到时看油猴里的旧值
	function nsmaxLocalWrite(key, value) {
		try {
			if (value === void 0) localStorage.removeItem(key);
			else localStorage.setItem(key, JSON.stringify(value));
			return true;
		} catch {
			return false;
		}
	}
	function nsmaxLocalGet(key, fallback) {
		try {
			const raw = localStorage.getItem(key);
			if (raw !== null) return JSON.parse(raw);
		} catch {}
		return GM_getValue$1(key, fallback);
	}
	function nsmaxLocalSet(key, value) {
		if (!nsmaxLocalWrite(key, value)) GM_setValue$1(key, value);
	}
	// 功能状态里用户自己攒下的东西：帖子监控里追踪的抽奖帖和高亮关键词。这些留在油猴存储（清站点数据也不丢）；
	// 其余是缓存和运行状态，放 localStorage。屏蔽词、深浅色、侧栏导航这些设置本来就存在设置里（SETTINGS_KEY），不经过这里
	function nsmaxStateDurable(id, key) {
		return id === "monitor" && (key.startsWith("tracked:") || key === "match-keywords");
	}
	// 一个功能的状态：gm 是油猴存储里的那份（设置；localStorage 用不了时是全部），local 是 localStorage 里的缓存。
	// 旧版本全存在油猴里：第一次读到时把缓存搬到 localStorage（本地已有的为准），油猴里只留设置
	function nsmaxReadFeatureState(id) {
		const key = `nspp:state:${location.hostname}:${id}`;
		const object = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : null;
		const stored = object(GM_getValue$1(key, {})) || {};
		let local;
		try {
			local = object(JSON.parse(localStorage.getItem(key))) || {};
		} catch {
			return { key, gm: stored, local: {} };
		}
		const gm = {}, moved = {};
		for (const [name, value] of Object.entries(stored)) (nsmaxStateDurable(id, name) ? gm : moved)[name] = value;
		if (!Object.keys(moved).length) return { key, gm, local };
		const merged = { ...moved, ...local };
		if (!nsmaxLocalWrite(key, merged)) return { key, gm: stored, local };
		GM_setValue$1(key, gm);
		return { key, gm, local: merged };
	}
	// 各功能状态在这一页里的缓存：别的标签页改了 localStorage（storage 事件）就作废，下次读时重读（2026-11-22）。
	// 以前一页打开后一直用自己那份：别的标签页签过到、查过未读数，这一页还按旧的来（签到按钮不藏、再签一次，未读数停在旧数）
	var nsmaxFeatureStores = new Map();
	var nsmaxFeatureStoresWatched = false;
	function nsmaxFeatureStore(id) {
		let state;
		const load = () => state ||= nsmaxReadFeatureState(id);
		const key = `nspp:state:${location.hostname}:${id}`;
		nsmaxFeatureStores.set(key, () => { state = void 0; });
		if (!nsmaxFeatureStoresWatched) {
			nsmaxFeatureStoresWatched = true;
			try {
				window.addEventListener("storage", (event) => {
					if (event.storageArea && event.storageArea !== localStorage) return;
					if (event.key === null) for (const reset of nsmaxFeatureStores.values()) reset();
					else nsmaxFeatureStores.get(event.key)?.();
				});
			} catch {}
		}
		return {
			get(name) {
				const { gm, local } = load();
				return !nsmaxStateDurable(id, name) && Object.hasOwn(local, name) ? local[name] : gm[name];
			},
			set(name, value) {
				// 写之前按存储里现在的样子重读：别的标签页刚写的（storage 事件可能还没到）不被这一页的旧缓存整份盖掉
				const current = state = nsmaxReadFeatureState(id);
				// 值没变不写。传回来的是读出来的同一个对象时照写：可能是原地改过的
				const stored = nsmaxStateDurable(id, name) || !Object.hasOwn(current.local, name) && Object.hasOwn(current.gm, name) ? current.gm : current.local;
				const previous = stored[name];
				if (!(value && typeof value === "object" && value === previous) && (Object.hasOwn(stored, name) ? JSON.stringify(previous) === JSON.stringify(value) : value === void 0)) return;
				if (!nsmaxStateDurable(id, name)) {
					const next = { ...current.local, [name]: value };
					if (nsmaxLocalWrite(current.key, next)) {
						current.local = next;
						return;
					}
				}
				current.gm = { ...current.gm, [name]: value };
				GM_setValue$1(current.key, current.gm);
			}
		};
	}
	function GM_registerMenuCommand$1(label, callback) {
		const register = typeof _GM_registerMenuCommand === "function" ? _GM_registerMenuCommand : _monkeyWindow.GM_registerMenuCommand;
		if (typeof register === "function") register(label, callback);
	}
	function systemNotify(text, url, tag, title = "新消息") {
		const notify = typeof _GM_notification === "function" ? _GM_notification : _monkeyWindow.GM_notification;
		if (typeof notify !== "function") return false;
		try {
			notify({
				title: `NodeSeek Max · ${title}`,
				text,
				url,
				tag,
				timeout: 1e4
			});
			return true;
		} catch {
			return false;
		}
	}
