	var defaults = [
		"感谢分享！",
		"学习了，感谢楼主。",
		"收藏了，之后仔细看看。",
		"感谢解答，问题解决了。",
		"这个方法很实用，感谢。",
		"请问方便补充一下具体配置吗？",
		"请问目前还有吗？",
		"祝早出！"
	];
	// 原生列表增强：列表里「最后回复」的相对时间每分钟刷新一次。
	// v1.8.0 去掉了「自动预读列表互动计数」和「鼠标停在列表行上读取计数」：读到的计数放进一个一直隐藏的操作条，页面上看不到，
	// 却每停一次就整页请求一次帖子（和卡片预览、悬停预加载叠在一起，停一下就是三次请求），浏览列表时容易触发站点限流。
	var listInteractions = {
		id: "list-interactions",
		title: "原生列表增强",
		group: "阅读",
		description: "列表里「最后回复」的相对时间每分钟自动刷新，鼠标停在时间上显示完整日期。",
		defaults: { enabled: true },
		mount(ctx) {
			const times = new Map();
			const seen = new WeakSet();
			const updateTime = (original, el) => {
				if (!el.isConnected) {
					times.delete(el);
					return;
				}
				const result = forumTime(original.value);
				if (result) {
					const text = document.documentElement.hasAttribute("data-nsmax-touch") ? compactForumDate(result.text) : result.text;
					if (el.textContent !== text) {
						if (el.childNodes.length === 1 && el.firstChild.nodeType === 3) el.firstChild.data = text;
						else el.textContent = text;
					}
					if (el.title !== result.full) el.title = result.full;
				}
			};
			const refreshTimes = () => {
				if (document.hidden) return;
				times.forEach(updateTime);
			};
			const timeTimer = setInterval(refreshTimes, 6e4);
			document.addEventListener("visibilitychange", refreshTimes, { signal: ctx.signal });
			const stop = ctx.watch(() => {
				ctx.root.querySelectorAll(".post-list-item:not(.topic-carousel-item) .info-last-comment-time").forEach((time) => {
					const target = time.matches("time") ? time : time.querySelector("time") || time;
					if (seen.has(target)) return;
					seen.add(target);
					const text = target.textContent || "";
					const value = [
						target.getAttribute("datetime"),
						target.getAttribute("title"),
						time.getAttribute("datetime"),
						time.getAttribute("title"),
						text
					].find((value) => value && forumTime(value));
					if (!value) return;
					const entry = {
						value,
						text,
						title: target.getAttribute("title")
					};
					times.set(target, entry);
					updateTime(entry, target);
				});
			});
			return () => {
				clearInterval(timeTimer);
				times.forEach((original, el) => {
					if (el.childNodes.length === 1 && el.firstChild.nodeType === 3) el.firstChild.data = original.text;
					else el.textContent = original.text;
					if (original.title === null) el.removeAttribute("title");
					else el.title = original.title;
				});
				stop();
			};
		}
	};
