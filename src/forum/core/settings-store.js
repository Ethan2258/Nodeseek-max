	var validObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
	function normalizeSettings(features, value) {
		const input = validObject(value) ? value : {};
		const result = {};
		for (const feature of features) {
			const source = Object.hasOwn(input, feature.id) && validObject(input[feature.id]) ? input[feature.id] : {};
			const options = {};
			for (const [key, fallback] of Object.entries(feature.defaults)) {
				const candidate = Object.hasOwn(source, key) ? source[key] : void 0;
				const choices = feature.fields?.[key]?.options;
				options[key] = typeof candidate === typeof fallback && (typeof candidate !== "number" || Number.isFinite(candidate)) && (typeof candidate !== "string" || candidate.length <= 1e5) && (!choices || choices.some((option) => option.value === candidate)) ? candidate : fallback;
				if (typeof fallback === "number") {
					const field = feature.fields?.[key];
					if (field?.step === 1) options[key] = Math.trunc(options[key]);
					if (Number.isFinite(field?.min)) options[key] = Math.max(field.min, options[key]);
					if (Number.isFinite(field?.max)) options[key] = Math.min(field.max, options[key]);
				}
			}
			if (feature.alwaysEnabled) options.enabled = true;
			result[feature.id] = options;
		}
		return result;
	}
	function parseSettings(features, text) {
		if (text.length > 1e6) throw new Error("配置文件不能超过 1 MB");
		// 选错了文件（不是 JSON）：以前提示的是浏览器的英文报错（Unexpected token … is not valid JSON）
		let data;
		try { data = JSON.parse(text); } catch { data = null; }
		if (!validObject(data) || data.format !== "nodeseek-plus-plus" || data.schema !== 1 || !validObject(data.settings)) throw new Error("请选择 NodeSeek Max 或 NodeSeek++ 导出的配置文件（schema 1）");
		return normalizeSettings(features, data.settings);
	}
	function exportSettings(settings) {
		const safe = structuredClone(settings);
		for (const options of Object.values(safe)) for (const key of Object.keys(options)) if (/^(api[-_]?key|token|password|secret|access[-_]?token)$/i.test(key)) options[key] = "";
		return JSON.stringify({
			format: "nodeseek-plus-plus",
			schema: 1,
			settings: safe
		}, null, 2);
	}
	var SETTINGS_KEY = `nspp:settings:${location.hostname}`;
	var nsmaxActiveSettings = null;
	var nsmaxTriggerFlush = null;
	// Own the comment loader so the site and userscript cannot append the same page.
	if (/^\/post-\d+/.test(location.pathname)) try { localStorage.setItem("disableAutoLoad", "true"); } catch {}
	function loadSettings(features) {
		return normalizeSettings(features, GM_getValue$1(SETTINGS_KEY, {}));
	}
	function mergeSettings(previous, patch) {
		const next = { ...(validObject(previous) ? previous : {}) };
		for (const [id, options] of Object.entries(patch)) next[id] = { ...(validObject(next[id]) ? next[id] : {}), ...options };
		return next;
	}
	function saveSettings(features, settings, fields) {
		if (!hasStorage()) throw new Error("油猴存储未就绪，请重新安装脚本后刷新");
		const normalized = normalizeSettings(features, settings);
		// 普通操作仅保存用户明确修改的字段；导入和恢复默认未传 fields，按整份配置应用。
		const patch = fields ? Object.fromEntries(Object.entries(fields).filter(([id]) => Object.hasOwn(normalized, id)).map(([id, keys]) => [id, Object.fromEntries(keys.filter(key => Object.hasOwn(normalized[id], key)).map(key => [key, normalized[id][key]]))])) : normalized;
		const previous = GM_getValue$1(SETTINGS_KEY, {});
		const next = mergeSettings(previous, patch);
		// input / change 会对同一次编辑各保存一遍；值没变时不再写油猴存储、重新注册整个脚本。
		if (nsmaxPatchStorage) nsmaxPatchStorage(SETTINGS_KEY, patch);
		else if (JSON.stringify(previous) !== JSON.stringify(next)) GM_setValue$1(SETTINGS_KEY, next);
		if (nsmaxActiveSettings) {
			for (const [id, opts] of Object.entries(patch)) {
				if (nsmaxActiveSettings[id] && typeof opts === "object") {
					Object.assign(nsmaxActiveSettings[id], opts);
				}
			}
		}
		if (typeof nsmaxTriggerFlush === "function") nsmaxTriggerFlush();
	}
	// 一项文字设置在「现在存着的值」上改（2026-11-22）：备注、屏蔽词、屏蔽用户名单以前拿这一页打开时读到的整段文字改一行、
	// 再整段写回去，两个标签页各改一次，后写的那页把先写的冲掉（加的备注、屏蔽词不见了）。现在 edit 收到的是存储里最新的值，
	// 写入时在同源锁里重新读一遍再改（见 nsmaxInstallStorageQueue），返回这一页先用上的新值
	function nsmaxEditSetting(feature, key, edit) {
		if (!hasStorage()) throw new Error("油猴存储未就绪，请重新安装脚本后刷新");
		let value;
		const apply = (stored) => {
			const current = normalizeSettings([feature], { [feature.id]: validObject(stored) ? stored[feature.id] : void 0 })[feature.id];
			value = normalizeSettings([feature], { [feature.id]: { ...current, [key]: edit(current[key]) } })[feature.id][key];
			if (nsmaxActiveSettings?.[feature.id]) nsmaxActiveSettings[feature.id][key] = value;
			return mergeSettings(stored, { [feature.id]: { [key]: value } });
		};
		if (nsmaxEditStorage) nsmaxEditStorage(SETTINGS_KEY, apply);
		else {
			const previous = GM_getValue$1(SETTINGS_KEY, {});
			const next = apply(previous);
			if (JSON.stringify(previous) !== JSON.stringify(next)) GM_setValue$1(SETTINGS_KEY, next);
		}
		if (typeof nsmaxTriggerFlush === "function") nsmaxTriggerFlush();
		return value;
	}
	// 名单类设置：这一页看到的是 before，改成了 after；把增删的那几行套到存储里现在的名单上（别的标签页加的行留着）
	function nsmaxApplyLineEdits(stored, before, after) {
		const removed = new Set(before.filter((line) => !after.includes(line)));
		const result = stored.filter((line) => !removed.has(line));
		for (const line of after) if (!before.includes(line) && !result.includes(line)) result.push(line);
		return result;
	}
	function clearCaches() {
		if (!hasStorage()) throw new Error("油猴存储未就绪，请重新安装脚本后刷新");
		for (const [id, matches] of [
			["hot-rankings", (key) => key.startsWith("snapshot:")],
			["user-level", (key) => key === "profiles"],
			["notification-categories", (key) => key.startsWith("counts:")]
		]) {
			// 缓存在 localStorage 里（旧版本留在油猴存储里的也一起清）
			const { key, gm, local } = nsmaxReadFeatureState(id);
			const keep = (state) => Object.fromEntries(Object.entries(state).filter(([name]) => !matches(name)));
			if (Object.keys(local).some(matches)) nsmaxLocalWrite(key, keep(local));
			if (Object.keys(gm).some(matches)) GM_setValue$1(key, keep(gm));
		}
		// 只清可重新下载或重新统计的数据，不碰设置、备注、最近浏览、看过的帖子、我的回复、草稿和限流冷却。
		const exact = new Set(["nsmax:members", "nsmax:image-sizes", "nsmax:telegram", "nsmax:reply-counts", "nsmax:prefetched", "nsmax:prefetch-stats", "nsmax:lottery-results", "nsmax:header-cats", "nsmax:menus-wait", "nsmax:per-page"]);
		for (const storage of [localStorage, sessionStorage]) {
			const keys = Array.from({length: storage.length}, (_, i) => storage.key(i));
			for (const key of keys) if (exact.has(key) || key?.startsWith("nsmax:person:") || key?.startsWith("nsmax:font:")) storage.removeItem(key);
		}
		for (const font of NSMAX_WEB_FONTS) {
			const key = `nsmax:font:${font.sha256.slice(0, 16)}`;
			if (GM_getValue$1(key, "")) GM_setValue$1(key, "");
		}
	}
	// 写给人看的失败原因：浏览器自己的英文报错（Failed to fetch、Load failed、signal timed out，
	// 站点返回网页时 res.json() 的 Unexpected token '<'……）换成中文；本来就是中文的（站点给的 message、脚本自己的提示）照用
	function nsmaxErrorText(error, fallback = "请稍后再试") {
		const message = String(error?.message || "");
		if (error?.name === "TimeoutError") return "请求超时，请稍后重试";
		if (error?.name === "TypeError" && /fetch|load failed|network/i.test(message)) return "网络连接失败，请检查网络后重试";
		if (error?.name === "SyntaxError") return "站点返回的不是数据，可能要重新登录或完成站点验证";
		return /[\u4e00-\u9fff]/.test(message) ? message : fallback;
	}
	// 运行中出错的位置与信息（最多 20 种），写进诊断信息，方便定位真实站点上才出现的问题。
	// 页面每变一次整理就再跑一遍，同一处同一个错会反复出现：只记一条、后面带次数（2026-12-02：以前前 20 次全是同一句，后面的错记不进来）
	var nsmaxErrors = [];
	var nsmaxErrorSlots = new Map();
	function nsmaxRecordError(where, error) {
		const line = `${where}: ${error instanceof Error ? error.message : String(error)}`;
		const slot = nsmaxErrorSlots.get(line);
		if (slot) {
			slot.count++;
			nsmaxErrors[slot.index] = `${line}（${slot.count} 次）`;
		} else if (nsmaxErrors.length < 20) {
			nsmaxErrorSlots.set(line, { index: nsmaxErrors.length, count: 1 });
			nsmaxErrors.push(line);
		}
	}
	// 整理页面的一步：出错时记下来（诊断信息里能看到是哪一步），不往外抛，后面的步骤照常做。
	// 2026-12-02 以前一轮整理里三十几步排在一个 try 里，真站上哪一步碰到没见过的结构一出错，后面的全都跳过，页面只整理了一半。
	// 异步的一步（如 nsmaxLotteryView）后面出的错也记下来（以前没人接，只在控制台留一句 Uncaught (in promise)）
	function nsmaxTry(where, step) {
		try {
			const result = step();
			if (typeof result?.catch === "function") result.catch((error) => nsmaxRecordError(where, error));
			return result;
		} catch (error) {
			nsmaxRecordError(where, error);
		}
	}
	function nsmaxSyncToolsVisible(tools = document.getElementById("nspp-tools")) {
		if (!tools) return;
		const has = !!tools.querySelector("button:not([hidden])");
		if (tools.hasAttribute("data-nsmax-has-tools") !== has) tools.toggleAttribute("data-nsmax-has-tools", has);
	}
