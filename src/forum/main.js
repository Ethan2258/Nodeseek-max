	function main() {
		if (nsmaxRedirecting || document.getElementById("nspp-settings") || nsmaxIsChallengePage()) return;
		const loadingStyle = document.createElement("style");
		loadingStyle.textContent = loading_default.replaceAll("[aria-busy=\"true\"]", ":is([class*=\"nspp-\"], [data-nspp-resolve], [data-nspp-copy], [data-nspp-ai], [data-nspp-ai-test])[aria-busy=\"true\"]");
		document.head.append(loadingStyle);
		const tools = document.createElement("div");
		tools.id = "nspp-tools";
		tools.setAttribute("aria-label", "NodeSeek Max");
		const toolsObserver = new MutationObserver(() => nsmaxSyncToolsVisible(tools));
		toolsObserver.observe(tools, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
		const page = location.pathname;
		const isPost = /^\/post-\d+/.test(page);
		const isEditor = isPost || /^\/(?:new|edit)-discussion/.test(page);
		const isForum = isPost || page === "/" || page === "/search" || /^\/(?:page-\d+|categories\/|award(?:\/|$))/.test(page);
		// 签到排行、管理记录：原站没有右栏，脚本补一个（资料卡 + 今日热门 + 最近浏览），和列表页一样主栏 + 260px 右栏
		// 发帖页也补右栏（照 sb.sb /t/new/）
		const isSide = nsmaxSidePage(page) || nsmaxNewPostPage(page);
		if (isSide) nsmaxTry("nsmaxPrepareSidePage", nsmaxPrepareSidePage);
		const isNotification = page === "/notification";
		const isSetting = /^\/setting(?:\/|$)/.test(page);
		const isSpace = /^\/space\/\d+\/?$/.test(page);
		const isPeople = isSpace || /^\/fans\/?$/.test(page);
		if (!isNotification && !isSetting) {
			document.body.append(tools);
			nsmaxSyncToolsVisible(tools);
		}
		const features = [
			requestSettings$1,
			modernTheme,
			leanUiFeature,
			...readingFeatures.filter((feature) => (isForum || isEditor || feature.id === "reading-content")),
			...filteringFeatures.filter((feature) => !(isNotification || isSetting) || feature.id === "content-filter"),
			...actionFeatures.filter((feature) => feature.id === "attendance" ? !(isNotification || isSetting) : isEditor ? ["compose", "image-upload"].includes(feature.id) : false),
			...(isForum ? [hotRankings, recentVisitsFeature, personHoverFeature, myRepliesFeature, readPostsFeature] : isSide ? [hotRankings, recentVisitsFeature, personHoverFeature] : []),
			...(isNotification ? [messagesFeature, personHoverFeature] : []),
			...(isPeople && !isSide ? [personHoverFeature] : []),
			...serviceFeatures.filter((feature) => feature.id === "instant-pages" ? true : !(isNotification || isSetting)),
			...(!(isNotification || isSetting) ? relationshipFeatures : []),
			...(isEditor ? [codeHighlight] : []),
			...(!/^\/(?:new|edit)-discussion/.test(page) && !isNotification && !isSetting ? [postPreview] : []),
			...(isForum ? [listInteractions] : []),
			sidebarNav
		];
		if (new Set(features.map((feature) => feature.id)).size !== features.length) throw new Error("重复功能 ID");
		// 设置面板展示全部可用模块；运行时仍按页面类型裁剪启动链，打开面板不会触发额外请求。
		const settingsFeatures = [
			requestSettings$1,
			modernTheme,
			...readingFeatures,
			...filteringFeatures,
			...actionFeatures.filter(feature => ["compose", "image-upload", "attendance"].includes(feature.id)),
			hotRankings,
			...serviceFeatures,
			...relationshipFeatures,
			codeHighlight,
			postPreview,
			sidebarNav,
			leanUiFeature,
			recentVisitsFeature,
			myRepliesFeature,
			readPostsFeature,
			personHoverFeature,
			activityTagsFeature,
			messagesFeature
		];
		let settingsUI;
		let lastNotice = { message: "", at: 0 };
		const ui = {
			open: () => (settingsUI ||= mountSettings(settingsFeatures)).open(),
			// 各模块的提示（复制成功、签到成功、已转账……）：sb.sb 的深色小条（以前设置面板没打开过时只写进控制台，看不到）。
			// 同一句话 8 秒内只提示一次（某个模块反复出错时不会一直挂着）
			notify: (message, type) => {
				const now = Date.now();
				if (message === lastNotice.message && now - lastNotice.at < 8e3) return;
				lastNotice = { message, at: now };
				nsmaxToast(message, { error: type === "error" });
			},
			stopUpdates: () => settingsUI?.stopUpdates()
		};
		GM_registerMenuCommand$1("NodeSeek Max 设置", ui.open);
		// 设置按钮在页面解析阶段已经放进顶栏（nsmaxPlaceHeaderButtons）；没放进去（精简顶栏关闭等）时放在顶栏末尾
		const settingsButton = nsmaxHeaderButtons().settings;
		settingsButton.addEventListener("click", ui.open);
		if (!settingsButton.isConnected) document.getElementById("nsk-head")?.append(settingsButton);
		GM_registerMenuCommand$1("NodeSeek Max：复制导航诊断信息", () => copyDiagnostics(ui.notify));
		const settings = loadSettings(features);
		if (nsmaxUserscriptsBridge && !nsmaxUserscriptsBridge.available) {
			// 页面禁止桥接时保留论坛原生编辑器，不对隐藏的原始 textarea 假装执行编辑或上传。
			if (settings.compose) settings.compose.enabled = false;
			if (settings["image-upload"]) settings["image-upload"].enabled = false;
		}
		// 列表时间刷新跟中文时间一样一直开着（2026-11-09 起没有开关），旧的独立开关不再起作用。
		if (settings["list-interactions"]) settings["list-interactions"].enabled = true;
		if (settings["modern-theme"]) settings["modern-theme"] = themeOptions();
		const stop = startFeatures(features, settings, ui.notify);
		requestAnimationFrame(revealAll);
		nsmaxLateInjectionHint();
		window.addEventListener("pagehide", (event) => {
			// 离页时媒体查询可能已停止匹配；在清理组件前按当前历史条目强制保存位置。
			nsmaxKeepTouchScroll.save?.(true);
			if (!event.persisted) {
				toolsObserver.disconnect();
				stop({ unloading: true });
				ui.stopUpdates();
			}
		});
	}
	try {
		performance.mark("nsmax:sync-end");
		nsmaxBootCost.on = false;
		performance.mark("nsmax:sync-gm", { detail: { ms: Math.round(nsmaxBootCost.gm * 10) / 10, calls: nsmaxBootCost.gmCalls } });
		performance.mark("nsmax:sync-css", { detail: { ms: Math.round(nsmaxBootCost.css * 10) / 10, calls: nsmaxBootCost.cssCalls } });
	} catch {}
	if (nsmaxPlainErrorPage) nsmaxPlainTextErrorPage();
	else if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", main, { once: true });
	else main();
})();
