	function renderMessageMarkdown(text, markdown = true) {
		if (!markdown) {
			const result = document.createDocumentFragment();
			result.append(document.createTextNode(text));
			return result;
		}
		const html = nsmaxMarked().parse(text, {
			async: false,
			gfm: true,
			breaks: true
		});
		const result = readingContent(new DOMParser().parseFromString(html, "text/html").body, location.origin);
		result.querySelectorAll("img").forEach((image) => {
			image.removeAttribute("role");
			image.removeAttribute("tabindex");
			image.referrerPolicy = "no-referrer";
			if (!image.closest("a")) {
				const link = document.createElement("a");
				link.href = image.src;
				link.target = "_blank";
				link.rel = "noopener noreferrer";
				image.replaceWith(link);
				link.append(image);
			}
		});
		if (text.trim() && !result.textContent?.trim() && !result.querySelector("img, hr, table")) result.replaceChildren(document.createTextNode(text));
		return result;
	}
	// 系统消息的种类（2026-11-21 Yiheng：系统消息一整列都是同样的灰字，看不出哪条是新帖、哪条是评论被点赞）。
	// 按站点系统通知的固定句式认，先把链接里的字（用户名、帖子标题）都换掉，免得名字或标题里带「鸡腿」「点赞」之类的字认错；
	// 处罚、开奖这类句子里也可能有「鸡腿」，所以排在鸡腿前面；认不出的归「通知」
	var NSMAX_SYSTEM_KINDS = [
		["post", "新帖", /发布了一篇|发布了新/],
		["admin", "管理", /举报|警告|禁言|封禁|删除|移动|锁定|处罚|扣除|违规/],
		["lucky", "中奖", /中奖|抽中|开奖/],
		["coin", "鸡腿", /鸡腿/],
		["like", "点赞", /点赞/],
		["at", "@我", /@了你|@了您|提到了你|提到了您/],
		["reply", "回复", /(?:回复|评论)了(?:你|您)/],
		["follow", "关注", /关注了(?:你|您)/]
	];
	function nsmaxSystemKind(text) {
		const plain = String(text || "").replace(/\[[^\]]*\]\([^)]*\)/g, " 链接 ");
		for (const [kind, label, pattern] of NSMAX_SYSTEM_KINDS) if (pattern.test(plain)) return { kind, label };
		return { kind: "other", label: "通知" };
	}
	function nsmaxSystemTag(text, className = "nspp-messages-system-tag") {
		const sort = nsmaxSystemKind(text);
		const tag = document.createElement("span");
		tag.className = className;
		tag.dataset.nsmaxKind = sort.kind;
		tag.textContent = sort.label;
		return tag;
	}
	// 私信编辑器与站点编辑器工具栏共用的线条图标。
	var paths = NSMAX_LINE_ICONS;
	function createMessageEditor(ctx, input, markdown, options) {
		const root = document.createElement("div");
		root.className = "nspp-message-editor";
		const toolbar = document.createElement("div");
		toolbar.className = "nspp-message-editor-toolbar";
		toolbar.setAttribute("role", "toolbar");
		toolbar.setAttribute("aria-label", "Markdown 格式");
		const body = document.createElement("div");
		body.className = "nspp-message-editor-body";
		const preview = document.createElement("div");
		preview.className = "nspp-message-editor-preview";
		preview.hidden = true;
		const status = document.createElement("div");
		status.className = "nspp-message-editor-status";
		status.setAttribute("role", "status");
		const images = document.createElement("input");
		images.type = "file";
		images.accept = "image/*";
		images.multiple = true;
		images.hidden = true;
		const documentFile = document.createElement("input");
		documentFile.type = "file";
		documentFile.accept = ".md,.markdown,text/markdown,text/plain";
		documentFile.hidden = true;
		const uploadSettings = () => GM_getValue$1(`nspp:settings:${location.hostname}`, {})["image-upload"] || {};
		const key = document.createElement("input");
		key.type = "password";
		key.autocomplete = "off";
		key.placeholder = "图床 API Key（仅本页）";
		key.setAttribute("aria-label", key.placeholder);
		key.hidden = true;
		const login = document.createElement("a");
		login.href = "https://www.nodeimage.com/";
		login.target = "_blank";
		login.rel = "noopener noreferrer";
		login.textContent = "登录 NodeImage";
		login.hidden = true;
		// 选的图床要密钥时，私信里的上传也在这里填（只在本页）
		{
			const config = nsmaxUploadConfig(uploadSettings());
			key.hidden = !nsmaxUploadNeedsKey(config.provider, config.custom.headers);
		}
		const uploadHelp = document.createElement("div");
		uploadHelp.className = "nspp-message-upload-help";
		uploadHelp.append(key, login);
		body.append(input, preview);
		root.append(body, status, uploadHelp, images, documentFile);
		const histories = new Map(), uploads = new Set(), statuses = new Map();
		let applying = false, previewing = false, disabled = false, nodeImageKey = "";
		let auth;
		const toolButtons = [];
		function history() {
			const peer = options.peer();
			if (!peer) return;
			let history = histories.get(peer);
			if (!history) {
				history = {
					entries: [input.value],
					cursor: 0
				};
				histories.set(peer, history);
			}
			return history;
		}
		function changed() {
			if (!applying) {
				const value = history();
				if (value && value.entries[value.cursor] !== input.value) {
					value.entries.splice(value.cursor + 1);
					value.entries.push(input.value);
					if (value.entries.length > 100) value.entries.shift();
					value.cursor = value.entries.length - 1;
				}
			}
			if (previewing) preview.replaceChildren(renderMessageMarkdown(input.value, markdown.checked));
		}
		function apply(value, start, end = start) {
			input.value = value;
			input.focus();
			input.setSelectionRange(start, end);
			input.dispatchEvent(new Event("input", { bubbles: true }));
		}
		function insert(before, after = "", placeholder = "") {
			const start = input.selectionStart, end = input.selectionEnd;
			const selected = input.value.slice(start, end) || placeholder;
			markdown.checked = true;
			apply(input.value.slice(0, start) + before + selected + after + input.value.slice(end), start + before.length, start + before.length + selected.length);
		}
		function lines(prefix) {
			const start = input.value.lastIndexOf("\n", input.selectionStart - 1) + 1;
			const newline = input.value.indexOf("\n", input.selectionEnd);
			const end = newline < 0 ? input.value.length : newline;
			const text = input.value.slice(start, end).split("\n").map((line, index) => `${typeof prefix === "function" ? prefix(index) : prefix}${line}`).join("\n");
			markdown.checked = true;
			apply(input.value.slice(0, start) + text + input.value.slice(end), start, start + text.length);
		}
		const tool = (name, label, action) => {
			const button = document.createElement("button");
			button.type = "button";
			button.title = label;
			button.setAttribute("aria-label", label);
			button.dataset.tool = name;
			const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
			svg.setAttribute("viewBox", "0 0 24 24");
			svg.setAttribute("aria-hidden", "true");
			const path = document.createElementNS(svg.namespaceURI, "path");
			path.setAttribute("d", paths[name]);
			svg.append(path);
			button.append(svg);
			button.addEventListener("click", () => {
				if (!disabled && options.peer()) action();
			}, { signal: ctx.signal });
			toolbar.append(button);
			toolButtons.push(button);
			return button;
		};
		tool("bold", "加粗", () => insert("**", "**", "粗体文字"));
		tool("italic", "斜体", () => insert("*", "*", "斜体文字"));
		tool("strike", "删除线", () => insert("~~", "~~", "删除文字"));
		tool("heading", "标题", () => lines("## "));
		tool("unordered", "无序列表", () => lines("- "));
		tool("ordered", "有序列表", () => lines((index) => `${index + 1}. `));
		tool("quote", "引用", () => lines("> "));
		tool("link", "链接", () => insert("[", "](https://)", "链接文字"));
		tool("image", "上传图片（支持粘贴和拖拽）", () => images.click());
		tool("code", "代码块", () => insert("\n```\n", "\n```\n", "代码"));
		tool("table", "表格", () => insert("\n| 标题 | 标题 |\n| --- | --- |\n| 内容 | 内容 |\n"));
		tool("rule", "分隔线", () => insert("\n\n---\n\n"));
		const travel = (step) => {
			const value = history();
			if (!value) return;
			value.cursor = Math.max(0, Math.min(value.entries.length - 1, value.cursor + step));
			applying = true;
			apply(value.entries[value.cursor], value.entries[value.cursor].length);
			applying = false;
		};
		tool("undo", "撤销", () => travel(-1));
		tool("redo", "重做", () => travel(1));
		tool("clear", "清除格式", () => {
			const start = input.selectionStart, end = input.selectionEnd;
			const all = start === end;
			const text = (all ? input.value : input.value.slice(start, end)).replace(/^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/gm, "").replace(/(\*\*|__|~~|`)(.*?)\1/g, "$2").replace(/\*([^*\n]+)\*/g, "$1");
			apply(all ? text : input.value.slice(0, start) + text + input.value.slice(end), all ? text.length : start + text.length);
		});
		tool("document", "导入 Markdown 文件", () => documentFile.click());
		const previewButton = document.createElement("button");
		previewButton.type = "button";
		previewButton.className = "nspp-message-editor-tab";
		previewButton.textContent = "预览";
		previewButton.setAttribute("aria-pressed", "false");
		previewButton.addEventListener("click", () => {
			previewing = !previewing;
			// 预览和输入框一样高、内容多在框里滚（2026-12-08）：以前预览按内容长高，聊天卡片高度固定、超出截掉，
			// 写长一点点「预览」，上面的消息被挤没，预览下半截看不到也滚不动。切换前量一下输入框，切过去高度不变
			if (previewing) {
				const height = input.offsetHeight;
				if (height) preview.style.height = height + "px";
				else preview.style.removeProperty("height");
			}
			input.hidden = previewing;
			preview.hidden = !previewing;
			previewButton.textContent = previewing ? "编辑" : "预览";
			previewButton.setAttribute("aria-pressed", String(previewing));
			if (previewing) preview.replaceChildren(renderMessageMarkdown(input.value, markdown.checked));
			else input.focus();
		}, { signal: ctx.signal });
		toolbar.append(previewButton);
		const original = document.createElement("button");
		original.type = "button";
		original.className = "nspp-message-editor-tab";
		original.textContent = "原版编辑器";
		original.addEventListener("click", options.original, { signal: ctx.signal });
		toolbar.append(original);
		const updateStatus = () => {
			status.textContent = statuses.get(options.peer() || 0) || "";
			options.changed();
		};
		// 上传成功那类提示（「图片已插入草稿」）不要一直挂在编辑器上：1.6 秒后自己消失；
		// 出错 / 正在上传的提示保持到下一次状态变化
		const statusTimers = new Map();
		const flashStatus = (peer, text, ttl = 1600) => {
			statuses.set(peer, text);
			clearTimeout(statusTimers.get(peer));
			statusTimers.set(peer, setTimeout(() => {
				statusTimers.delete(peer);
				if (statuses.get(peer) !== text) return;
				statuses.delete(peer);
				if (!ctx.signal.aborted) updateStatus();
			}, ttl));
		};
		ctx.signal.addEventListener("abort", () => {
			for (const timer of statusTimers.values()) clearTimeout(timer);
			statusTimers.clear();
		}, { once: true });
		async function uploadFiles(files) {
			const peer = options.peer();
			if (!peer || disabled || uploads.has(peer) || !files.length) return;
			const settings = uploadSettings();
			const config = nsmaxUploadConfig(settings);
			const provider = config.provider;
			if (settings.enabled === false) {
				statuses.set(peer, "请先在设置中开启图片上传");
				updateStatus();
				return;
			}
			uploads.add(peer);
			updateStatus();
			try {
				for (let index = 0; index < files.length; index++) {
					if (ctx.signal.aborted) return;
					const file = files[index];
					if (!file.type.startsWith("image/")) continue;
					statuses.set(peer, `正在上传 ${index + 1}/${files.length}：${file.name}`);
					updateStatus();
					let apiKey = key.value.trim();
					if (provider === "NodeImage") {
						if (!nodeImageKey) await (auth ||= getNodeImageKey(ctx.signal).then((value) => {
							nodeImageKey = value;
							return value;
						}).finally(() => {
							auth = void 0;
						}));
						apiKey = nodeImageKey;
					}
					const request = uploadRequest(provider, config.base, apiKey, file, config.custom);
					const result = await sendUpload(ctx, provider, request);
					const url = uploadResult(provider, request.base, result, config.resultPath);
					if (ctx.signal.aborted) return;
					options.insert(peer, `![image](<${url.href.replace(/>/g, "%3E")}>)\n`);
				}
				flashStatus(peer, "图片已插入草稿");
				login.hidden = true;
			} catch (error) {
				if (provider === "NodeImage") {
					nodeImageKey = "";
					login.hidden = false;
				}
				statuses.set(peer, nsmaxUploadErrorText(error));
			} finally {
				uploads.delete(peer);
				images.value = "";
				if (!ctx.signal.aborted) updateStatus();
			}
		}
		images.addEventListener("change", () => {
			uploadFiles(Array.from(images.files || []));
		}, { signal: ctx.signal });
		input.addEventListener("paste", (event) => {
			const files = Array.from(event.clipboardData?.items || []).filter((item) => item.kind === "file" && item.type.startsWith("image/")).map((item) => item.getAsFile()).filter((file) => !!file);
			if (files.length && !disabled) {
				event.preventDefault();
				uploadFiles(files);
			}
		}, { signal: ctx.signal });
		root.addEventListener("dragover", (event) => {
			if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
		}, { signal: ctx.signal });
		root.addEventListener("drop", (event) => {
			const files = Array.from(event.dataTransfer?.files || []).filter((file) => file.type.startsWith("image/"));
			if (files.length) {
				event.preventDefault();
				uploadFiles(files);
			}
		}, { signal: ctx.signal });
		documentFile.addEventListener("change", async () => {
			const file = documentFile.files?.[0], peer = options.peer();
			documentFile.value = "";
			if (!file || !peer || disabled) return;
			if (uploads.has(peer)) {
				statuses.set(peer, "当前会话仍在处理文件，请稍后再导入");
				updateStatus();
				return;
			}
			uploads.add(peer);
			updateStatus();
			try {
				if (file.size > 2e6) throw new Error("Markdown 文件不能超过 2 MB");
				const text = await file.text();
				if (!ctx.signal.aborted) options.insert(peer, text);
				flashStatus(peer, "Markdown 文件已导入草稿");
			} catch (error) {
				statuses.set(peer, nsmaxErrorText(error, "文件读取失败"));
			} finally {
				uploads.delete(peer);
				if (!ctx.signal.aborted) updateStatus();
			}
		}, { signal: ctx.signal });
		input.addEventListener("input", changed, { signal: ctx.signal });
		markdown.addEventListener("change", changed, { signal: ctx.signal });
		input.addEventListener("keydown", (event) => {
			if (event.isComposing || disabled || !(event.ctrlKey || event.metaKey)) return;
			if (event.key.toLowerCase() === "z") {
				event.preventDefault();
				travel(event.shiftKey ? 1 : -1);
			} else if (event.key.toLowerCase() === "y") {
				event.preventDefault();
				travel(1);
			} else if (event.key.toLowerCase() === "b") {
				event.preventDefault();
				insert("**", "**", "粗体文字");
			} else if (event.key.toLowerCase() === "i") {
				event.preventDefault();
				insert("*", "*", "斜体文字");
			}
		}, { signal: ctx.signal });
		return {
			element: root,
			toolbar,
			busy: (peer) => uploads.has(peer),
			activate: () => {
				previewing = false;
				preview.hidden = true;
				input.hidden = false;
				previewButton.textContent = "预览";
				previewButton.setAttribute("aria-pressed", "false");
				changed();
				status.textContent = statuses.get(options.peer() || 0) || "";
			},
			setDisabled: (value) => {
				disabled = value;
				toolButtons.forEach((button) => {
					button.disabled = value;
				});
				images.disabled = value;
				documentFile.disabled = value;
				original.disabled = value;
			}
		};
	}
	function findNotificationContainer() {
		const native = document.querySelector(".nsk-notification");
		if (native) return native;
		const tabs = new Map();
		for (const node of document.querySelectorAll("a, button, li, span")) {
			if (node.closest(".nspp-messages, .nspp-message-native-toolbar, #nspp-settings, #nspp-tools, .user-card, .user-panel, .user-stat, aside")) continue;
			let kind;
			if (node instanceof HTMLAnchorElement) {
				const url = new URL(node.href, location.href);
				if (url.origin === location.origin && url.pathname === "/notification") kind = url.hash.match(/^#\/(atMe|reply|message)(?:\?|$)/)?.[1];
			}
			const label = node.textContent?.replace(/\s+/g, "") || "";
			kind ||= /^@我\d*$/.test(label) ? "atMe" : /^回复主题\d*$/.test(label) ? "reply" : /^私信\d*$/.test(label) ? "message" : void 0;
			if (kind) tabs.set(kind, [...tabs.get(kind) || [], node]);
		}
		for (const mention of tabs.get("atMe") || []) {
			let group = mention.parentElement;
			while (group && group !== document.body && group !== document.documentElement) {
				if ((tabs.get("reply") || []).some((tab) => group.contains(tab)) && (tabs.get("message") || []).some((tab) => group.contains(tab))) {
					const container = !!group.querySelector(".md-editor, .comment-content") || Array.from(group.children).some((child) => !child.contains(mention) && !!child.querySelector("img")) ? group : group.parentElement;
					if (container && container !== document.body && container !== document.documentElement && !container.matches("header, nav, aside, footer")) return container;
					break;
				}
				group = group.parentElement;
			}
		}
	}
	function createChatProfile() {
		const card = document.createElement("section");
		card.className = "nspp-chat-profile";
		card.hidden = true;
		// 聊天记录每刷新一次都会调到这里：同一个人就不重建（以前每次换一张新头像图，头像闪一下）
		let shown = "";
		return {
			element: card,
			show(id, name = "") {
				const next = id ? `${id}\n${name}` : "";
				if (next === shown && card.isConnected) return;
				shown = next;
				card.hidden = !id;
				card.replaceChildren();
				if (!id) return;
				const link = document.createElement("a");
				link.href = `/space/${id}`;
				link.target = "_blank";
				link.rel = "noopener noreferrer";
				const image = document.createElement("img");
				image.className = "nspp-messages-avatar";
				image.src = `/avatar/${id}.png`;
				image.alt = "";
				link.append(image, document.createTextNode(name || `用户 ${id}`));
				card.append(link);
			},
			stop: () => card.remove()
		};
	}
	var endpoint = "/api/notification/message";
	var element = (tag, className = "", text = "") => {
		const node = document.createElement(tag);
		node.className = className;
		node.textContent = text;
		return node;
	};
	var button = (label, className = "") => {
		const node = element("button", className, label);
		node.type = "button";
		return node;
	};
	var time = (value) => {
		const date = new Date(value);
		return Number.isFinite(date.getTime()) ? date.getTime() : 0;
	};
	var preview = (text) => text.replace(/!\[[^\]]*\]\([^)]+\)/g, "[图片]").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
	var unread = (message) => message.viewed === false || message.viewed === 0;
