	// 锁的记录（上次什么时候跑、谁在跑）放 localStorage（见 nsmaxLocalWrite）：每读一次未读数都要写两次，以前写油猴存储
	async function withTabLock(name, intervalMs, task) {
		const key = `nspp:lock:${location.hostname}:${name}`;
		const owner = crypto.randomUUID();
		const execute = async () => {
			const now = Date.now();
			const previous = nsmaxLocalGet(key, null);
			if (previous && (now - previous.started < intervalMs || previous.until > now)) return false;
			nsmaxLocalSet(key, {
				started: now,
				until: now + 12e4,
				owner
			});
			if (nsmaxLocalGet(key, null)?.owner !== owner) return false;
			try {
				await task();
				return true;
			} finally {
				const current = nsmaxLocalGet(key, null);
				if (current?.owner === owner) nsmaxLocalSet(key, {
					...current,
					until: 0
				});
			}
		};
		if (navigator.locks?.request) return navigator.locks.request(key, { ifAvailable: true }, (lock) => lock ? execute() : false);
		return execute();
	}
	var UPDATE_URL = "https://github.com/Ethan2258/Nodeseek-max/releases/latest/download/nodeseek-max.user.js";
	var UPDATE_META_URL = UPDATE_URL.replace(/\.user\.js$/, ".meta.js");
	function readUpdateVersion(source) {
		const version = (source.match(/^\s*\/\/ ==UserScript==\r?\n([\s\S]*?)^\/\/ ==\/UserScript==/m)?.[1])?.match(/^\/\/\s+@version\s+(\d+(?:\.\d+)+)\s*$/m)?.[1];
		if (!version) throw new Error("更新源未返回有效版本信息");
		return version;
	}
	function isNewerVersion(candidate, current) {
		if (![candidate, current].every((version) => /^\d+(?:\.\d+)+$/.test(version))) return false;
		const left = candidate.split(".").map(BigInt), right = current.split(".").map(BigInt);
		for (let i = 0; i < Math.max(left.length, right.length); i++) {
			const a = left[i] ?? 0n, b = right[i] ?? 0n;
			if (a !== b) return a > b;
		}
		return false;
	}
	function confirmDialog(title, description, confirmLabel, signal, options = {}) {
		if (signal.aborted) return Promise.resolve(false);
		return new Promise((resolve) => {
			const dialog = document.createElement("dialog");
			dialog.className = "nspp-confirm-dialog";
			dialog.setAttribute("aria-label", title);
			const heading = document.createElement("h2");
			heading.textContent = title;
			const body = document.createElement("p");
			body.textContent = description;
			const actions = document.createElement("form");
			actions.method = "dialog";
			const cancel = document.createElement("button");
			cancel.type = "submit";
			cancel.value = "cancel";
			cancel.textContent = options.cancelLabel || "取消";
			cancel.autofocus = true;
			const confirm = document.createElement(options.href ? "a" : "button");
			if (confirm instanceof HTMLAnchorElement) {
				confirm.href = options.href;
				confirm.target = "_blank";
				confirm.rel = "noopener noreferrer";
				confirm.className = "nspp-confirm-primary";
				confirm.addEventListener("click", () => dialog.close("confirm"));
			} else {
				confirm.type = "submit";
				confirm.value = "confirm";
				confirm.className = "nspp-confirm-danger";
			}
			confirm.textContent = confirmLabel;
			actions.append(cancel, confirm);
			dialog.append(heading, body, actions);
			const abort = () => {
				dialog.close("cancel");
			};
			dialog.addEventListener("close", () => {
				signal.removeEventListener("abort", abort);
				nsmaxRemoveLeft(dialog);
				resolve(!signal.aborted && dialog.returnValue === "confirm");
			}, { once: true });
			dialog.addEventListener("click", (event) => {
				const rect = dialog.getBoundingClientRect();
				if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close("cancel");
			});
			document.body.append(dialog);
			nsmaxShowDialog(dialog);
			signal.addEventListener("abort", abort, { once: true });
		});
	}
	var CHECK_INTERVAL = 216e5;
	var REMINDER_INTERVAL = 864e5;
	var STATE_KEY = "nspp:script-update";
	function requestVersion(signal) {
		return new Promise((resolve, reject) => {
			if (signal.aborted) {
				reject(new Error("已取消"));
				return;
			}
			if (typeof _GM_xmlhttpRequest !== "function") {
				reject(new Error("更新检查不可用，请确认油猴脚本已正常安装"));
				return;
			}
			const cleanup = () => signal.removeEventListener("abort", cancel);
			const request = _GM_xmlhttpRequest({
				method: "GET",
				url: `${UPDATE_META_URL}?_=${crypto.randomUUID()}`,
				anonymous: true,
				timeout: 2e4,
				nocache: true,
				headers: {
					"Cache-Control": "no-cache, no-store, max-age=0",
					Pragma: "no-cache"
				},
				onload: (response) => {
					cleanup();
					if (response.status !== 200) {
						reject(new Error(`检查更新失败（HTTP ${response.status}）`));
						return;
					}
					try {
						resolve(readUpdateVersion(response.responseText));
					} catch (error) {
						reject(error);
					}
				},
				onerror: () => {
					cleanup();
					reject(new Error("无法连接更新源，请稍后重试"));
				},
				ontimeout: () => {
					cleanup();
					reject(new Error("检查更新超时，请稍后重试"));
				},
				onabort: () => {
					cleanup();
					reject(new Error("已取消"));
				}
			});
			function cancel() {
				request.abort();
			}
			signal.addEventListener("abort", cancel, { once: true });
		});
	}
	function createUpdateChecker(notify, canPrompt) {
		const controller = new AbortController();
		const { signal } = controller;
		const state = () => GM_getValue$1(STATE_KEY, {});
		let pending;
		let prompting = false;
		async function notifyUpdate() {
			await withTabLock("script-update-notification", 0, async () => {
				const latest = state();
				if (signal.aborted || !latest.version || !isNewerVersion(latest.version, NSMAX_VERSION)) return;
				if (latest.notifiedVersion === latest.version && Date.now() - (latest.notifiedAt || 0) < REMINDER_INTERVAL) return;
				if (systemNotify(`发现新版本 v${latest.version}，当前 v${NSMAX_VERSION}。点击前往更新。`, UPDATE_URL, "nspp:script-update", "发现新版本")) GM_setValue$1(STATE_KEY, {
					...state(),
					notifiedVersion: latest.version,
					notifiedAt: Date.now()
				});
			});
		}
		async function prompt(manual) {
			const latest = state();
			if (signal.aborted || prompting || !latest.version || !isNewerVersion(latest.version, NSMAX_VERSION)) return;
			if (!manual && (!canPrompt() || latest.promptedVersion === latest.version && Date.now() - (latest.promptedAt || 0) < REMINDER_INTERVAL)) return;
			prompting = true;
			GM_setValue$1(STATE_KEY, {
				...latest,
				promptedVersion: latest.version,
				promptedAt: Date.now()
			});
			try {
				await confirmDialog("发现 NodeSeek Max 新版本", `当前版本 v${NSMAX_VERSION}，最新版本 v${latest.version}。更新后刷新论坛页面即可使用。`, "前往更新", signal, {
					href: UPDATE_URL,
					cancelLabel: "稍后提醒"
				});
			} finally {
				prompting = false;
			}
		}
		// 自动检查：打开设置面板时查一次，之后这个页面 6 小时内不再查（以前每次切回这个标签页都去 GitHub 读一次、写一次油猴存储）
		let checkedAt = 0;
		async function run(manual) {
			try {
				checkedAt = Date.now();
				const version = await requestVersion(signal);
				if (signal.aborted) return;
				if (state().version !== version) GM_setValue$1(STATE_KEY, {
					...state(),
					version
				});
				if (version && isNewerVersion(version, NSMAX_VERSION)) {
					await notifyUpdate();
					if (manual) await prompt(true);
					else prompt(false).catch(() => {});
				} else if (manual) notify(`当前已是最新版本（v${NSMAX_VERSION}）`);
			} catch (error) {
				if (manual && !signal.aborted) notify(error instanceof Error ? error.message : "检查更新失败，请稍后重试");
			}
		}
		const check = (manual = true) => {
			if (signal.aborted) return Promise.resolve();
			if (pending) return manual ? pending.then(() => check(true)) : pending;
			pending = run(manual).finally(() => {
				pending = void 0;
			});
			return pending;
		};
		const due = () => hasStorage() && Date.now() - checkedAt > CHECK_INTERVAL - 6e4;
		const background = () => {
			if (!document.hidden && due()) check(false);
		};
		const enterPage = () => {
			if (due()) check(false);
		};
		const startup = setTimeout(enterPage, 0);
		const timer = setInterval(background, CHECK_INTERVAL);
		document.addEventListener("visibilitychange", background, { signal });
		window.addEventListener("pageshow", (event) => {
			if (event.persisted) enterPage();
		}, { signal });
		return {
			check,
			stop: () => {
				clearTimeout(startup);
				clearInterval(timer);
				controller.abort();
			}
		};
	}
