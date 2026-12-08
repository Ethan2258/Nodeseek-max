/* ========================================================================
 * Part 2 · 论坛增强（基于 NodeSeek++ 26.1030.1015，GPL-3.0-only；摸鱼模式、一键分享等未合入）
 * 仅在 www.nodeseek.com / www.deepflood.com 运行；其余匹配站点只执行 Part 1。
 * ===================================================================== */
(async function() {
	"use strict";
	if (nsmaxRedirecting || !/^www\.(nodeseek|deepflood)\.com$/.test(location.hostname)) return;
	// 站点直接返回 JSON 的地址（没登录打开发帖页时是 {"message":"USER NOT FOUND"}，浏览器按 JSON 显示）不是论坛页面：不套主题、不加按钮
	// 不存在的帖子 / 已删除的页面，站点直接回 text/plain 的「not found」：继续跑完文件里的定义（主题样式要到文件后面才编译好），
	// 最后在启动入口把整页换成出错卡片；其它非 HTML 地址（JSON 接口等）照旧直接退出
	var nsmaxPlainErrorPage = false;
	if (!/html/i.test(document.contentType || "text/html")) {
		if (!/^text\/plain/i.test(document.contentType || "")) return;
		nsmaxPlainErrorPage = true;
	}
	var NSMAX_VERSION = "1.9.105";
	// 合并几个中止信号 / 定时中止（2026-11-07）：AbortSignal.any 要 Safari 17.4、Chrome 116、Firefox 124 起才有，
	// 更老的 iPhone 上每个请求都直接报错（热榜、预览、私信全取不到）。有原生的就用原生的，没有就自己接一下
	var nsmaxSignalAny = typeof AbortSignal.any === "function" ? (signals) => AbortSignal.any(signals) : (signals) => {
		const controller = new AbortController();
		for (const signal of signals) {
			if (signal.aborted) {
				controller.abort(signal.reason);
				break;
			}
			signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true, signal: controller.signal });
		}
		return controller.signal;
	};
	var nsmaxSignalTimeout = typeof AbortSignal.timeout === "function" ? (ms) => AbortSignal.timeout(ms) : (ms) => {
		const controller = new AbortController();
		setTimeout(() => controller.abort(new DOMException("signal timed out", "TimeoutError")), ms);
		return controller.signal;
	};
	// 脚本自己发的读取请求（GET）都走这里（2026-11-20）：离页（pagehide）时还没回来的一律取消。
	// 页面带着没回来的请求进往返缓存（bfcache），响应一到 Chrome 就把这页赶出去（Circumstantial: IgnoreEventAndEvict），
	// 后退变成整页重新加载。最常见的是列表里停在标题上 0.3 秒（卡片预览开始取正文）就点开、停在名字上（资料卡）就点进主页：
	// 4 倍降速实测从列表点帖子再后退，以前每次都整页重载（约 0.8 秒、还要再跑一遍脚本），现在从缓存瞬间回来。
	// 被取消的请求照常走各自的失败分支（缓存里删掉、下次用到再取）；提交类请求（POST 等）不取消
	var nsmaxLeaveController = null;
	// 离页了几次、页面现在是不是正藏着（进了往返缓存还没回来）：request 用它认出「是离页时被取消的」，等页面回来再发一次
	var nsmaxLeaves = 0;
	var nsmaxPageHidden = false;
	function nsmaxPageBack() {
		return nsmaxPageHidden ? new Promise((resolve) => window.addEventListener("pageshow", resolve, { once: true })) : Promise.resolve();
	}
	function nsmaxFetch(input, init = {}) {
		const method = String(init.method || "GET").toUpperCase();
		if (method !== "GET" && method !== "HEAD" || typeof AbortController !== "function") return fetch(input, init);
		if (!nsmaxLeaveController) {
			if (!nsmaxFetch.bound) {
				nsmaxFetch.bound = true;
				window.addEventListener("pagehide", () => {
					nsmaxLeaves++;
					nsmaxPageHidden = true;
					const controller = nsmaxLeaveController;
					nsmaxLeaveController = null;
					try { controller?.abort(new DOMException("page hidden", "AbortError")); } catch {}
				});
				window.addEventListener("pageshow", () => { nsmaxPageHidden = false; });
			}
			nsmaxLeaveController = new AbortController();
		}
		const leave = nsmaxLeaveController.signal;
		return fetch(input, { ...init, signal: init.signal ? nsmaxSignalAny([init.signal, leave]) : leave });
	}
	var NSMAX_BOOT_REGIONS = Object.freeze(["header", "left", "right"]);
	var s = new Set();
	// document-start 时 <html> 可能尚未创建：样式与根属性等到根元素出现后立即挂上（仍早于首帧渲染）。
	function whenRoot(callback) {
		if (document.documentElement) {
			callback(document.documentElement);
			return;
		}
		const observer = new MutationObserver(() => {
			if (!document.documentElement) return;
			observer.disconnect();
			callback(document.documentElement);
		});
		observer.observe(document, { childList: true });
	}
	var _css = (t, compiled = false) => {
		if (/^\.nspp-(?:messages|message-editor|user-hover|user-badges|floating-reply|footprints|history|monitor)/.test(t)) return;
		if (s.has(t)) return;
		s.add(t);
		whenRoot(() => {
			let element;
			const started = nsmaxBootCost?.on ? performance.now() : 0;
			if (typeof GM_addStyle === "function") element = GM_addStyle(t);
			else (element = (document.head || document.documentElement).appendChild(document.createElement("style"))).append(t);
			if (t === nsmaxThemeCss.cache) nsmaxThemeCss.element = element;
			if (started) {
				nsmaxBootCost.css += performance.now() - started;
				nsmaxBootCost.cssCalls++;
			}
			try {
				// 整理只针对 :is(…)：样式里根本没有的就不逐条读规则了（读每条规则的选择器本身就不便宜）
				if (!compiled && element?.sheet && t.includes(":is(")) nsmaxOptimizeRules(element.sheet.cssRules);
			} catch {}
		});
	};
	// 样式匹配提速：浏览器按选择器最右边那一段的类名 / 属性 / 标签把规则分桶，只拿同桶的规则去试每个元素；
	// 最右边是 :is(A, B, …) 的规则进不了任何桶，页面上每个元素、每次重算样式都要试一遍（实测占样式匹配时间的六成）。
	// 这里把这类规则拆成 A、B… 各自一条（各选项特异度相同、:is 前面是 html 开头的前缀或选项本身不含组合符时直接拆；
	// 否则拆成 :where(A) 加特异度垫片，见 nsmaxExpandSelector），浏览器就能分桶。规则内容和层叠结果都不变。
	// 实测（真实首页约 3000 个元素）：300 条最右边是多参数 :is() 的规则让每次整页重算样式多出约 80ms，拆开后几乎为 0。
	function nsmaxSplitTop(text, separator) {
		const parts = [];
		let depth = 0;
		let quote = "";
		let start = 0;
		for (let i = 0; i < text.length; i++) {
			const c = text[i];
			if (quote) {
				if (c === "\\") i++;
				else if (c === quote) quote = "";
			} else if (c === "\"" || c === "'") quote = c;
			else if (c === "\\") i++;
			else if (c === "(" || c === "[") depth++;
			else if (c === ")" || c === "]") depth--;
			else if (depth === 0 && separator(c, i)) {
				parts.push(text.slice(start, i));
				start = i + 1;
			}
		}
		parts.push(text.slice(start));
		return parts;
	}
	// 选择器的特异度 [id, 类 / 属性 / 伪类, 标签 / 伪元素]，按 Selectors 4 的规则（:is / :not / :has 取参数里最大的，:where 为 0）。
	function nsmaxSpecificity(selector) {
		const total = [0, 0, 0];
		const max = (list) => nsmaxSplitTop(list, (c) => c === ",").map(nsmaxSpecificity).reduce((a, b) => a[0] !== b[0] ? a[0] > b[0] ? a : b : a[1] !== b[1] ? a[1] > b[1] ? a : b : a[2] >= b[2] ? a : b, [0, 0, 0]);
		const add = (value) => {
			for (let i = 0; i < 3; i++) total[i] += value[i];
		};
		let i = 0;
		let compoundStart = true;
		while (i < selector.length) {
			const c = selector[i];
			if (" >+~".includes(c)) {
				compoundStart = true;
				i++;
				continue;
			}
			if (c === "#") {
				total[0]++;
				i++;
				while (i < selector.length && /[\w\-\\]/.test(selector[i])) i += selector[i] === "\\" ? 2 : 1;
			} else if (c === ".") {
				total[1]++;
				i++;
				while (i < selector.length && /[\w\-\\]/.test(selector[i])) i += selector[i] === "\\" ? 2 : 1;
			} else if (c === "[") {
				total[1]++;
				let quote = "";
				for (i++; i < selector.length; i++) {
					const ch = selector[i];
					if (quote) {
						if (ch === "\\") i++;
						else if (ch === quote) quote = "";
					} else if (ch === "\"" || ch === "'") quote = ch;
					else if (ch === "]") break;
				}
				i++;
			} else if (c === ":") {
				const element = selector[i + 1] === ":";
				let j = i + (element ? 2 : 1);
				while (j < selector.length && /[\w-]/.test(selector[j])) j++;
				const name = selector.slice(i + (element ? 2 : 1), j).toLowerCase();
				let inner = null;
				if (selector[j] === "(") {
					let depth = 0;
					let k = j;
					for (; k < selector.length; k++) {
						if (selector[k] === "(") depth++;
						else if (selector[k] === ")" && --depth === 0) break;
					}
					inner = selector.slice(j + 1, k);
					j = k + 1;
				}
				if (element || ["before", "after", "first-line", "first-letter"].includes(name)) total[2]++;
				else if (name === "where") {} else if (["is", "not", "has", "matches", "-webkit-any"].includes(name)) add(max(inner || ""));
				else total[1]++;
				i = j;
			} else if (c === "*") i++;
			else if (compoundStart && /[\w-]/.test(c)) {
				total[2]++;
				while (i < selector.length && /[\w\-\\]/.test(selector[i])) i += selector[i] === "\\" ? 2 : 1;
			} else i++;
			compoundStart = false;
		}
		return total;
	}
	// 去掉圆括号里的内容，只看顶层（判断一段选择器在括号外有没有类名、ID、属性）。
	function nsmaxStripParens(text) {
		let depth = 0;
		let out = "";
		for (const c of text) {
			if (c === "(") depth++;
			else if (c === ")") depth--;
			else if (!depth) out += c;
		}
		return out;
	}
	// 只管特异度的垫片：:is(标签#….…, *) 因为带 * 什么元素都匹配，特异度取参数里最大的，正好等于 [id, 类, 标签]。
	function nsmaxSpecificityPad([ids, classes, types]) {
		if (!ids && !classes && !types) return "";
		let pad = `:is(${types ? "nsmax-s" : ""}${"#nsmax-s".repeat(ids)}${".nsmax-s".repeat(classes)}, *)`;
		for (let i = 1; i < types; i++) pad += ":is(nsmax-s, *)";
		return pad;
	}
	function nsmaxExpandSelector(selector) {
		// 最右边一段：最后一个顶层组合符之后（CSSOM 序列化后组合符两边都有空格）。
		let cut = -1;
		nsmaxSplitTop(selector, (c, i) => {
			if (" >+~".includes(c)) cut = i;
			return false;
		});
		const prefix = selector.slice(0, cut + 1);
		const last = selector.slice(cut + 1);
		if (!last.startsWith(":is(")) return null;
		let depth = 0;
		let close = -1;
		for (let i = 3; i < last.length; i++) {
			if (last[i] === "(") depth++;
			else if (last[i] === ")" && --depth === 0) {
				close = i;
				break;
			}
		}
		if (close < 0) return null;
		const rest = last.slice(close + 1);
		// :is(…) 后面还跟着类名 / ID / 属性：这一段已经能分桶，不用拆。
		if (/[.#[]/.test(nsmaxStripParens(rest))) return null;
		// 选项自己最右边也是 :is(…)（嵌套）时先拆开选项：拆出来的每一项特异度都和原选项相同。
		const args = nsmaxSplitTop(last.slice(4, close), (c) => c === ",").map((arg) => arg.trim()).flatMap((arg) => arg && nsmaxExpandSelector(arg) || [arg]);
		if (args.length < 2 || args.some((arg) => !arg || arg.includes("&"))) return null;
		const specs = args.map((arg) => nsmaxSpecificity(arg));
		const complex = args.some((arg) => nsmaxSplitTop(arg, (c) => " >+~".includes(c)).length > 1);
		// 选项里带组合符时，只有前缀是「html… 加后代空格」才能直接拼接（html 是所有元素的祖先）。
		// 以组合符开头的选项（:is(> div)）本来就是无效的、被浏览器忽略，拼接后反而会生效，只能走下面的 :where。
		const rootPrefix = /^html(?=[\[:.#]|\s)/.test(prefix) && prefix.endsWith(" ") && nsmaxSplitTop(prefix.trim(), (c) => " >+~".includes(c)).length === 1;
		if (new Set(specs.map(String)).size === 1 && (!complex || rootPrefix) && !args.some((arg) => /^[>+~]/.test(arg))) return args.map((arg) => `${prefix}${arg}${rest}`);
		// 各选项特异度不同（如 :is(svg, .nsmax-icon)），或带组合符而前缀不是 html：每个选项包进 :where()（匹配范围不变，
		// 特异度归零；浏览器能按 :where 里那一项分桶），后面接一个垫片补回原来 :is() 的特异度（参数里最大的那个）。
		const max = specs.reduce((a, b) => a[0] !== b[0] ? a[0] > b[0] ? a : b : a[1] !== b[1] ? a[1] > b[1] ? a : b : a[2] >= b[2] ? a : b);
		const pad = nsmaxSpecificityPad(max);
		return args.map((arg) => `${prefix}:where(${arg})${pad}${rest}`);
	}
	function nsmaxOptimizeRules(rules) {
		if (globalThis.__nsmaxNoCssOptimize) return;
		for (const rule of rules) {
			if (rule.cssRules && !rule.selectorText) {
				nsmaxOptimizeRules(rule.cssRules);
				continue;
			}
			const text = rule.selectorText;
			if (!text || !text.includes(":is(")) continue;
			let changed = false;
			const parts = nsmaxSplitTop(text, (c) => c === ",").flatMap((part) => {
				const expanded = nsmaxExpandSelector(part.trim());
				if (!expanded) return [part.trim()];
				changed = true;
				return expanded;
			});
			if (changed) rule.selectorText = parts.join(", ");
		}
	}
