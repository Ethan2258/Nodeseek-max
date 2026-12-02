	/* ---------------------------------------------------------------------
	 * 现代化主题（NodeSeek Max 新增）：sing-box 风格的简洁主题——黑白灰配色、实心卡片与细描边、
	 * 大圆角、弹簧回弹动效；系统开启「减弱动态效果」时全部关闭。
	 * 底层变量沿用最初的玻璃版本，由 [data-nsmax-style=flat]（始终设置）覆盖为实心配色并关闭模糊。
	 *
	 * 兼容：不使用 transform / filter 改变卡片（会让内部 fixed 浮层错位）；毛玻璃
	 * 顶栏的模糊放在 ::before 伪元素上，顶栏自身不成为 fixed 子元素的包含块；
	 * 被「帖子过滤」隐藏的条目始终保持隐藏。所有选择器都以 html[data-nsmax-theme]
	 * 开头，关闭主题后不残留任何样式。
	 * ------------------------------------------------------------------- */
	var NSMAX_ACCENTS = {
		indigo: "#5e5ce6",
		blue: "#0a84ff",
		emerald: "#30b158",
		violet: "#9b5de5",
		amber: "#f59e0b",
		rose: "#ff375f"
	};
	var NSMAX_FONT = "-apple-system,BlinkMacSystemFont,\"SF Pro Text\",\"Segoe UI Variable Text\",\"Segoe UI\",\"PingFang SC\",\"HarmonyOS Sans SC\",\"MiSans\",\"Hiragino Sans GB\",\"Microsoft YaHei UI\",\"Microsoft YaHei\",\"Noto Sans CJK SC\",\"Source Han Sans SC\",Roboto,\"Helvetica Neue\",Arial,sans-serif";
	var NSMAX_MONO = "ui-monospace,\"SF Mono\",\"Cascadia Mono\",\"Cascadia Code\",Menlo,Consolas,\"Liberation Mono\",\"PingFang SC\",\"Microsoft YaHei UI\",monospace";
	var NSMAX_INTER = `"Inter Variable","Inter",${NSMAX_FONT}`;
	var NSMAX_INTER_MONO = `"JetBrains Mono Variable","JetBrains Mono",${NSMAX_MONO}`;
	// Claude 的回答正文与标题用衬线体（中文显示为宋体一类）：英文优先 New York / Georgia，中文优先思源宋体，没有时用系统宋体。都是系统字体，不联网。
	var NSMAX_SERIF = "\"Tiempos Text\",\"Source Serif 4\",\"Source Serif Pro\",\"New York\",ui-serif,Georgia,\"Iowan Old Style\",\"Palatino Linotype\",Cambria,\"Noto Serif SC\",\"Source Han Serif SC\",\"Noto Serif CJK SC\",\"Songti SC\",STSong,SimSun,serif";
	// 与 sing-box 面板同款字体：拉丁字符用 Inter，数字与代码用 JetBrains Mono，中文继续走系统字体。
	// 字体只在首次使用时从 jsDelivr 下载，校验 woff2 签名与 SHA-256 后缓存在油猴存储里，
	// 之后在 document-start 直接用 FontFace 从二进制注册：不再联网、不闪烁，也不受站点 CSP 的 font-src 限制。
	// unicode-range 去掉了 U+2010–2027（引号、破折号、省略号），让中文标点保持全角字形。
	var NSMAX_LATIN_RANGE = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-200F,U+2028-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
	// sets：哪些字体选项会用到这款字体。sb.sb 的数字、页码、统计用 Space Mono（SIL OFL 1.1，每个字重约 16KB），
	// 这里是和 sb.sb 字节完全相同的同一份文件（哈希一致）。
	var NSMAX_WEB_FONTS = [{
		family: "Space Mono",
		weight: "400",
		url: "https://cdn.jsdelivr.net/npm/@fontsource/space-mono@5.2.9/files/space-mono-latin-400-normal.woff2",
		sha256: "fb4a81a2d0a893e5c38c394a7e716a1cef0b24610a0af49c96f6d529bd66bf2b",
		sets: ["sbsb"]
	}, {
		family: "Space Mono",
		weight: "700",
		url: "https://cdn.jsdelivr.net/npm/@fontsource/space-mono@5.2.9/files/space-mono-latin-700-normal.woff2",
		sha256: "2d46bd159b53f55c41167a4f1540a074649464194fd1e416f5b4694a6c0f282c",
		sets: ["sbsb"]
	}, {
		family: "Inter Variable",
		weight: "100 900",
		url: "https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.3.0/files/inter-latin-wght-normal.woff2",
		sha256: "3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62",
		sets: ["inter"]
	}, {
		family: "JetBrains Mono Variable",
		weight: "100 800",
		url: "https://cdn.jsdelivr.net/npm/@fontsource-variable/jetbrains-mono@5.3.0/files/jetbrains-mono-latin-wght-normal.woff2",
		sha256: "18be452724bfdc236c074ca94a249a7f41a86752c7d04ab258ce9ed5651f6a7e",
		sets: ["inter"]
	}];
	function bytesToBase64(bytes) {
		let binary = "";
		for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
		return btoa(binary);
	}
	function installWebFont(font, bytes, display = "swap") {
		// 缓存里的字体是本地二进制，解析只要几毫秒：用 block 让首帧直接等它，避免先用系统字体排版、再换成 Inter 时整页跳一下。
		const face = new FontFace(font.family, bytes, {
			weight: font.weight,
			style: "normal",
			display,
			unicodeRange: NSMAX_LATIN_RANGE
		});
		document.fonts.add(face);
		// 编辑器（CodeMirror）也用 Inter：字体就绪后刷新一次，光标与选区按新字体重新测量。
		face.load().then(() => document.querySelectorAll(".CodeMirror").forEach((element) => {
			try {
				element.CodeMirror?.refresh();
			} catch {}
		})).catch(() => {});
	}
	function loadWebFonts(set) {
		if (typeof FontFace !== "function" || !document.fonts) return;
		for (const font of NSMAX_WEB_FONTS) {
			if (!font.sets.includes(set)) continue;
			// 字体缓存在 localStorage（每个字体几十 KB，放油猴存储里每个页面注入的代码都要带上它）。旧版本存在油猴里的搬过来一次
			const key = `nsmax:font:${font.sha256.slice(0, 16)}`;
			let cached = nsmaxLocalGet(key, "");
			if (typeof cached === "string" && cached && GM_getValue$1(key, "") === cached && nsmaxLocalWrite(key, cached)) GM_setValue$1(key, "");
			if (typeof cached === "string" && cached) try {
				const binary = atob(cached);
				const bytes = new Uint8Array(binary.length);
				for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
				installWebFont(font, bytes, "block");
				continue;
			} catch {
				nsmaxLocalWrite(key, void 0);
			}
			if (typeof _GM_xmlhttpRequest !== "function" || !crypto?.subtle) continue;
			_GM_xmlhttpRequest({
				method: "GET",
				url: font.url,
				responseType: "arraybuffer",
				anonymous: true,
				timeout: 2e4,
				onload: async (response) => {
					try {
						const buffer = response.response;
						if (response.status !== 200 || !buffer || typeof buffer.byteLength !== "number" || buffer.byteLength < 1e4 || buffer.byteLength > 1e6) return;
						const bytes = new Uint8Array(buffer.byteLength);
						bytes.set(new Uint8Array(buffer));
						if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== "wOF2") return;
						const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");
						if (digest !== font.sha256) return;
						nsmaxLocalSet(key, bytesToBase64(bytes));
						installWebFont(font, bytes);
					} catch {}
				}
			});
		}
	}
	var NSMAX_ROOT = "html[data-nsmax-theme]";
	// 设置页样式只作用于主内容区：跳过左右侧栏、编辑器、NodeSeek++ 自己的控件和发帖按钮。
	// NodeSeek++ 留下来的控件（私信 / 消息中心、上传条、资料卡、确认框……）外层容器，主题的输入框样式不套进去。
	// 以前写成 [class*=nspp-] *：任何元素的 class 一变，浏览器都要把它整棵子树的样式重算一遍（2026-11-22 量到：body 上加减一个类，
	// 80 层的帖子 4 倍降速下 200ms，看大图打开时要来两次）。写成具体的类名，只有这些类本身变了才重算
	var nsmaxNsppHosts = ":is(.nspp-messages-container,.nspp-messages,.nspp-messages-workspace,.nspp-notice-workspace,.nspp-messages-search,.nspp-message-editor,.nspp-messages-composer,.nspp-compose,.nspp-upload-status,.nspp-chat-profile,.nspp-user-hover,.nspp-post-preview,.nspp-image-preview,.nspp-profile-dialog)";
	var nsmaxSettingSkip = `:not(#nsk-left-panel-container *,#nsk-right-panel-container *,.md-editor *,[class*=nspp-],${nsmaxNsppHosts} *,[data-nsmax-cta])`;
	var nsmaxDialog = ":is(.nspp-monitor,.nspp-history,.nspp-confirm-dialog)";
	var nsmaxContent = `:is(.post-content,.comment-content,.markdown-body):not(:is(.nspp-post-preview,.nspp-messages,.nspp-history,.nspp-monitor) *)`;
	var nsmaxClaude = `${NSMAX_ROOT}[data-nsmax-palette=claude]`;
	var nsmaxPress = ":is(.btn,button.submit,.nsk-pager a,.comment-menu .menu-item,.nsmax-hot-tabs button,.nsmax-hot-refresh,.nsmax-hot-toggle,.nspp-tool-icon)";
