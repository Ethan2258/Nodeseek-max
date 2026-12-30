	// 深浅色：跟随站点（默认，不干预站点自己的切换）/ 浅色 / 深色 / 跟随系统。旧版的「跟随系统深色模式」开关等同于跟随系统。
	function nsmaxColorMode(options) {
		return [
			"light",
			"dark",
			"system"
		].includes(options?.colorMode) ? options.colorMode : options?.autoDark === true ? "system" : "site";
	}
	function nsmaxColorModeIsDark(mode, media) {
		return mode === "dark" || mode === "system" && (media || window.matchMedia("(prefers-color-scheme: dark)")).matches;
	}
	// 固定深浅色时 body 的两个类一起改：站点在 body 上同时挂 light-layout / dark-layout，只动 dark-layout 的话
	// 浅色模式下 body 会同时带着两个类（2026-11-09 在用户 Chrome 里看到），站点按 light-layout 写的样式和深色的打架
	function nsmaxSetBodyDark(body, dark) {
		if (body.classList.contains("dark-layout") !== dark) body.classList.toggle("dark-layout", dark);
		if (body.classList.contains("light-layout") === dark) body.classList.toggle("light-layout", !dark);
	}
	// 顶栏右上角：点深浅色按钮弹出「浅色 / 深色 / 跟随系统」菜单；旁边的漏斗按钮打开关键词屏蔽（帖子与用户过滤模块打开时才显示）。
	// 浮层挂在 body 上，固定在按钮下方右对齐；点外面、按 Esc、再点一次按钮都会关闭。
	// 帖子页楼层对齐（参考 sb.sb）：站点上主楼和回复外面包的层数不同，头像、名字、正文、签名、按钮各有各的缩进，左边对不齐。
	// 这里按语义标记——卡片（#nsk-left）、楼层（unit）、楼层头（head：头像 + 名字 + 时间 + 楼号）、头像、楼号，以及楼层到卡片之间的
	// 包装层——样式里统一成「头像一列 + 内容一列」：名字、正文、签名、按钮都从头像右边同一条线开始，标题、「全部回复」、每一层的
	// 头像都对齐卡片内边距。只加属性，不移动元素；页面解析阶段每解析一段就标记一次，之后站点加载的楼层由主题模块继续标记。
	var nsmaxPostLayoutAttributes = ["data-nsmax-pm", "data-nsmax-pm-card", "data-nsmax-pm-wrap", "data-nsmax-pm-flat", "data-nsmax-pm-meta", "data-nsmax-pm-av", "data-nsmax-pm-floor", "data-nsmax-pm-main", "data-nsmax-pm-menu"];
	// 帖子页（照 sb.sb）：标题上方加面包屑（首页 / 版块），标题右侧加浏览数与回复页数，回复卡片顶部加「N 条回复」标题栏。
	// 数据取自站点的 __config__.postData，页面解析早期拿不到的部分之后再补；可以重复调用，已加过的只更新不重复加。
	function nsmaxDecoratePost() {
		if (document.documentElement.dataset.nsmaxPage !== "post") return;
		const post = document.querySelector("#nsk-body-left .nsk-post");
		const title = post?.querySelector(":scope>.post-title");
		if (!title) return;
		const data = unsafeWindow$1.__config__?.postData || {};
		let crumb = post.querySelector(":scope>.nsmax-crumb");
		if (!crumb) {
			crumb = document.createElement("nav");
			crumb.className = "nsmax-crumb";
			crumb.setAttribute("aria-label", "当前位置");
			const home = document.createElement("a");
			home.href = "/";
			home.textContent = "首页";
			crumb.append(home);
			title.before(crumb);
		}
		if (crumb.childElementCount < 3) {
			const source = post.querySelector(".content-category a");
			const link = typeof data.categoryLink === "string" ? data.categoryLink : source?.getAttribute("href");
			const word = typeof data.categoryWord === "string" ? data.categoryWord : source?.textContent.trim();
			if (link && word) {
				const split = document.createElement("span");
				split.textContent = "/";
				const category = document.createElement("a");
				category.href = link;
				category.textContent = word;
				crumb.append(split, category);
			}
		}
		let stats = title.querySelector(":scope>.nsmax-post-stats");
		const views = Number(data.views);
		const viewsVal = (data.views !== void 0 && data.views !== null && Number.isFinite(views)) ? String(views) : "—";
		// 回复总数见 nsmaxPostReplyCount（以前在评论区文字里找第一个「N 条回复」，多页的帖子找到的是楼中楼框底的「共 1 条回复」）
		// 准确数还没拿到时写下限（「41+」），和 nsmaxShowPostReplyCount 写的一样（2026-12-27：以前这里写「—」、那边写「41+」，每轮整理来回改）
		const replyCount = nsmaxPostReplyCount();
		const replyFloor = replyCount === null ? nsmaxPostReplyFloor() : null;
		const repliesVal = replyCount !== null ? String(replyCount) : replyFloor !== null ? `${replyFloor}+` : "—";

		if (!stats) {
			stats = document.createElement("div");
			stats.className = "nsmax-post-stats";
			stats.innerHTML = `
				<span class="nsmax-post-stat-item" title="浏览量">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
					<span>${viewsVal}</span>
				</span>
				<span class="nsmax-post-stat-item" title="回复数">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
					<span></span>
				</span>
			`;
			nsmaxSetReplyStat(stats.querySelector(".nsmax-post-stat-item:last-child > span"), repliesVal);
			title.append(stats);
		} else {
			const items = stats.querySelectorAll(".nsmax-post-stat-item");
			if (items.length === 2) {
				const vSpan = items[0].querySelector("span");
				if (vSpan && vSpan.textContent.trim() !== viewsVal.trim()) vSpan.textContent = viewsVal;
				nsmaxSetReplyStat(items[1].querySelector("span"), repliesVal);
			}
		}
		const container = document.querySelector("#nsk-body-left .comment-container");
		const comments = container?.querySelector(":scope>ul.comments");
		if (!container || !comments) return;
		let heading = container.querySelector(".nsmax-reply-title");
		if (!heading) {
			heading = document.createElement("h2");
			heading.className = "nsmax-reply-title";
			const row = Array.from(container.children).find((child) => child !== comments && child.querySelector(":scope>.nsk-pager") && child.compareDocumentPosition(comments) & Node.DOCUMENT_POSITION_FOLLOWING);
			if (row) row.prepend(heading);
			else {
				const head = document.createElement("div");
				head.className = "nsmax-reply-head";
				head.append(heading);
				container.prepend(head);
			}
		}
		// 回复区标题栏右侧「直达底部」：跳到页面底部的回复框，光标放进去
		if (!heading.parentElement.querySelector(":scope > .nsmax-jump-reply")) {
			const jump = document.createElement("a");
			jump.className = "nsmax-jump-reply";
			jump.href = "#";
			jump.setAttribute("role", "button");
			jump.textContent = "直达底部";
			// 评论自动翻页时在前面的页上滚到底，下一页接上来又把回复框往下顶：没到最后一页就直接打开最后一页再定位（nsmaxGoReplyEnd）
			jump.addEventListener("click", (event) => {
				event.preventDefault();
				nsmaxGoReplyEnd();
			});
			heading.after(jump);
		}
		// 回复区标题栏「只看楼主」：只筛当前帖子，同一帖子翻页时记在这个标签页里（sessionStorage），不是全局设置
		let only = heading.parentElement.querySelector(":scope > .nsmax-owner-only");
		if (!only) {
			only = document.createElement("button");
			only.type = "button";
			only.className = "nsmax-owner-only";
			only.textContent = "只看楼主";
			only.setAttribute("aria-pressed", "false");
			only.addEventListener("click", () => {
				const on = only.getAttribute("aria-pressed") !== "true";
				try {
					if (on) sessionStorage.setItem(nsmaxOwnerOnlyKey(), "1");
					else sessionStorage.removeItem(nsmaxOwnerOnlyKey());
				} catch {}
				nsmaxApplyOwnerOnly(comments, only, on);
			});
			heading.after(only);
		}
		// 回复区标题栏「简洁模式」（sb.sb 帖子页同名开关）：经典布局（每层左边一栏作者、楼中楼）和简洁排法之间切换。
		// 照 sb.sb：简洁模式没有楼中楼，一层一层按顺序排（nsmaxGroupNestedReplies 摊平 / 收回）；打开时按钮写「退出简洁模式」。
		// 切换时以这个按钮为准保持滚动位置（上面的楼层变高变矮，按钮不跟着跳走）
		const layoutLabel = (simple) => {
			nsmaxSetText(layoutToggle, simple ? "退出简洁模式" : "简洁模式");
			nsmaxSetAttr(layoutToggle, "title", simple ? "回到默认的左右分栏和楼中楼" : "换成简洁版帖子风格：没有左边作者栏和楼中楼，一层一层按顺序排");
			if (layoutToggle.getAttribute("aria-pressed") !== String(simple)) layoutToggle.setAttribute("aria-pressed", String(simple));
		};
		let layoutToggle = heading.parentElement.querySelector(":scope > .nsmax-layout-toggle");
		if (!layoutToggle) {
			layoutToggle = document.createElement("button");
			layoutToggle.type = "button";
			layoutToggle.className = "nsmax-layout-toggle";
			layoutToggle.addEventListener("click", () => {
				const simple = document.documentElement.dataset.nsmaxPostLayout !== "simple";
				const before = layoutToggle.getBoundingClientRect().top;
				document.documentElement.dataset.nsmaxPostLayout = simple ? "simple" : "classic";
				try {
					if (simple) localStorage.setItem("nsmax:post-layout", "simple");
					else localStorage.removeItem("nsmax:post-layout");
				} catch {}
				layoutLabel(simple);
				nsmaxGroupNestedReplies();
				nsmaxDecorateFloorBoxes();
				nsmaxBuildAuthorColumns();
				const shift = layoutToggle.getBoundingClientRect().top - before;
				if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: "instant" });
			});
			(heading.parentElement.querySelector(":scope > .nsmax-jump-reply") || heading).after(layoutToggle);
		}
		layoutLabel(document.documentElement.dataset.nsmaxPostLayout === "simple");
		let ownerOnly = false;
		try {
			ownerOnly = sessionStorage.getItem(nsmaxOwnerOnlyKey()) === "1";
		} catch {}
		nsmaxApplyOwnerOnly(comments, only, ownerOnly);
		const { pages } = nsmaxPostPages();
		const text = replyCount !== null ? `${replyCount} 条回复` : pages > 1 ? `全部回复 · 共 ${pages} 页` : `${comments.querySelectorAll("li.content-item[id]").length} 条回复`;
		if (heading.textContent !== text) heading.textContent = text;
	}
	// 只看楼主：楼主自己的楼层标 data-nsmax-by-owner；楼主回复在别人楼层里（楼中楼）的，那一层标 data-nsmax-owner-context 留着当上下文；
	// 其余楼层由样式隐藏。这一页没有楼主回复时列表标 data-nsmax-owner-none，样式里显示一行提示。只在值不同时才写 DOM。
	function nsmaxOwnerOnlyKey() {
		return `nsmax:owner-only:${/^\/post-(\d+)/.exec(location.pathname)?.[1] || ""}`;
	}
	function nsmaxPostOwnerId() {
		const link = document.querySelector("#nsk-body-left .nsk-post .author-info a[href*='/space/']");
		return link?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1] || "";
	}
	function nsmaxApplyOwnerOnly(comments, button, on) {
		const owner = nsmaxPostOwnerId();
		const active = on && !!owner;
		if (button) {
			if (button.hidden !== !owner) button.hidden = !owner;
			if (button.getAttribute("aria-pressed") !== String(active)) button.setAttribute("aria-pressed", String(active));
		}
		nsmaxFlag(comments, "data-nsmax-owner-only", active);
		if (!active) {
			nsmaxFlag(comments, "data-nsmax-owner-none", false);
			return;
		}
		const items = Array.from(comments.querySelectorAll("li.content-item"));
		for (const item of items) {
			const uid = item.querySelector(".author-info a[href*='/space/']")?.getAttribute("href")?.match(/\/space\/(\d+)/)?.[1];
			nsmaxFlag(item, "data-nsmax-by-owner", uid === owner);
		}
		let shown = 0;
		for (const item of items) {
			const mine = item.hasAttribute("data-nsmax-by-owner");
			nsmaxFlag(item, "data-nsmax-owner-context", !mine && !!item.querySelector("li.content-item[data-nsmax-by-owner]"));
			if (mine) shown++;
		}
		nsmaxFlag(comments, "data-nsmax-owner-none", shown === 0);
	}
	function nsmaxMarkPostLayout() {
		nsmaxDecoratePost();
	}
	function nsmaxClearPostLayout() {
		document.documentElement.removeAttribute("data-nsmax-pm");
		const selector = nsmaxPostLayoutAttributes.map((name) => `[${name}]`).join(",");
		for (const element of document.querySelectorAll(selector)) for (const name of nsmaxPostLayoutAttributes) element.removeAttribute(name);
	}
