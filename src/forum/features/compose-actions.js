	function currentUser() {
		return unsafeWindow$1.__config__?.user;
	}
	function button$2(label, fn, ctx) {
		const el = document.createElement("button");
		el.type = "button";
		el.textContent = label;
		el.addEventListener("click", fn, { signal: ctx.signal });
		return el;
	}
	// ---------- 编辑增强（2026-10-23）：回复框、发帖 / 编辑正文 ----------
	// 改字一律走 execCommand("insertText")：浏览器当成一次输入，Ctrl+Z 能撤回，站点的输入框（Vue）也收得到 input 事件；
	// 浏览器不支持时退回 setRangeText + 手动发 input 事件
	function nsmaxInsertText(ta, text) {
		ta.focus();
		let done = false;
		try {
			done = text ? document.execCommand("insertText", false, text) : ta.selectionStart === ta.selectionEnd || document.execCommand("delete");
		} catch {}
		if (!done) {
			ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, "end");
			ta.dispatchEvent(new Event("input", { bubbles: true }));
		}
	}
	// 加粗、斜体、行内代码：两头加标记；已经包着的再按一次去掉（选中的字两边、或选中的字本身两头带着标记都算）
	function nsmaxToggleWrap(ta, mark, placeholder) {
		const value = ta.value, start = ta.selectionStart, end = ta.selectionEnd;
		const selected = value.slice(start, end);
		// 斜体 * 和加粗 ** 共用星号：紧挨着的是 ** 时不当成斜体标记
		const single = (index) => mark !== "*" || (value[index] === "*" && value[index - 1] !== "*" && value[index + 1] !== "*");
		if (value.slice(start - mark.length, start) === mark && value.slice(end, end + mark.length) === mark && single(start - 1) && single(end)) {
			ta.setSelectionRange(start - mark.length, end + mark.length);
			nsmaxInsertText(ta, selected);
			ta.setSelectionRange(start - mark.length, end - mark.length);
			return;
		}
		if (selected.length > mark.length * 2 && selected.startsWith(mark) && selected.endsWith(mark) && !(mark === "*" && (selected.startsWith("**") || selected.endsWith("**")))) {
			const inner = selected.slice(mark.length, -mark.length);
			nsmaxInsertText(ta, inner);
			ta.setSelectionRange(start, start + inner.length);
			return;
		}
		const inner = selected || placeholder;
		nsmaxInsertText(ta, mark + inner + mark);
		ta.setSelectionRange(start + mark.length, start + mark.length + inner.length);
	}
	// 链接：选中的是网址 → [链接](网址)，选中「链接」两个字方便改；选中的是文字 → [文字](https://)，选中 https:// 直接粘贴网址
	function nsmaxInsertLink(ta) {
		const start = ta.selectionStart, end = ta.selectionEnd, selected = ta.value.slice(start, end);
		if (/^https?:\/\/\S+$/.test(selected.trim())) {
			nsmaxInsertText(ta, `[链接](${selected.trim()})`);
			ta.setSelectionRange(start + 1, start + 3);
			return;
		}
		const text = selected.replace(/\n+/g, " ") || "链接文字";
		nsmaxInsertText(ta, `[${text}](https://)`);
		const url = start + text.length + 3;
		ta.setSelectionRange(url, url + 8);
	}
	// 代码：选了多行 → ``` 代码块；一行以内 → `行内代码`
	function nsmaxInsertCode(ta) {
		const start = ta.selectionStart, end = ta.selectionEnd, selected = ta.value.slice(start, end);
		if (!selected.includes("\n")) return nsmaxToggleWrap(ta, "`", "代码");
		const lead = start > 0 && ta.value[start - 1] !== "\n" ? "\n" : "";
		nsmaxInsertText(ta, `${lead}\`\`\`\n${selected.replace(/\n$/, "")}\n\`\`\`\n`);
	}
	// 引用、列表、标题：选中的每一行都加上前缀（再按一次去掉）；有序列表每行编号递增
	function nsmaxPrefixLines(ta, prefix) {
		const value = ta.value;
		const from = value.lastIndexOf("\n", ta.selectionStart - 1) + 1;
		let to = value.indexOf("\n", ta.selectionEnd > ta.selectionStart && value[ta.selectionEnd - 1] === "\n" ? ta.selectionEnd - 1 : ta.selectionEnd);
		if (to < 0) to = value.length;
		const lines = value.slice(from, to).split("\n");
		const ordered = prefix === "1. ";
		const pattern = ordered ? /^\d+[.)]\s/ : new RegExp("^" + prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
		const remove = lines.every((line) => !line.trim() || pattern.test(line));
		let n = 0;
		const next = lines.map((line) => {
			if (remove) return line.replace(pattern, "");
			if (!line.trim() && lines.length > 1) return line;
			return (ordered ? `${++n}. ` : prefix) + line;
		}).join("\n");
		ta.setSelectionRange(from, to);
		nsmaxInsertText(ta, next);
		ta.setSelectionRange(from, from + next.length);
	}
	var NSMAX_LIST_LINE = /^(\s*)(?:([-*+])|(\d+)([.)]))\s+(\[[ xX]\]\s+)?/;
	var NSMAX_QUOTE_LINE = /^(\s*(?:>\s?)+)/;
	// 光标在不在 ``` 代码块里（代码块里回车、Tab 照常，不续列表）
	function nsmaxInCodeFence(value, pos) {
		return ((value.slice(0, pos).match(/^\s*```/gm) || []).length % 2) === 1;
	}
	// 列表、引用里回车：下一行自动带上同样的符号（有序列表编号 +1，任务列表换成空框）；只有符号的空行回车 → 结束列表 / 引用
	function nsmaxSmartEnter(ta, event) {
		if (ta.selectionStart !== ta.selectionEnd) return false;
		const value = ta.value, pos = ta.selectionStart;
		if (nsmaxInCodeFence(value, pos)) return false;
		const lineStart = value.lastIndexOf("\n", pos - 1) + 1;
		let lineEnd = value.indexOf("\n", pos);
		if (lineEnd < 0) lineEnd = value.length;
		const before = value.slice(lineStart, pos);
		let prefix = "";
		let match = before.match(NSMAX_LIST_LINE);
		if (match) {
			const [whole, indent, bullet, number, separator, task] = match;
			if (!value.slice(lineStart, lineEnd).slice(whole.length).trim()) {
				event.preventDefault();
				ta.setSelectionRange(lineStart, lineEnd);
				nsmaxInsertText(ta, "");
				return true;
			}
			prefix = indent + (bullet || `${Number(number) + 1}${separator}`) + " " + (task ? "[ ] " : "");
		} else if ((match = before.match(NSMAX_QUOTE_LINE))) {
			if (!value.slice(lineStart, lineEnd).slice(match[1].length).trim()) {
				event.preventDefault();
				ta.setSelectionRange(lineStart, lineEnd);
				nsmaxInsertText(ta, "");
				return true;
			}
			prefix = match[1].endsWith(" ") ? match[1] : match[1] + " ";
		} else return false;
		event.preventDefault();
		nsmaxInsertText(ta, "\n" + prefix);
		return true;
	}
	// 列表行里 Tab / Shift+Tab：整行缩进 / 取消缩进两格（不是列表行时 Tab 照常跳到下一个按钮）
	function nsmaxListIndent(ta, event) {
		const value = ta.value, pos = ta.selectionStart;
		if (nsmaxInCodeFence(value, pos)) return false;
		const lineStart = value.lastIndexOf("\n", pos - 1) + 1;
		let lineEnd = value.indexOf("\n", pos);
		if (lineEnd < 0) lineEnd = value.length;
		const line = value.slice(lineStart, lineEnd);
		if (!NSMAX_LIST_LINE.test(line)) return false;
		event.preventDefault();
		const start = ta.selectionStart, end = ta.selectionEnd;
		if (event.shiftKey) {
			const remove = line.match(/^ {1,2}/)?.[0].length || 0;
			if (!remove) return true;
			ta.setSelectionRange(lineStart, lineStart + remove);
			nsmaxInsertText(ta, "");
			ta.setSelectionRange(Math.max(lineStart, start - remove), Math.max(lineStart, end - remove));
		} else {
			ta.setSelectionRange(lineStart, lineStart);
			nsmaxInsertText(ta, "  ");
			ta.setSelectionRange(start + 2, end + 2);
		}
		return true;
	}
	// 光标在纯文本框里的屏幕位置（镜像一份同样排版的 div 量出来），@ 提示框放在光标下面
	function nsmaxCaretPoint(ta) {
		const style = getComputedStyle(ta);
		const mirror = document.createElement("div");
		mirror.className = "nsmax-caret-mirror";
		for (const name of ["boxSizing", "width", "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "wordSpacing", "textIndent", "textTransform", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "borderTopStyle", "borderRightStyle", "borderBottomStyle", "borderLeftStyle", "tabSize"]) mirror.style[name] = style[name];
		mirror.style.position = "absolute";
		mirror.style.visibility = "hidden";
		mirror.style.top = "0";
		mirror.style.left = "-9999px";
		mirror.style.whiteSpace = "pre-wrap";
		mirror.style.overflowWrap = "break-word";
		mirror.style.overflow = "hidden";
		mirror.textContent = ta.value.slice(0, ta.selectionStart);
		const marker = document.createElement("span");
		marker.textContent = "​";
		mirror.append(marker);
		document.body.append(mirror);
		const box = ta.getBoundingClientRect();
		const left = box.left + (parseFloat(style.borderLeftWidth) || 0) + marker.offsetLeft - ta.scrollLeft;
		const top = box.top + (parseFloat(style.borderTopWidth) || 0) + marker.offsetTop - ta.scrollTop;
		const line = parseFloat(style.lineHeight) || (parseFloat(style.fontSize) || 15) * 1.6;
		mirror.remove();
		return { left, top, bottom: top + line };
	}
	// @ 提示的候选人：这一页出现过的名字（楼主排第一，其余按楼层从新到旧），不含自己
	function nsmaxMentionNames() {
		const config = unsafeWindow$1.__config__ || {};
		const me = String(config.user?.member_name || "");
		const people = new Map();
		const add = (name, uid, order) => {
			name = String(name || "").trim();
			if (!name || name === me || name.length > 24) return;
			const old = people.get(name);
			if (!old || order > old.order) people.set(name, { name, uid: uid ? String(uid) : old?.uid || "", order });
		};
		const comments = Array.isArray(config.postData?.comments) ? config.postData.comments : [];
		for (const comment of comments) add(comment?.poster?.name, comment?.poster?.uid, Number(comment?.floorIndex) || 0);
		for (const item of document.querySelectorAll("#nsk-body-left .content-item[id]")) {
			const link = item.querySelector(":scope > .nsk-content-meta-info .author-info a[href*='/space/']");
			if (link) add(link.textContent, link.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1], Number(item.id) || 0);
		}
		const op = comments.find((comment) => Number(comment?.floorIndex) === 0)?.poster?.name || document.querySelector("#nsk-body-left .nsk-post .author-info a[href*='/space/']")?.textContent.trim();
		return [...people.values()].sort((a, b) => (b.name === op) - (a.name === op) || b.order - a.order);
	}
	// 站点说「今天签过了」（2026-12-25 真站：HTTP 500 {"success":false,"message":"今天已完成签到，请勿重复操作"}）
	function nsmaxSignedMessage(message) {
		return /已经?(?:完成)?签[到过]|重复签到/.test(String(message || ""));
	}
	var actionFeatures = [
		{
			id: "attendance",
			title: "签到",
			description: "每天签一次，站点回了结果（成功或今天已签过）就记下并隐藏按钮；没连上或被限流时按钮留着，自动签到 10 分钟后再试。按账户分开记。",
			group: "操作辅助",
			defaults: {
				enabled: true,
				automatic: true,
				mode: "fixed"
			},
			fields: {
				automatic: {
					label: "每天自动签到",
					type: "boolean"
				},
				mode: {
					label: "奖励方式",
					type: "select",
					options: [{
						label: "固定",
						value: "fixed"
					}, {
						label: "随机",
						value: "random"
					}]
				}
			},
			mount(ctx) {
				const initialize = () => {
					const user = currentUser();
					const memberId = user?.member_id || (document.cookie.match(/(?:^|;\s*)member_id=(\d+)/)?.[1]) || document.querySelector('.user-card a[href^="/space/"]')?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1] || document.querySelector('header a[href^="/space/"]')?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1];
					if (!memberId) return;
					const key = `day:${memberId}`;
					// 北京时间的日期 YYYY-MM-DD（UTC+8，没有夏令时）。不用带时区的 Intl.DateTimeFormat：第一次创建要加载时区数据，
					// 每次打开页面都在挂载阶段卡三十毫秒左右
					const day = (at = Date.now()) => new Date(at + 8 * 36e5).toISOString().slice(0, 10);
					const control = button$2("签到", () => {
						run(true);
					}, ctx);
					control.className = "nspp-action nspp-tool-icon";
					const renderControl = (label = "签到") => {
						control.replaceChildren(toolIcon("attendance"));
						control.title = label;
						control.setAttribute("aria-label", label);
					};
					renderControl();
					(document.querySelector("#nspp-tools") || document.body).append(control);
					nsmaxSyncToolsVisible();
					const initialDay = day();
					let animation;
					const known = () => ctx.get(key) === day();
					const signedText = (root) => Array.from(root.querySelectorAll(".user-card, .user-panel, #attendance, .attendance, a[href=\"/board\"], button, [role=\"status\"]")).some((el) => !el.closest("#nspp-tools, .post-content, .comment-content, .markdown-body") && /^(?:[✓✔]\s*)?(?:(?:今日|今天)已(?:完成)?签到|已签到|(?:今日|今天)?签到已完成)(?:[！!。]|\s|$)/.test(el.textContent?.trim() || ""));
					const sync = () => {
						if (day() === initialDay && !known() && signedText(document)) ctx.set(key, day());
						const signed = known();
						// 页面每次变动都会跑到这里（ctx.watch）：没变就不写
						if (animation?.playState !== "running" && control.hidden !== signed) {
							control.hidden = signed;
							nsmaxSyncToolsVisible();
						}
					};
					sync();
					// 上次没签成（网络出错、站点限流）：{ at: 什么时候, told: 哪天提示过 }。自动签到隔 10 分钟再试、一天只提示一次，手动点按钮随时可以。
					// 存在本机、各标签页共用（2026-12-25：以前只记在这一页里，一刷新就忘，每刷新一次再发一次、再弹一次）
					const failedKey = `failed:${memberId}`;
					const failure = () => {
						const saved = ctx.get(failedKey);
						// 时间在以后的（改过系统时间）不算数，免得一直不再试
						return { at: saved?.at <= Date.now() ? saved.at : 0, told: saved?.told };
					};
					// 离开这一页（进往返缓存）几次：签到请求被离页打断的不算没签成
					let leaves = 0;
					window.addEventListener("pagehide", () => { leaves++; }, { signal: ctx.signal });
					const tick = () => {
						sync();
						if (ctx.get("automatic") && !known() && !document.hidden && !control.disabled && Date.now() - failure().at > 10 * 60e3) run();
					};
					window.addEventListener("focus", tick, { signal: ctx.signal });
					document.addEventListener("visibilitychange", tick, { signal: ctx.signal });
					const rollover = setInterval(tick, 6e4);
					// 动画用浏览器自带的 Web Animations（2026-10-23：以前为这两个小动画打包了整个 GSAP，三千多行，每次打开页面都要编译、初始化）
					const complete = (fresh) => {
						animation?.cancel();
						if (!fresh || matchMedia("(prefers-reduced-motion: reduce)").matches) {
							control.hidden = true;
							nsmaxSyncToolsVisible();
							return;
						}
						renderControl("已签到");
						// 弹一下（0.9 → 1.06 → 1），停 0.45 秒，再往上 8px 淡出
						animation = control.animate([
							{ transform: "translateY(0) scale(0.9)", opacity: 1, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
							{ transform: "translateY(0) scale(1.06)", opacity: 1, offset: 0.18 / 1.03 },
							{ transform: "translateY(0) scale(1)", opacity: 1, offset: 0.33 / 1.03 },
							{ transform: "translateY(0) scale(1)", opacity: 1, offset: 0.78 / 1.03, easing: "cubic-bezier(0.55, 0.085, 0.68, 0.53)" },
							{ transform: "translateY(-8px) scale(1)", opacity: 0 }
						], { duration: 1030, fill: "forwards" });
						animation.onfinish = () => {
							control.hidden = true;
							nsmaxSyncToolsVisible();
							animation.cancel();
						};
					};
					// 签到榜上自己的记录（record）是哪天签的；是别的账号的（别的标签页换了账号）返回「别的账号」；没有记录、没查到时返回空串。限流冷却中不查
					const boardDay = async () => {
						if (nsmaxLocalGet(COOLDOWN_KEY(), 0) > Date.now()) return "";
						try {
							const row = (await ctx.request("/api/attendance/board?page=1"))?.record;
							const at = Date.parse(row?.created_at);
							if (!Number.isFinite(at)) return "";
							return row.member_id === void 0 || String(row.member_id) === String(memberId) ? day(at) : "别的账号";
						} catch {
							return "";
						}
					};
					async function run(manual = false) {
						if (control.disabled || ctx.signal.aborted) return;
						if (known()) {
							complete(false);
							return;
						}
						animation?.cancel();
						if (!matchMedia("(prefers-reduced-motion: reduce)").matches) control.animate([{ transform: "scale(0.94)" }, { transform: "scale(1)" }], { duration: 200, easing: "cubic-bezier(0.25, 0.46, 0.45, 0.94)" });
						control.disabled = true;
						renderControl("签到中…");
						control.setAttribute("aria-busy", "true");
						const requestDay = day();
						const leftBefore = leaves;
						const record = (signedDay, fresh) => {
							ctx.set(key, signedDay);
							if (known()) complete(fresh);
							else sync();
						};
						try {
							// 用上面认出来的 memberId：页面没有 __config__.user（只能从 Cookie / 资料卡链接认人）时，
							// 以前这里读 user.member_id 直接报错，被下面的 catch 当成「签到失败」记成今天已签，其实一次都没签
							const ran = await withTabLock(`attendance:${memberId}`, 1e4, async () => {
								if (ctx.signal.aborted) return;
								if (known()) {
									complete(false);
									return;
								}
								let result, refused;
								try {
									result = await ctx.request(`/api/attendance?random=${ctx.get("mode") === "random"}`, { method: "POST" });
								} catch (error) {
									refused = error;
									result = error?.body;
								}
								if (ctx.signal.aborted) return;
								// 2026-12-25：今天签过的，站点回 HTTP 500 加一句「今天已完成签到」。以前按状态码猜（4xx 算签过、5xx 算没签成），
								// 正好猜反，天天刷新天天弹「签到没成功」。现在看站点说的话，没说清楚的查签到榜
								const already = !result?.success && nsmaxSignedMessage(result?.message);
								if (!result?.success && !already) {
									const listed = leaves === leftBefore ? await boardDay() : "";
									if (ctx.signal.aborted) return;
									if (listed !== day()) throw refused || new Error("站点没有签到成功");
									record(listed, false);
									if (manual) ctx.notify("今天已经签到过了");
									return;
								}
								record(requestDay, !already);
								if (already && manual) ctx.notify("今天已经签到过了");
								else if (!already) ctx.notify(result.message || (Number.isFinite(Number(result.gain)) && result.gain !== null && result.gain !== "" ? `签到成功，获得 ${result.gain} 个鸡腿` : "签到成功"));
								// 再对一下签到榜：本机时间偏快、刚过零点时，站点说的「今天」还是昨天，记成新的一天就漏签了。
								// 对不上就改回来，等 10 分钟再试（不算没签成，不弹提示）
								const listed = await boardDay();
								if (ctx.signal.aborted || !listed || listed === requestDay) return;
								ctx.set(key, listed);
								ctx.set(failedKey, { ...failure(), at: Date.now() });
								animation?.cancel();
								sync();
							});
							if (!ran && manual && !ctx.signal.aborted) ctx.notify("刚刚试过签到，过几秒再点");
						} catch (error) {
							// Safari 点链接时先断请求、过一会儿才离页：没等到回话的先等一等，页面真要走就不算没签成
							if (!manual && !error?.status) await new Promise((resolve) => setTimeout(resolve, 1500));
							// 2026-11-09：请求没成（断网、限流、站点验证、站点出错）不记成今天已签，按钮留着，自动签到 10 分钟后再试
							if (!ctx.signal.aborted && leaves === leftBefore) {
								const tell = manual || failure().told !== day();
								ctx.set(failedKey, { at: Date.now(), told: day() });
								if (tell) ctx.notify(ctx.get("automatic") ? "签到没成功，10 分钟后自动再试，也可以点签到按钮重试" : "签到没成功，可以再点一次签到按钮");
								sync();
							}
						} finally {
							control.disabled = false;
							renderControl(known() ? "已签到" : "签到");
							control.removeAttribute("aria-busy");
						}
					}
					const stop = ctx.watch(sync);
					tick();
					return () => {
						stop();
						clearInterval(rollover);
						animation?.cancel();
						control.remove();
						nsmaxSyncToolsVisible();
					};
				};
				let cleanup, ready, stopReady;
				const start = () => {
					if (cleanup || ctx.signal.aborted) return;
					cleanup = initialize();
					if (cleanup) {
						clearInterval(ready);
						ready = void 0;
						stopReady?.();
						stopReady = void 0;
					}
				};
				stopReady = ctx.watch(start);
				// 页面一变 ctx.watch 就会再试；每秒这一下只兜「页面没变、登录信息晚到」的那几秒（2026-11-29：以前没登录时一直每秒试、标签页在后台也试，
				// 每次没找到都要把整页查两遍）。在前台试满 30 秒后不再每秒试（后台时不试、也不算次数）
				let tries = 0;
				if (!cleanup) ready = setInterval(() => {
					if (document.hidden) return;
					if (++tries > 30) {
						clearInterval(ready);
						ready = void 0;
					} else start();
				}, 1e3);
				return () => {
					stopReady?.();
					clearInterval(ready);
					cleanup?.();
				};
			}
		},
		{
			id: "compose",
			title: "编辑增强",
			description: "回复框和发帖正文：Ctrl / ⌘ + Enter 提交；Ctrl / ⌘ + B 加粗、I 斜体、K 链接、E 代码（再按一次取消）；列表和引用里回车自动续行（只有符号的空行回车结束），列表行 Tab / Shift+Tab 缩进；选中文字后粘贴网址直接变成链接；输入 @ 时提示这一页出现过的人。",
			group: "操作辅助",
			// 2026-10-23：「Ctrl+Enter 提交」默认打开；换了键名（submitKey），以前存的「ctrlEnter: 关」不会把它关掉
			defaults: {
				enabled: true,
				submitKey: true,
				shortcuts: true,
				smartLists: true,
				linkPaste: true,
				mentions: true
			},
			fields: {
				submitKey: { label: "Ctrl / ⌘ + Enter 提交", type: "boolean" },
				shortcuts: { label: "Markdown 快捷键（加粗、斜体、链接、代码）", type: "boolean" },
				smartLists: { label: "列表、引用回车续行，列表行 Tab 缩进", type: "boolean" },
				linkPaste: { label: "选中文字粘贴网址变成链接", type: "boolean" },
				mentions: { label: "输入 @ 时提示用户名", type: "boolean" }
			},
			mount(ctx) {
				const bound = new WeakSet();
				const mod = (event) => (event.ctrlKey || event.metaKey) && !event.altKey;
				// 有的输入法只在确认键上报 229，组字期间的 input / keydown 也不一定带 isComposing。
				let composing = null;
				const typing = (event) => event.isComposing || event.keyCode === 229 || composing === event.target;
				// @ 提示框（整页一个，跟着当前输入框走）
				const menu = document.createElement("div");
				menu.className = "nsmax-mention";
				menu.setAttribute("role", "listbox");
				menu.setAttribute("aria-label", "提到的人");
				menu.hidden = true;
				document.body.append(menu);
				let mention = null;
				const closeMention = () => {
					// 没在 @ 人时每按一个键都会走到这里：已经收着就不再写（以前每键都给提示框写一次 hidden）
					if (!mention && menu.hidden && !menu.firstChild) return;
					mention = null;
					menu.hidden = true;
					menu.replaceChildren();
				};
				// 全选、触屏移动光标、脚本恢复草稿都可能不触发 input。旧菜单不能再改动新选区。
				const validMention = () => {
					if (!mention) return false;
					const { ta, start, end, token } = mention;
					if (ta.isConnected && ta.selectionStart === end && ta.selectionEnd === end && ta.value.slice(start, end) === token) return true;
					closeMention();
					return false;
				};
				const pick = (index) => {
					if (!validMention()) return;
					const { ta, start, items } = mention;
					const item = items[index];
					closeMention();
					if (!item) return;
					ta.setSelectionRange(start, ta.selectionStart);
					nsmaxInsertText(ta, `@${item.name} `);
				};
				const highlight = (index) => {
					if (!mention) return;
					mention.active = (index + mention.items.length) % mention.items.length;
					menu.querySelectorAll(".nsmax-mention-item").forEach((row, i) => row.setAttribute("aria-selected", String(i === mention.active)));
				};
				const updateMention = (ta) => {
					if (composing === ta || !ctx.get("mentions")) return closeMention();
					const pos = ta.selectionStart;
					if (pos !== ta.selectionEnd) return closeMention();
					const before = ta.value.slice(Math.max(0, pos - 30), pos);
					const match = before.match(/(?:^|[\s(（，,。：:；;!！?？、])@([^\s@，,。：:；;!！?？、()（）[\]]{0,20})$/);
					if (!match || nsmaxInCodeFence(ta.value, pos)) return closeMention();
					const query = match[1].toLowerCase();
					const people = nsmaxMentionNames();
					const items = [...people.filter((person) => person.name.toLowerCase().startsWith(query)), ...people.filter((person) => !person.name.toLowerCase().startsWith(query) && person.name.toLowerCase().includes(query))].slice(0, 8);
					if (!items.length || items.length === 1 && items[0].name.toLowerCase() === query) return closeMention();
					mention = { ta, start: pos - match[1].length - 1, end: pos, token: "@" + match[1], items, active: 0 };
					menu.replaceChildren(...items.map((person, index) => {
						const row = document.createElement("button");
						row.type = "button";
						row.className = "nsmax-mention-item";
						row.setAttribute("role", "option");
						row.setAttribute("aria-selected", String(index === 0));
						if (person.uid) {
							const avatar = document.createElement("img");
							avatar.src = `/avatar/${person.uid}.png`;
							avatar.alt = "";
							avatar.loading = "lazy";
							row.append(avatar);
						}
						const name = document.createElement("span");
						name.textContent = person.name;
						row.append(name);
						// 按下就选（不等 click）：输入框不失焦，选完光标还在原处
						row.addEventListener("pointerdown", (event) => {
							if (event.button !== 0) return;
							event.preventDefault();
							pick(index);
						});
						return row;
					}));
					menu.hidden = false;
					const point = nsmaxCaretPoint(ta);
					const width = menu.offsetWidth, height = menu.offsetHeight;
					const left = Math.max(8, Math.min(point.left, innerWidth - width - 8));
					const below = point.bottom + 6;
					menu.style.left = `${left}px`;
					menu.style.top = `${below + height > innerHeight - 8 ? Math.max(8, point.top - height - 6) : below}px`;
				};
				document.addEventListener("scroll", () => mention && closeMention(), { capture: true, passive: true, signal: ctx.signal });
				window.addEventListener("resize", () => mention && closeMention(), { signal: ctx.signal });
				ctx.signal.addEventListener("abort", () => menu.remove(), { once: true });
				const enhance = (host, ta) => {
					// @ 提示框打开时：上下键选、回车 / Tab 填进去、Esc 关掉（不关回复框）
					ta.addEventListener("keydown", (event) => {
						if (mention?.ta !== ta || typing(event) || event.defaultPrevented || !validMention()) return;
						if (event.key === "ArrowDown" || event.key === "ArrowUp") highlight(mention.active + (event.key === "ArrowDown" ? 1 : -1));
						else if ((event.key === "Enter" || event.key === "Tab") && !mod(event) && !event.shiftKey) pick(mention.active);
						else if (event.key === "Escape") closeMention();
						else return;
						event.preventDefault();
						event.stopImmediatePropagation();
					}, { capture: true, signal: ctx.signal });
					ta.addEventListener("keydown", (event) => {
						if (typing(event) || event.defaultPrevented) return;
						const key = event.key.toLowerCase();
						if (mod(event) && !event.shiftKey && ctx.get("shortcuts") && ["b", "i", "k", "e"].includes(key)) {
							event.preventDefault();
							if (key === "b") nsmaxToggleWrap(ta, "**", "粗体");
							else if (key === "i") nsmaxToggleWrap(ta, "*", "斜体");
							else if (key === "k") nsmaxInsertLink(ta);
							else nsmaxInsertCode(ta);
							return;
						}
						if (!ctx.get("smartLists") || mod(event) || event.altKey) return;
						if (event.key === "Enter" && !event.shiftKey) nsmaxSmartEnter(ta, event);
						else if (event.key === "Tab") nsmaxListIndent(ta, event);
					}, { signal: ctx.signal });
					ta.addEventListener("input", (event) => {
						if (event.isComposing) return;
						updateMention(ta);
					}, { signal: ctx.signal });
					ta.addEventListener("compositionend", () => updateMention(ta), { signal: ctx.signal });
					// 用方向键把光标挪开时跟着更新（挪出 @名字 就收起）
					ta.addEventListener("keyup", (event) => { if (mention?.ta === ta && /^(?:ArrowLeft|ArrowRight|Home|End)$/.test(event.key)) updateMention(ta); }, { signal: ctx.signal });
					ta.addEventListener("blur", () => setTimeout(() => { if (mention?.ta === ta && document.activeElement !== ta) closeMention(); }, 120), { signal: ctx.signal });
					ta.addEventListener("click", () => mention?.ta === ta && updateMention(ta), { signal: ctx.signal });
					// 选中文字后粘贴网址：变成 [文字](网址)（图片由上传模块处理；选中的本来就是网址、或者跨了几行时照常粘贴）
					ta.addEventListener("paste", (event) => {
						if (!ctx.get("linkPaste") || event.clipboardData?.files?.length) return;
						const url = (event.clipboardData?.getData("text/plain") || "").trim();
						const start = ta.selectionStart, end = ta.selectionEnd;
						const selected = ta.value.slice(start, end);
						if (start === end || !/^https?:\/\/[^\s]+$/.test(url) || /^https?:\/\//.test(selected.trim()) || selected.includes("\n")) return;
						event.preventDefault();
						nsmaxInsertText(ta, `[${selected}](${url})`);
					}, { signal: ctx.signal });
				};
				// CodeMirror（发帖页的正文）：加粗、斜体、链接、代码快捷键
				const enhanceCodeMirror = (cm) => {
					if (!ctx.get("shortcuts")) return;
					const wrap = (mark, placeholder) => () => {
						const selected = cm.getSelection();
						if (selected.length > mark.length * 2 && selected.startsWith(mark) && selected.endsWith(mark)) cm.replaceSelection(selected.slice(mark.length, -mark.length), "around");
						else {
							const inner = selected || placeholder;
							const from = cm.getCursor("from");
							cm.replaceSelection(mark + inner + mark);
							cm.setSelection({ line: from.line, ch: from.ch + mark.length }, { line: from.line, ch: from.ch + mark.length + inner.length });
						}
					};
					const link = () => {
						const selected = cm.getSelection() || "链接文字";
						const from = cm.getCursor("from");
						cm.replaceSelection(`[${selected}](https://)`);
						const at = from.ch + selected.length + 3;
						cm.setSelection({ line: from.line, ch: at }, { line: from.line, ch: at + 8 });
					};
					const keys = {};
					for (const prefix of ["Ctrl-", "Cmd-"]) {
						keys[prefix + "B"] = wrap("**", "粗体");
						keys[prefix + "I"] = wrap("*", "斜体");
						keys[prefix + "E"] = wrap("`", "代码");
						keys[prefix + "K"] = link;
					}
					try { cm.addKeyMap(keys); } catch {}
				};
				const scan = () => ctx.root.querySelectorAll(".md-editor").forEach((host) => {
					if (bound.has(host)) return;
					const cm = host.querySelector(".CodeMirror")?.CodeMirror;
					const ta = host.querySelector("textarea:not(.CodeMirror textarea)");
					if (!cm && !ta) return;
					bound.add(host);
					const read = () => cm ? cm.getValue() : ta.value;
					const stopComposing = (event) => { if (event.target === composing) composing = null; };
					// 同时覆盖普通输入框和 CodeMirror。失焦时也清掉标记，避免组字取消后快捷键一直失效。
					const capture = { capture: true, signal: ctx.signal };
					host.addEventListener("compositionstart", (event) => {
						composing = event.target;
						closeMention();
					}, capture);
					host.addEventListener("compositionend", stopComposing, capture);
					host.addEventListener("blur", stopComposing, capture);
					host.addEventListener("keydown", (event) => {
						if (event.key !== "Enter" || !mod(event) || event.defaultPrevented || event.repeat || typing(event)) return;
						// 只有正文编辑区可以提交，标题、附件按钮等其他控件上的快捷键不算。
						if (!ctx.get("submitKey") || event.target !== ta && !event.target.closest?.(".CodeMirror")) return;
						const submit = host.querySelector("button.submit, .submit-row button[type=submit]");
						if (!submit || submit.disabled) return;
						const text = read();
						if (!text.trim()) return;
						event.preventDefault();
						// 只有站点填的「@某某 #楼号」、一个字还没写：不发（站点会发出一条只有 @ 的回复）
						if (/^\s*(?:@\S+(?:\s+(?:#\d+|\[#\d+\]\([^)\s]*\)))?\s*)+$/.test(text)) return;
						submit.click();
					}, { signal: ctx.signal });
					// 提交按钮上悬停提示快捷键（设置里开着「Ctrl + Enter 发送」时）
					const submit = host.querySelector("button.submit, .submit-row button[type=submit]");
					if (submit && ctx.get("submitKey") && !/Enter/.test(submit.title)) submit.title = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘ + Enter 发送" : "Ctrl + Enter 发送";
					if (ta) enhance(host, ta);
					if (cm) enhanceCodeMirror(cm);
				});
				scan();
				return ctx.watch(scan);
			}
		},
		imageUpload
	];
