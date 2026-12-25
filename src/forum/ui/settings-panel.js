	function aboutContent(check) {
		const content = document.createElement("div");
		content.className = "about-content";
		const title = document.createElement("strong");
		title.textContent = "NodeSeek Max";
		const version = document.createElement("span");
		version.className = "about-version";
		version.textContent = `v${NSMAX_VERSION}`;
		const heading = document.createElement("div");
		heading.className = "about-heading";
		heading.append(title, version);
		const summary = document.createElement("p");
		summary.textContent = `NodeSeek / DeepFlood 论坛增强 · v${NSMAX_VERSION} · 界面按 sb.sb 1:1 重做（浅色 / 深色） · GPL-3.0-only`;
		// 这一页打开时油猴是在页面画出来之前还是之后注入的（见 nsmaxLateInjection）
		// 2026-11-09：「关于」只留版本、链接和检查更新；注入时机、预加载统计这些诊断只在真有问题时出现
		const timing = document.createElement("p");
		timing.className = "about-timing";
		timing.hidden = !nsmaxLateInjection;
		timing.toggleAttribute("data-late", nsmaxLateInjection);
		timing.textContent = nsmaxLateInjection
			? nsmaxManagerName === "Userscripts" ? "这一页脚本在页面画出来之后运行，Safari 可能先显示网站原样再应用主题。Userscripts 更新后请从扩展菜单确认脚本已启用，并重新加载论坛页面。" : "这一页打开时，脚本在页面画出来之后才运行（油猴注入得晚），所以会先闪一下站点原来的样子：按下面最后一条改一下油猴设置。"
			: "这一页打开时，脚本在页面画出来之前就运行了：首屏直接是整理好的页面。";
		// 悬停预加载最近有没有用上（见 nsmaxRecordPrefetchUse）
		const preload = document.createElement("p");
		preload.className = "about-preload";
		const recent = nsmaxPrefetchRecent();
		const hits = recent.filter(Boolean).length;
		preload.hidden = !(recent.length >= 3 && !hits);
		preload.toggleAttribute("data-miss", recent.length >= 3 && !hits);
		preload.textContent = hits || recent.length < 3
			? `悬停预加载：最近点开的 ${recent.length} 个页面里，${hits} 个是鼠标停上去时就提前下载好的。`
			: `悬停预加载：最近点开的 ${recent.length} 个页面一个都没用上提前下载的网页。可检查 Chrome 设置 → 性能里的「预加载网页」和节能模式；也可能是点得太快、预取尚未完成，或浏览器没有采用这次预取。`;
		const links = document.createElement("div");
		links.className = "about-links";
		for (const [label, href] of [
			["GitHub · Ethan2258/Nodeseek-max", "https://github.com/Ethan2258/Nodeseek-max"],
			["下载安装 / 手动更新", UPDATE_URL],
			["使用说明", "https://github.com/Ethan2258/Nodeseek-max#readme"],
			["反馈问题", "https://github.com/Ethan2258/Nodeseek-max/issues"],
			["上游 · NodeSeek++", "https://github.com/rirh/nodeseek-plus"],
			["上游 · redirect 外链跳转", "https://github.com/sakura-flutter/tampermonkey-scripts"]
		]) {
			const link = document.createElement("a");
			link.href = href;
			link.textContent = label;
			link.target = "_blank";
			link.rel = "noopener noreferrer";
			links.append(link);
		}
		const button = document.createElement("button");
		button.type = "button";
		button.textContent = "检查更新";
		button.addEventListener("click", async () => {
			button.disabled = true;
			button.setAttribute("aria-busy", "true");
			button.textContent = "检查中…";
			try {
				await check();
			} finally {
				button.disabled = false;
				button.removeAttribute("aria-busy");
				button.textContent = "检查更新";
			}
		});
		// 脚本管理器的提示：Userscripts 一直给（怎么确认安装、更新）；油猴只在这一页注入晚了时给（怎么改设置才不闪）
		const features = document.createElement("ul");
		features.className = "about-features";
		const tip = nsmaxManagerName === "Userscripts" ? "Safari Userscripts：打开安装链接后，在 Safari 扩展菜单中打开 Userscripts 并确认安装或更新，再刷新论坛页面。保持脚本默认注入方式即可。" : nsmaxLateInjection ? "打开页面时先闪一下站点原来的样子？油猴默认要先从后台取脚本，注入得晚。油猴管理面板 → 设置，「配置模式」选「高级」，把「Content Script API」改成「UserScripts API Dynamic」并保存：脚本在页面画出来之前运行，首屏直接是整理好的完整页面。" : "";
		if (tip) {
			const item = document.createElement("li");
			item.textContent = tip;
			features.append(item);
		} else features.hidden = true;
		content.append(heading, summary, timing, preload, links, features, button);
		return content;
	}
	var element$1 = (tag, text) => {
		const node = document.createElement(tag);
		if (text) node.textContent = text;
		return node;
	};
	// 设置面板（v1.8.0 按 sb.sb 重做）：.modal-panel 弹窗 + .tab-bar 分页 + .grid 表单 + .check 勾选 + .tree-toggle 分段按钮。
	// 颜色、圆角、字体都取页面上的 sb.sb 变量（自定义属性会穿过 Shadow DOM 继承下来），深浅色跟着页面走。
	// 每一项改动立即写入油猴存储；「刷新应用设置」等待保存完成后刷新页面，让模块按新设置运行。
	// 2026-11-09：「网络」页只有「请求节奏」一项，并进「工具」页最后
	var NSMAX_SETTINGS_TABS = [["appearance", "外观"], ["reading", "浏览"], ["people", "用户"], ["tools", "工具"], ["about", "关于"]];
	// 每个模块放在哪一页、显示的标题和说明、有没有总开关（master: false 表示一直开着、只给子选项）、显示哪些字段（按顺序）。
	// linked：总开关同时控制的子开关（这些子开关不单独显示）。
	// 不在这里的模块不进面板：主题骨架（sb-page-controls）、并入主题的「紧凑帖子状态」，以及对 sb.sb 布局已经没有作用的旧选项
	// （信息密度、顶栏与侧栏去重：sb.sb 顶栏模式下侧栏不显示版块，两者都不起作用）。
	var NSMAX_SETTINGS_LAYOUT = {
		"modern-theme": { tab: "appearance", title: "主题样式", description: "全站按 sb.sb 重做（圆角模式）。这里调整列表标题字号、字体和深浅色，改了马上生效。", master: false, fields: ["fontSize", "font", "colorMode"] },
		"sidebar-nav": { tab: "appearance", title: "顶栏版块", description: "顶栏按 sb.sb 只放版块标签；下面列出的版块和入口不显示。", master: false, fields: ["hidden"] },
		"hot-rankings": { tab: "appearance", title: "今日热门", description: "右侧栏的单行日榜，使用缓存，页面可见时按需刷新。", linked: ["sidebar"], fields: ["sidebarCount"] },
		"sb-recent-visits": { tab: "appearance", title: "最近浏览", description: "侧栏或手机菜单列出最近打开过的 10 个帖子，只保存在本机。" },
		"infinite-scroll": { tab: "reading", fields: ["comments", "posts"] },
		"reading-content": { tab: "reading", master: false, description: "点图看大图、代码块复制按钮、中文时间一直开着。帖子要不要在新标签页打开，跟随 NodeSeek 自己的「设置 → 常用偏好 → 新标签页打开主题帖」。" },
		"reading-focus": { tab: "reading" },
		"sb-my-replies": { tab: "reading", title: "我的回复", description: "显示已回复标签及自己的楼层；已确认符合起始楼层和开奖时间的抽奖另标已参与。记录按账号保存在本机，楼层链接遵循论坛每页楼数设置。" },
		"sb-read-posts": { tab: "reading", title: "看过的帖子变灰", description: "列表里打开看过的帖子，标题换成次一级的文字色，鼠标移上去照常变色。按帖子记：看哪一页、从哪里点开都算；后台打开的标签页切过去看了才算。帖子页自己的标题、热榜和侧栏不变。只保存在本机，最多记 5000 篇。" },
		"sb-person-hover": { tab: "reading", title: "悬停资料卡", description: "鼠标停在头像或用户名上时弹出资料卡：等级、鸡腿、星辰、主题与评论数、关注与粉丝、注册时长，可以直接关注或私信。" },
		"post-preview": { tab: "reading" },
		"code-highlight": { tab: "reading", description: "帖子和回复里带语言标记的代码块按语言着色；页面里有代码块时才加载。" },
		"instant-pages": { tab: "reading" },
		"content-filter": { tab: "people" },
		"user-notes": { tab: "people", description: "仅保存在本机，用户名后面显示一个备注标签。也可以在悬停资料卡底栏的「备注」里直接写。" },
		"sb-activity-tags": { tab: "people", title: "活跃度标签", description: "主题和回帖按注册天数折成日均，个人主页统计格下面写出日均。名字后面只标两头：很少说话的「潜水」（日均不到 0.1 条），说得很多的「话痨」「肝帝」「人机」（日均 10、25、50 条以上），注册不满 30 天的「新号」；大多数正常发言的人不挂标签。悬停标签看具体数字。" },
		"official-blocklist": { tab: "people", description: "按站点当前的屏蔽状态显示屏蔽 / 解除操作，添加或解除会修改站点黑名单；可隐藏黑名单用户发来的 @、回复与私信通知。" },
		"attendance": { tab: "tools" },
		"compose": { tab: "tools" },
		"image-upload": { tab: "tools" },
		"notification-categories": { tab: "tools", title: "资料卡未读数", description: "右侧资料卡上写着回复、@我、私信各有几条没读，每分钟更新一次。只更新数字，不弹通知。消息中心原有分类始终保留。" },
		"private-messages": { tab: "tools", title: "消息中心整理", description: "消息页改成左边会话和通知分类、右边内容的两栏，私信可以用 Markdown 和传图。会话和消息按账号在本机存一份（翻得快、能看到更早的记录）。关掉后用站点原版消息页，本机不再存私信。" },
		"request-settings": { tab: "tools", master: false }
	};
	// 选项少、名字短的下拉框改成 sb.sb .tree-toggle 那样一排小胶囊：值 → 胶囊上的短名（完整说明显示在下面）
	var NSMAX_SETTINGS_SEGMENTS = {
		fontSize: { site: "标准", large: "大", xlarge: "特大" },
		font: { sbsb: "sb.sb 同款", inter: "Inter", system: "系统字体" },
		colorMode: { site: "跟随站点", light: "浅色", dark: "深色", system: "跟随系统" },
		mode: { hide: "隐藏", collapse: "折叠", fixed: "固定", random: "随机" },
		pace: { standard: "标准", gentle: "稳妥", slow: "最慢" }
	};
	var NSMAX_SECRET_KEY = /^(api[-_]?key|token|password|secret|access[-_]?token)$/i;
	// 设置面板里改了就当场换的几项（2026-11-09）：列表标题字号、字体、深浅色只是 <html> 上的属性和 body 的深色类，不用刷新。
	// 返回 false 的要刷新页面才生效
	var nsmaxLiveColors = null;
	function nsmaxApplySettingLive(id, key, value) {
		if (id !== "modern-theme") return false;
		const root = document.documentElement;
		try {
			if (key === "fontSize" && ["site", "large", "xlarge"].includes(value)) {
				root.dataset.nsmaxSize = value;
				return true;
			}
			if (key === "font" && ["sbsb", "inter", "system"].includes(value)) {
				if (value !== "system") loadWebFonts(value);
				root.dataset.nsmaxFont = value;
				return true;
			}
			if (key === "colorMode" && nsmaxLiveColors) {
				nsmaxLiveColors.set(value);
				return true;
			}
		} catch {}
		return false;
	}
	function mountSettings(features) {
		const host = element$1("div");
		host.id = "nspp-settings";
		const shadow = host.attachShadow({ mode: "open" });
		const style = element$1("style", settings_sb_default + loading_default);
		const syncHost = () => host.toggleAttribute("data-dark", document.documentElement.hasAttribute("data-nsmax-dark") || document.body.classList.contains("dark-layout"));
		syncHost();
		// 开着设置换深浅色（在这里选的，或者系统到点自己换）：面板和页面同一下换
		nsmaxColorRoots.set(shadow, syncHost);
		const launch = element$1("button");
		launch.type = "button";
		launch.append(toolIcon("settings"));
		launch.className = "nspp-tool-icon";
		launch.dataset.nsppSettingsLauncher = "";
		launch.title = "打开 NodeSeek Max 设置";
		launch.setAttribute("aria-label", launch.title);
		const dialog = element$1("dialog");
		dialog.setAttribute("aria-labelledby", "nspp-title");
		const form = element$1("form");
		form.noValidate = true;
		// 标题栏：站点标志 + 名称 + 版本；右侧「检查更新」和关闭
		const header = element$1("header");
		header.className = "head";
		const brand = element$1("div");
		brand.className = "brand";
		const mark = element$1("span");
		mark.className = "mark";
		mark.setAttribute("aria-hidden", "true");
		const title = element$1("h2", "NodeSeek Max");
		title.id = "nspp-title";
		const version = element$1("span", `v${NSMAX_VERSION}`);
		version.className = "version";
		brand.append(mark, title, version);
		const checkUpdate = element$1("button", "检查更新");
		checkUpdate.type = "button";
		checkUpdate.className = "link";
		const close = element$1("button");
		close.type = "button";
		close.className = "close";
		close.title = "关闭";
		const closeText = element$1("span", "关闭");
		closeText.className = "sr";
		close.append(toolIcon("close"), closeText);
		header.append(brand, checkUpdate, close);
		// 分页 + 搜索
		const tabsRow = element$1("div");
		tabsRow.className = "tabs-row";
		const tabBar = element$1("div");
		tabBar.className = "tab-bar";
		tabBar.setAttribute("role", "tablist");
		tabBar.setAttribute("aria-label", "设置分类");
		const search = element$1("input");
		search.type = "search";
		search.className = "search";
		search.placeholder = "搜索设置";
		search.setAttribute("aria-label", "搜索设置");
		tabsRow.append(tabBar, search);
		const status = element$1("p");
		status.className = "status";
		status.setAttribute("role", "status");
		const body = element$1("div");
		body.className = "body";
		// 底部：左边导出 / 导入 / 清空缓存 / 恢复默认，右边刷新应用设置
		const footer = element$1("footer");
		footer.className = "foot";
		const footTools = element$1("div");
		footTools.className = "foot-tools";
		const exportButton = element$1("button", "导出配置");
		const importButton = element$1("button", "导入配置");
		const clearCache = element$1("button", "清空缓存");
		clearCache.title = "清除当前站点的热榜、资料、通知、字体和预取诊断缓存并刷新；保留设置、备注、最近浏览、看过的帖子、我的回复和草稿。";
		const reset = element$1("button", "恢复默认");
		reset.title = "所有设置恢复成默认值（立即保存），刷新后生效。";
		for (const button of [exportButton, importButton, clearCache, reset]) {
			button.type = "button";
			button.className = "alt";
		}
		footTools.append(exportButton, importButton, clearCache, reset);
		const save = element$1("button", "刷新应用设置");
		save.title = "选项改动会自动保存，点击刷新页面应用设置。";
		save.type = "submit";
		save.className = "primary";
		const file = element$1("input");
		file.type = "file";
		file.accept = ".json,application/json";
		file.hidden = true;
		footer.append(footTools, save, file);
		form.append(header, tabsRow, status, body, footer);
		dialog.append(form);
		shadow.append(style, dialog);
		// 浮动工具条只在列表 / 帖子等页面挂出来；消息中心、站点设置页没有工具条，这时不把按钮塞进 body
		// （以前会在页面最底下左边露出一个没样式的方框按钮），顶栏右上角的齿轮照样能打开设置
		const tools = document.getElementById("nspp-tools");
		if (tools) {
			tools.append(launch);
			nsmaxSyncToolsVisible(tools);
		}
		document.body.append(host);
		let draft = loadSettings(features);
		// 这一页实际在用的设置（面板跟着页面一起启动）：改回原值后就不用刷新了，「刷新页面后生效」那行要撤掉
		const runningSettings = JSON.parse(JSON.stringify(draft));
		// 设置面板里的提示也是 sb.sb 那种屏幕下方的深色小条（以前是面板自己的一张带图标、带关闭按钮的卡片）
		const notify = (message, type = "info") => nsmaxToast(message, { error: type === "error" });
		const updates = createUpdateChecker(notify, () => !document.hidden && !dialog.open && !document.querySelector("dialog[open]"));
		checkUpdate.addEventListener("click", async () => {
			checkUpdate.disabled = true;
			checkUpdate.setAttribute("aria-busy", "true");
			checkUpdate.textContent = "检查中…";
			try {
				await updates.check();
			} finally {
				checkUpdate.disabled = false;
				checkUpdate.removeAttribute("aria-busy");
				checkUpdate.textContent = "检查更新";
			}
		});
		const byId = new Map(features.map((feature) => [feature.id, feature]));
		let unsavedFields = {}, replaceUnsaved = false;
		// 改过、要刷新才生效的模块（标题下面写「已保存，刷新页面后生效」）；字号、字体、深浅色当场换（见 nsmaxApplySettingLive）
		// 记的是每个模块里改过、要刷新的那几项；全改回这一页在用的值，提示就撤掉（2026-11-09 真站：改回原值后提示还在）
		const pendingModules = new Map();
		const markPending = (id, keys) => {
			const changed = pendingModules.get(id) || new Set();
			for (const key of keys) {
				if (JSON.stringify(draft[id]?.[key]) === JSON.stringify(runningSettings[id]?.[key])) changed.delete(key);
				else changed.add(key);
			}
			const head = body.querySelector(`.module[data-feature="${id}"] > .module-head`);
			if (changed.size) {
				pendingModules.set(id, changed);
				if (head && !head.querySelector(".pending")) head.append(pendingNote());
			} else {
				pendingModules.delete(id);
				head?.querySelector(".pending")?.remove();
			}
		};
		const pendingNote = () => {
			const note = element$1("p", "已保存，刷新页面后生效");
			note.className = "pending";
			return note;
		};
		const persist = (fields) => {
			if (fields) for (const [id, keys] of Object.entries(fields)) unsavedFields[id] = [...new Set([...(unsavedFields[id] || []), ...keys])];
			else replaceUnsaved = true;
			if (fields) for (const [id, keys] of Object.entries(fields)) {
				const later = keys.filter((key) => !nsmaxApplySettingLive(id, key, draft[id]?.[key]));
				if (later.length) markPending(id, later);
				if (id === "modern-theme") syncHost();
			}
			try {
				saveSettings(features, draft, replaceUnsaved ? undefined : unsavedFields);
				unsavedFields = {}; replaceUnsaved = false;
				draft = loadSettings(features);
				save.textContent = nsmaxAsyncStorage ? "正在保存…" : "刷新应用设置";
				save.title = "改动已保存到本机，刷新后所有选项按新设置运行。";
				if (nsmaxAsyncStorage) {
					save.title = "正在写入脚本管理器，完成后可刷新应用。";
					return nsmaxFlushStorage().then(() => { save.textContent = "刷新应用设置"; save.title = "设置已写入脚本管理器，刷新后应用。"; return true; }, () => { save.textContent = "重试保存并刷新"; notify("设置保存失败，请重试保存后再刷新。", "error"); return false; });
				}
				return true;
			} catch {
				save.textContent = "重试保存并刷新";
				notify("设置保存失败，请重试保存后再刷新。", "error");
				return false;
			}
		};
		// 「主标签（补充说明）」拆成主标签和下面一行小号说明
		const splitLabel = (text) => {
			const match = String(text).match(/^(.+?)\s*[（(]([^）)]*)[）)]\s*$/);
			return match ? [match[1], match[2]] : [String(text), ""];
		};
		const moduleFields = (feature, layout) => layout.fields || Object.keys(feature.defaults).filter((key) => key !== "enabled" && !layout.linked?.includes(key) && !feature.fields?.[key]?.hidden);
		function renderField(feature, key) {
			const meta = feature.fields?.[key] || {};
			const fallback = feature.defaults[key];
			const value = draft[feature.id][key];
			const [main, hint] = splitLabel(meta.label || key);
			// 开关类子选项：sb.sb .check（勾选框 + 文字，括号里的说明跟在后面）
			if (typeof fallback === "boolean") {
				const label = element$1("label");
				label.className = "check";
				const input = element$1("input");
				input.type = "checkbox";
				input.checked = value === true;
				input.dataset.feature = feature.id;
				input.dataset.key = key;
				input.addEventListener("change", () => {
					draft[feature.id][key] = input.checked;
					persist({ [feature.id]: [key] });
				});
				const text = element$1("span", main);
				if (hint) text.append(element$1("small", hint));
				label.append(input, text);
				return label;
			}
			const field = element$1("div");
			field.className = "grid";
			const id = `nspp-field-${feature.id}-${key}`;
			const label = element$1("label", main);
			label.className = "label";
			label.htmlFor = id;
			if (hint) label.append(element$1("small", hint));
			field.append(label);
			let control;
			if (meta.type === "select") {
				control = element$1("select");
				for (const option of meta.options || []) {
					const item = element$1("option", option.label);
					item.value = option.value;
					control.append(item);
				}
				control.value = String(value);
				const names = NSMAX_SETTINGS_SEGMENTS[key] || {};
				const options = meta.options || [];
				// 选项都有短名时用一排小胶囊（sb.sb .tree-toggle），下拉框隐藏但保留，保存逻辑不变
				if (options.length && options.every((option) => names[option.value])) {
					const group = element$1("div");
					group.className = "segments";
					group.setAttribute("role", "radiogroup");
					group.setAttribute("aria-label", main);
					const note = element$1("p");
					note.className = "segment-note";
					const sync = () => {
						for (const button of group.children) {
							const on = button.dataset.value === control.value;
							button.setAttribute("aria-checked", String(on));
							button.tabIndex = on ? 0 : -1;
						}
						const full = options.find((option) => option.value === control.value)?.label || "";
						note.textContent = full && full !== names[control.value] ? full : "";
						note.hidden = !note.textContent;
					};
					for (const option of options) {
						const button = element$1("button", names[option.value]);
						button.type = "button";
						button.dataset.value = option.value;
						button.setAttribute("role", "radio");
						button.title = option.label;
						button.addEventListener("click", () => {
							control.value = option.value;
							control.dispatchEvent(new Event("change"));
							sync();
						});
						button.addEventListener("keydown", (event) => {
							const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
							if (!step && !["Home", "End"].includes(event.key)) return;
							event.preventDefault();
							const list = Array.from(group.children);
							const next = list[event.key === "Home" ? 0 : event.key === "End" ? list.length - 1 : (list.indexOf(button) + step + list.length) % list.length];
							next.click();
							next.focus();
						});
						group.append(button);
					}
					control.hidden = true;
					control.tabIndex = -1;
					label.htmlFor = "";
					field.append(group, note);
					sync();
				}
			} else if (meta.type === "textarea") {
				control = element$1("textarea");
				control.rows = 4;
				control.spellcheck = false;
				control.value = String(value ?? "");
			} else {
				control = element$1("input");
				control.type = typeof fallback === "number" ? "number" : NSMAX_SECRET_KEY.test(key) ? "password" : "text";
				if (control.type === "number") {
					if (Number.isFinite(meta.min)) control.min = String(meta.min);
					if (Number.isFinite(meta.max)) control.max = String(meta.max);
					control.step = String(meta.step || 1);
				}
				if (control.type === "password") control.autocomplete = "off";
				control.value = String(value ?? "");
			}
			control.id = id;
			control.dataset.feature = feature.id;
			control.dataset.key = key;
			if (!control.hidden) control.setAttribute("aria-label", main);
			const commit = () => {
				if (typeof fallback === "number" && !Number.isFinite(control.valueAsNumber)) return;
				draft[feature.id][key] = typeof fallback === "number" ? control.valueAsNumber : control.value;
				persist({ [feature.id]: [key] });
			};
			control.addEventListener("input", commit);
			control.addEventListener("change", () => { commit(); if (typeof fallback === "number") control.value = String(draft[feature.id][key]); });
			if (typeof fallback === "number") control.addEventListener("blur", () => { control.value = String(draft[feature.id][key]); });
			field.append(control);
			return field;
		}
		function renderModule(feature, layout) {
			const module = element$1("article");
			module.className = "module";
			module.dataset.feature = feature.id;
			const head = element$1("div");
			head.className = "module-head";
			const titleText = layout.title || feature.title;
			const description = layout.description || feature.description;
			const fields = moduleFields(feature, layout);
			const list = element$1("div");
			list.className = "module-fields";
			// showWhen(值)：只在某个选项选中时才有意义的字段（如自定义图床的请求头），别的时候不显示
			const conditional = [];
			for (const key of fields) {
				const field = renderField(feature, key);
				const when = feature.fields?.[key]?.showWhen;
				if (typeof when === "function") conditional.push([field, when]);
				list.append(field);
			}
			if (conditional.length) {
				const syncShown = () => conditional.forEach(([field, when]) => { field.style.display = when(draft[feature.id]) ? "" : "none"; });
				// 捕获阶段先于字段自己的保存监听：等这一轮事件处理完、草稿写进去以后再判断
				list.addEventListener("change", () => queueMicrotask(syncShown), true);
				syncShown();
			}
			const heading = element$1("span", titleText);
			heading.className = "module-title";
			heading.setAttribute("role", "heading");
			heading.setAttribute("aria-level", "3");
			if (layout.master === false) head.append(heading);
			else {
				// 总开关：勾选框放在标题前；关掉时下面的选项变淡、不能改
				module.dataset.master = "";
				const label = element$1("label");
				label.className = "check module-toggle";
				const input = element$1("input");
				const keys = ["enabled", ...layout.linked || []];
				input.type = "checkbox";
				input.checked = keys.every((key) => draft[feature.id][key] === true);
				input.dataset.feature = feature.id;
				input.dataset.key = "enabled";
				input.setAttribute("aria-label", titleText);
				const sync = () => {
					module.toggleAttribute("data-off", !input.checked);
					list.inert = !input.checked;
				};
				input.addEventListener("change", () => {
					for (const key of keys) draft[feature.id][key] = input.checked;
					persist({ [feature.id]: keys });
					sync();
				});
				label.append(input, heading);
				head.append(label);
				sync();
			}
			if (description) {
				const lead = element$1("p", description);
				lead.className = "lead";
				head.append(lead);
			}
			if (pendingModules.has(feature.id)) head.append(pendingNote());
			module.append(head);
			if (fields.length) module.append(list);
			return module;
		}
		let activeTab = NSMAX_SETTINGS_TABS[0][0];
		const tabButtons = new Map();
		function selectTab(tab, focus = false) {
			activeTab = tab;
			const query = search.value.trim();
			for (const [name, button] of tabButtons) {
				const on = !query && name === tab;
				button.setAttribute("aria-selected", String(on));
				button.tabIndex = on || query && name === NSMAX_SETTINGS_TABS[0][0] ? 0 : -1;
				if (on && focus) button.focus();
			}
			for (const page of body.querySelectorAll(":scope > .page")) page.hidden = !query && page.dataset.tab !== tab;
			body.scrollTop = 0;
		}
		function render() {
			const query = search.value.toLocaleLowerCase().trim();
			body.replaceChildren();
			tabBar.replaceChildren();
			tabButtons.clear();
			const pages = new Map();
			for (const [tab, name] of NSMAX_SETTINGS_TABS) {
				const page = element$1("section");
				page.className = "page";
				page.dataset.tab = tab;
				page.id = `nspp-page-${tab}`;
				page.setAttribute("role", "tabpanel");
				page.setAttribute("aria-labelledby", `nspp-tab-${tab}`);
				if (query) {
					const heading = element$1("h4", name);
					heading.className = "page-title";
					page.append(heading);
				}
				pages.set(tab, page);
				const button = element$1("button", name);
				button.type = "button";
				button.className = "tab";
				button.id = `nspp-tab-${tab}`;
				button.setAttribute("role", "tab");
				button.setAttribute("aria-controls", page.id);
				button.addEventListener("click", () => {
					if (search.value) {
						search.value = "";
						activeTab = tab;
						render();
					} else selectTab(tab);
				});
				button.addEventListener("keydown", (event) => {
					const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
					if (!step && !["Home", "End"].includes(event.key)) return;
					event.preventDefault();
					const index = NSMAX_SETTINGS_TABS.findIndex(([name]) => name === activeTab);
					selectTab(NSMAX_SETTINGS_TABS[event.key === "Home" ? 0 : event.key === "End" ? NSMAX_SETTINGS_TABS.length - 1 : (index + step + NSMAX_SETTINGS_TABS.length) % NSMAX_SETTINGS_TABS.length][0], true);
				});
				tabButtons.set(tab, button);
				tabBar.append(button);
			}
			for (const [id, layout] of Object.entries(NSMAX_SETTINGS_LAYOUT)) {
				const feature = byId.get(id);
				if (!feature) continue;
				if (query) {
					// 搜索范围：模块名和说明、所有子选项（包括挂在开关上的，比如「在侧栏显示热榜」）、下拉和胶囊的选项名；
					// 空格分开的几个词都要出现（「热榜 条数」）
					const keys = [...new Set([...moduleFields(feature, layout), ...(layout.linked || []), ...Object.keys(feature.fields || {})])];
					const words = [layout.title, feature.title, layout.description, feature.description, ...keys.flatMap((key) => [feature.fields?.[key]?.label || "", ...(feature.fields?.[key]?.options || []).map((option) => option?.label ?? option), ...Object.values(NSMAX_SETTINGS_SEGMENTS[key] || {})])].join(" ").toLocaleLowerCase();
					if (!query.split(/\s+/).every((word) => words.includes(word))) continue;
				}
				pages.get(layout.tab).append(renderModule(feature, layout));
			}
			if (!query || "关于 nodeseek max nodeseek++ github 项目地址 下载 安装 更新 版本 使用说明 反馈 开源 许可证".includes(query)) pages.get("about").append(aboutContent(() => updates.check()));
			for (const page of pages.values()) if (!query || page.querySelector(".module, .about-content")) body.append(page);
			if (query && !body.children.length) {
				const empty = element$1("p", `没有和「${search.value.trim()}」匹配的设置`);
				empty.className = "empty";
				body.append(empty);
			}
			if (query) markMatches(query);
			selectTab(activeTab);
		}
		// 搜索时把命中的字标出来（模块名、说明、选项文字），一眼看到为什么列出这一项；输入框、文本框里的值不动
		function markMatches(query) {
			const words = [...new Set(query.split(/\s+/).filter(Boolean))];
			if (!words.length) return;
			const pattern = new RegExp(words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
			const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, { acceptNode: (node) => node.parentElement?.closest("textarea, input, select, option, mark, .page-title, .empty") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
			const nodes = [];
			const probe = new RegExp(pattern.source, "i");
			while (walker.nextNode()) if (probe.test(walker.currentNode.data)) nodes.push(walker.currentNode);
			for (const node of nodes) {
				const parts = [];
				let last = 0;
				for (const match of node.data.matchAll(pattern)) {
					if (match.index > last) parts.push(node.data.slice(last, match.index));
					parts.push(element$1("mark", match[0]));
					last = match.index + match[0].length;
				}
				if (last < node.data.length) parts.push(node.data.slice(last));
				node.replaceWith(...parts);
			}
		}
		const open = () => {
			syncHost();
			if (!replaceUnsaved && !Object.keys(unsavedFields).length) draft = loadSettings(features);
			status.textContent = hasStorage() ? "" : nsmaxManagerName === "Userscripts" ? `Userscripts 存储未就绪，设置暂时无法保存${nsmaxStorageInitError ? "：" + nsmaxStorageInitError : "；请确认已更新脚本并重新加载页面"}。` : "油猴存储未就绪，设置无法保存；请重新安装脚本后刷新。";
			if (hasStorage() && nsmaxUserscriptsBridge && !nsmaxUserscriptsBridge.available) status.textContent = "此页使用论坛原生编辑器；其他增强正常运行。";
			save.disabled = !hasStorage();
			clearCache.disabled = !hasStorage();
			reset.disabled = !hasStorage();
			render();
			if (!dialog.open) nsmaxShowDialog(dialog);
			document.documentElement.setAttribute("data-nspp-settings-open", "");
			if (nsmaxTouchLayout()) dialog.focus({ preventScroll: true }); else tabButtons.get(activeTab)?.focus();
		};
		launch.addEventListener("click", open);
		close.addEventListener("click", () => dialog.close());
		dialog.addEventListener("click", (event) => {
			if (event.target !== dialog) return;
			const box = dialog.getBoundingClientRect();
			if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
		});
		dialog.addEventListener("close", () => {
			document.documentElement.removeAttribute("data-nspp-settings-open");
			(launch.isConnected ? launch : nsmaxHeaderButtonCache?.settings)?.focus();
		});
		let searchTimer;
		search.addEventListener("input", () => {
			clearTimeout(searchTimer);
			searchTimer = setTimeout(render, 120);
		});
		// 搜索框里有字时按 Esc 先清空搜索、回到原来的分类，再按一次才关掉设置（以前一按就整个关掉，搜到一半没法退回）
		search.addEventListener("keydown", (event) => {
			if (event.key !== "Escape" || event.isComposing || event.keyCode === 229 || !search.value) return;
			event.preventDefault();
			event.stopPropagation();
			clearTimeout(searchTimer);
			search.value = "";
			render();
		});
		form.addEventListener("submit", async (event) => {
			event.preventDefault();
			save.disabled = true;
			save.setAttribute("aria-busy", "true");
			save.textContent = "正在保存…";
			try {
				// 编辑已自动保存；仅重试未写入的改动，不能把旧标签页的整份草稿再写回去。
				if (replaceUnsaved || Object.keys(unsavedFields).length) {
					saveSettings(features, draft, replaceUnsaved ? undefined : unsavedFields);
					unsavedFields = {}; replaceUnsaved = false;
				}
				await nsmaxFlushStorage(true);
				location.reload();
			} catch {
				save.disabled = false;
				save.removeAttribute("aria-busy");
				save.textContent = "重试保存并刷新";
				notify("保存失败，请检查油猴存储权限后重试。", "error");
			}
		});
		// 恢复默认：和其它改动一样立即保存（以前只改了面板里的草稿，关掉面板就丢了）
		reset.addEventListener("click", async () => {
			draft = normalizeSettings(features, {});
			const saved = await persist();
			render();
			if (saved !== false) notify("已恢复默认设置，刷新页面后全部生效。", "success");
		});
		clearCache.addEventListener("click", async () => {
			clearCache.disabled = true;
			clearCache.setAttribute("aria-busy", "true");
			clearCache.textContent = "正在清空…";
			try {
				clearCaches();
				await nsmaxFlushStorage(true);
				location.reload();
			} catch {
				clearCache.disabled = false;
				clearCache.removeAttribute("aria-busy");
				clearCache.textContent = "清空缓存";
				notify("清空缓存失败，请检查油猴存储权限后重试。", "error");
			}
		});
		exportButton.addEventListener("click", () => {
			const blob = new Blob([exportSettings(draft)], { type: "application/json" });
			const url = URL.createObjectURL(blob);
			const link = element$1("a");
			link.href = url;
			link.download = "nodeseek-max-settings.json";
			link.click();
			setTimeout(() => URL.revokeObjectURL(url), 1e3);
			notify("已导出配置（不含密钥和历史）。", "success");
		});
		importButton.addEventListener("click", () => file.click());
		// 导入：和其它改动一样立即保存
		file.addEventListener("change", async () => {
			const selected = file.files?.[0];
			if (!selected) return;
			importButton.disabled = true;
			importButton.setAttribute("aria-busy", "true");
			importButton.textContent = "正在导入…";
			try {
				if (selected.size > 1e6) throw new Error("配置文件不能超过 1 MB");
				draft = parseSettings(features, await selected.text());
				if (await persist() === false) throw new Error("配置没有写入脚本管理器，请重试");
				render();
				notify("已导入配置，刷新页面后全部生效。", "success");
			} catch (error) {
				notify(nsmaxErrorText(error, "导入失败"), "error");
			} finally {
				file.value = "";
				importButton.disabled = false;
				importButton.removeAttribute("aria-busy");
				importButton.textContent = "导入配置";
			}
		});
		return {
			open,
			notify,
			stopUpdates: updates.stop
		};
	}
	function copyButton(ctx, value, label = "复制", iconOnly = false) {
		const button = document.createElement("button");
		button.type = "button";
		button.className = "nspp-copy-button";
		let timer;
		const show = (copied) => {
			const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
			icon.setAttribute("viewBox", "0 0 24 24");
			icon.setAttribute("width", "14");
			icon.setAttribute("height", "14");
			icon.setAttribute("fill", "none");
			icon.setAttribute("stroke", "currentColor");
			icon.setAttribute("stroke-width", "1.5");
			icon.setAttribute("stroke-linecap", "round");
			icon.setAttribute("stroke-linejoin", "round");
			icon.setAttribute("aria-hidden", "true");
			const path = document.createElementNS(icon.namespaceURI, "path");
			path.setAttribute("d", copied ? NSMAX_LINE_ICONS.check : NSMAX_LINE_ICONS.copy);
			icon.append(path);
			button.replaceChildren(icon);
			if (!iconOnly) button.append(document.createTextNode(copied ? "已复制" : label));
			button.dataset.copied = String(copied);
			button.setAttribute("aria-label", copied ? "已复制" : label);
		};
		show(false);
		ctx.signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
		button.title = label;
		button.setAttribute("aria-label", label);
		button.addEventListener("click", async () => {
			if (button.disabled) return;
			button.disabled = true;
			button.setAttribute("aria-busy", "true");
			try {
				await navigator.clipboard.writeText(value());
				if (!ctx.signal.aborted) {
					clearTimeout(timer);
					show(true);
					ctx.notify("复制成功");
					timer = setTimeout(() => show(false), 1600);
				}
			} catch {
				if (!ctx.signal.aborted) ctx.notify("复制失败，请手动选择文本复制");
			} finally {
				button.disabled = false;
				button.removeAttribute("aria-busy");
			}
		}, { signal: ctx.signal });
		return button;
	}
