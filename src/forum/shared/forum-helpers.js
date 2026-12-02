	// 2026-10-23：页面解析完要把几十上百个时间一次改成中文，以前每个都走 date-fns 的 parseISO / format / formatDistanceStrict（列表页 4 倍降速 38ms）。
	// 站点给的是完整的 ISO 时间，直接交给 Date；完整时间自己补零拼；「N 分钟前 / N 小时前 / N 天前」按 formatDistanceStrict（中文、向下取整、
	// 一天以上按天，天数扣掉夏令时差）的算法自己算，结果逐字一样。别的写法照旧交给 date-fns
	function forumTime(value, now = new Date()) {
		const text = value.trim().replace(/\//g, "-").replace(" ", "T");
		const date = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(text) ? new Date(text) : parseISO(text);
		if (!isValid(date)) return null;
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
