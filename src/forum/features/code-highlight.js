	var codeHighlight = {
		id: "code-highlight",
		title: "代码语法高亮",
		group: "阅读",
		description: "内置 JS、TS、JSON、Shell、Python、CSS、HTML 和 SQL；未知语言保留原文，不加载外部脚本。",
		defaults: { enabled: true },
		mount(ctx) {
			let engine;
			const hljs = () => {
				if (engine) return engine;
				engine = __toESM(hljsCore()).default;
				for (const [name, language] of Object.entries({
					javascript: javascript$1,
					typescript,
					json,
					bash,
					python,
					css,
					xml,
					sql
				})) engine.registerLanguage(name, language);
				return engine;
			};
			const supportedLangs = new Set([
				"js", "javascript", "jsx", "mjs", "cjs",
				"ts", "typescript", "tsx", "mts", "cts",
				"json", "jsonc",
				"sh", "bash", "zsh", "shell", "console",
				"py", "python", "gyp",
				"css",
				"html", "xml", "xhtml", "rss", "atom", "xjb", "xsd", "xsl", "plist", "svg",
				"sql"
			]);
			const processed = new WeakSet();
			const restore = [];
			const highlight = (code) => {
				if (!code.isConnected || code.dataset.highlighted) return;
				const language = code.className.match(/(?:language|lang)-([\w-]+)/)?.[1]?.toLowerCase();
				if (!language || !supportedLangs.has(language) || (code.textContent?.length || 0) > 1e5 || !hljs().getLanguage(language)) return;
				const original = code.innerHTML;
				const hadClass = code.classList.contains("hljs");
				code.innerHTML = hljs().highlight(code.textContent || "", {
					language,
					ignoreIllegals: true
				}).value;
				code.classList.add("hljs");
				restore.push(() => {
					code.innerHTML = original;
					if (!hadClass) code.classList.remove("hljs");
				});
			};
			// 空闲时一块一块上色（2026-11-23）：以前进帖子后的那一轮整理里把整页的代码块一口气高亮完，连第一次建高亮引擎、编译语法
			// 在一个任务里（30 层、8 段短代码，4 倍降速约 70ms；贴一整份脚本、跑分日志的帖子能到几百毫秒），刚进页面那一下滚动、点击
			// 要等它。上色只换颜色、不改字形和排版，晚几十毫秒看不出来
			const queue = [];
			let pending = 0, stopped = false;
			const idle = typeof requestIdleCallback === "function" ? (fn) => requestIdleCallback(fn, { timeout: 600 }) : (fn) => setTimeout(fn, 16);
			const cancelIdle = typeof cancelIdleCallback === "function" ? cancelIdleCallback : clearTimeout;
			const drain = (deadline) => {
				pending = 0;
				const started = performance.now();
				while (queue.length && !stopped) {
					highlight(queue.shift());
					if (deadline?.timeRemaining ? deadline.timeRemaining() < 3 : performance.now() - started > 8) break;
				}
				if (queue.length && !stopped) pending = idle(drain);
			};
			const stop = ctx.watch(() => {
				// 从 pre 找起（2026-11-29）：整页查「.post-content pre code, …」要拿每个 code 往上找两层，帖子页 100 层时每轮整理 4 倍降速下约 1.2ms；
				// 一页 pre 没几个，先取 pre、看在不在正文里，再取里面的 code，找到的还是同一批
				for (const pre of document.getElementsByTagName("pre")) {
					if (!pre.parentElement?.closest(".post-content, .comment-content, .nsk-content, .markdown-body")) continue;
					for (const code of pre.getElementsByTagName("code")) {
						if (processed.has(code) || code.dataset.highlighted) continue;
						processed.add(code);
						queue.push(code);
					}
				}
				if (queue.length && !pending) pending = idle(drain);
			});
			const style = document.createElement("style");
			style.textContent = `.hljs-keyword,.hljs-selector-tag,.hljs-built_in{color:#8250df}.hljs-string,.hljs-attr,.hljs-addition{color:#116329}.hljs-comment,.hljs-quote{color:#6e7781}.hljs-number,.hljs-literal{color:#0550ae}.hljs-title,.hljs-name{color:#953800}body.dark-layout .hljs-keyword,body.dark-layout .hljs-built_in{color:#d2a8ff}body.dark-layout .hljs-string,body.dark-layout .hljs-attr{color:#7ee787}body.dark-layout .hljs-comment{color:#9ba3ad}body.dark-layout .hljs-number,body.dark-layout .hljs-literal{color:#79c0ff}body.dark-layout .hljs-title,body.dark-layout .hljs-name{color:#ffa657}`;
			document.head.append(style);
			return () => {
				stop();
				stopped = true;
				if (pending) cancelIdle(pending);
				style.remove();
				restore.forEach((fn) => fn());
			};
		}
	};
