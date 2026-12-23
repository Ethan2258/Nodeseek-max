	// 2026-10-23：页面解析完要把几十上百个时间一次改成中文，以前每个都走 date-fns 的 parseISO / format / formatDistanceStrict（列表页 4 倍降速 38ms）。
	// 站点给的是完整的 ISO 时间，直接交给 Date；完整时间自己补零拼；「N 分钟前 / N 小时前 / N 天前」按 formatDistanceStrict（中文、向下取整、
	// 一天以上按天，天数扣掉夏令时差）的算法自己算，结果逐字一样。别的写法交给下面的 nsmaxParseISO
	// 2026-12-01：整套 date-fns（约 55KB，含英文、中文两套语言包和格式化）只剩兜底解析还在用，换成 nsmaxParseISO。
	// 下面这些写法和 date-fns 的 parseISO 结果一样（4 千多种组合、三个时区逐个比对过，tests/forum-time.test.cjs 留了一份）：
	// 日期 YYYY-MM-DD / YYYYMMDD，时间 HH、HH:mm、HH:mm:ss(.sss)（冒号可省、小数点可写逗号、24:00 算第二天零点），时区 Z / ±HH / ±HH:mm / ±HHmm；
	// 没时区按本地时间，只有日期是本地零点（new Date 会当成 UTC），日期、时间超出范围算解析不了。
	// 不再认的只有论坛不会出现的：只有年 / 年月、周日期（2026-W48-2）、年内第几天（2026-335）、小时分钟带小数、写坏的时区（+8 以前被当成 UTC）。
	// 解析不了 forumTime 返回 null，页面上的时间原样留着
	function nsmaxParseISO(text) {
		const match = /^(\d{4})-?(\d{2})-?(\d{2})(?:[T ](\d{2})(?::?(\d{2})(?::?(\d{2}(?:[.,]\d*)?))?)?(Z|[+-]\d{2}(?::?\d{2})?)?)?$/.exec(text);
		if (!match) return new Date(NaN);
		const [, year, month, day, hours = "0", minutes = "0", seconds = "0", zone] = match;
		const y = +year, mo = +month - 1, d = +day, h = +hours, mi = +minutes, s = parseFloat(seconds.replace(",", "."));
		const leap = y % 400 === 0 || (y % 4 === 0 && y % 100 !== 0);
		if (mo < 0 || mo > 11 || d < 1 || d > [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo]) return new Date(NaN);
		if (h === 24 ? mi !== 0 || s !== 0 : h > 24 || mi > 59 || s >= 60) return new Date(NaN);
		const time = h * 36e5 + mi * 6e4 + s * 1e3;
		const date = new Date(0);
		if (zone) {
			let offset = 0;
			if (zone !== "Z") {
				const [, sign, zh, zm = "0"] = /^([+-])(\d{2}):?(\d{2})?$/.exec(zone);
				if (+zm > 59) return new Date(NaN);
				offset = (sign === "-" ? -1 : 1) * (+zh * 36e5 + +zm * 6e4);
			}
			date.setUTCFullYear(y, mo, d);
			date.setUTCHours(0, 0, 0, 0);
			return new Date(+date + time - offset);
		}
		const utc = new Date(0);
		utc.setUTCFullYear(y, mo, d);
		utc.setTime(+utc + time);
		date.setFullYear(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
		date.setHours(utc.getUTCHours(), utc.getUTCMinutes(), utc.getUTCSeconds(), utc.getUTCMilliseconds());
		return date;
	}
	function forumTime(value, now = new Date()) {
		const text = value.trim().replace(/\//g, "-").replace(" ", "T");
		const date = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(text) ? new Date(text) : nsmaxParseISO(text);
		if (Number.isNaN(date.getTime())) return null;
		const elapsed = now - date;
		const pad = (n) => String(n).padStart(2, "0");
		const full = `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
		let relative;
		// 超过 30 天显示具体时间，只到分钟：秒数没什么用，还让手机上「时间 + 回复 引用 点赞 鸡腿 反对」一行放不下、时间折成两行（完整的秒数在 full 里，悬停提示照旧）
		if (elapsed < 0 || elapsed > 2592e6) relative = full.slice(0, -3);
		else if (elapsed < 6e4) relative = "刚刚";
		else if (elapsed < 36e5) relative = `${Math.floor(elapsed / 6e4)} 分钟前`;
		else if (elapsed < 864e5) relative = `${Math.floor(elapsed / 36e5)} 小时前`;
		else relative = `${Math.floor((elapsed - (now.getTimezoneOffset() - date.getTimezoneOffset()) * 6e4) / 864e5)} 天前`;
		return { text: relative, full };
	}
	// 手机帖子列表的信息行只有三百来像素宽，「2026-10-03 04:00」一放就把时间挤到第二行（2026-12-23）：
	// 超过 30 天的只写日期，今年的连年份也省掉；完整时间在 title 里
	function compactForumDate(text, now = new Date()) {
		const match = /^(\d{4})-(\d{2}-\d{2}) \d{2}:\d{2}$/.exec(text);
		if (!match) return text;
		return +match[1] === now.getFullYear() ? match[2] : `${match[1]}-${match[2]}`;
	}
	function postPath(href, base) {
		try {
			const url = new URL(href, base);
			if (url.origin !== new URL(base).origin) return;
			const id = url.pathname.match(/^\/post-(\d+)(?:-\d+)?(?:\.html)?\/?$/)?.[1];
			return id ? `/post-${id}-1` : void 0;
		} catch {
			return;
		}
	}
	function directLink(href, base) {
		try {
			let url = new URL(href, base);
			const origin = new URL(base).origin;
			for (let i = 0; i < 3 && url.origin === origin && url.pathname === "/jump" && url.searchParams.has("to"); i++) url = new URL(url.searchParams.get("to"), base);
			return /^https?:$/.test(url.protocol) ? url.href : void 0;
		} catch {
			return;
		}
	}
	var filterLines = (value) => String(value || "").split(/\n|,/).map((s) => s.trim()).filter(Boolean);
	// 屏蔽关键词：每行一个；逗号（含中文逗号）也能分隔，写成 /正则/ 的整行按正则匹配（不加标志时不分大小写）。
	function keywordLines(value) {
		const lines = [];
		for (const line of String(value || "").split("\n").map((item) => item.trim()).filter(Boolean)) {
			if (/^\/.+\/[a-z]*$/i.test(line)) lines.push(line);
			else lines.push(...line.split(/[,，]/).map((item) => item.trim()).filter(Boolean));
		}
		return Array.from(new Set(lines));
	}
	function compileKeywordMatchers(value) {
		return keywordLines(value).map((line) => {
			const regex = /^\/(.+)\/([a-z]*)$/i.exec(line);
			if (regex) try {
				const pattern = new RegExp(regex[1], regex[2].replace(/[gy]/g, "") || "i");
				return {
					text: line,
					test: (text) => pattern.test(text)
				};
			} catch {}
			const plain = line.toLowerCase();
			return {
				text: line,
				plain,
				test: (text) => text.toLowerCase().includes(plain)
			};
		});
	}
	var nsmaxContentFilter = null;
	// 列表自动翻页接上来的行和换上来的页码条（接的时候已经整理好）：features.js 看到只有它们变了，整页整理就等滚动停下再跑
	var nsmaxAppendedNodes = new WeakSet();
	// 资料卡的「备注」按钮读写本机备注（见 user-notes 模块）；模块关闭时为 null，资料卡不显示这个按钮。
	var nsmaxUserNotes = null;
	function nsmaxFilterSummary(filter) {
		const hidden = filter.count();
		if (hidden) return `本页已屏蔽 ${hidden} 条`;
		return filter.keywords().length ? "本页没有命中" : "";
	}
	var contentSelector = ":is(.post-content,.comment-content,.nsk-content,.markdown-body)";
	function style(css) {
		const el = document.createElement("style");
		el.textContent = css;
		document.head.append(el);
		return () => el.remove();
	}
	// 等浏览器画完下一帧再接着跑（分批干活时用）：requestAnimationFrame 回调之后紧跟着就是画这一帧，再排一个 setTimeout 就落在画完以后。
	// 标签页在后台时不画、requestAnimationFrame 不来，50ms 后照样接着跑
	function nsmaxNextPaint() {
		return new Promise((resolve) => {
			let finished = false;
			const finish = () => { if (finished) return; finished = true; clearTimeout(fallback); resolve(); };
			const fallback = setTimeout(finish, 50);
			requestAnimationFrame(() => setTimeout(finish, 0));
		});
	}
