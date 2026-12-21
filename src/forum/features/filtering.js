	var filteringFeatures = [
		{
			id: "content-filter",
			title: "关键词与用户屏蔽",
			description: "关键词按包含匹配、不分大小写（写成 /正则/ 按正则匹配），作用于帖子标题与侧栏热榜，也可以同时匹配评论内容；用户按名称精确匹配。顶栏右上角的屏蔽按钮可以随时添加或删除关键词，立即生效。",
			group: "过滤",
			// v1.8.0：去掉了「高亮匹配的标题关键词」（隐藏时看不见、折叠展开和只高亮时本来就该高亮，现在自动处理）；
			// 「当前等级」数字框换成自动判断自己等级的勾选（以前要手填，升级后忘了改，能看的帖子也被藏掉）。
			defaults: {
				enabled: true,
				keywords: "",
				users: "",
				comments: false,
				mode: "hide",
				lockedAbove: false
			},
			fields: {
				mode: {
					label: "命中后",
					type: "select",
					options: [
						{
							label: "直接隐藏",
							value: "hide"
						},
						{
							label: "收成一行「已屏蔽」小条，点「显示」看原内容",
							value: "collapse"
						}
					]
				},
				lockedAbove: {
					label: "隐藏等级不够、打不开的帖子（按你当前的等级自动判断）",
					type: "text"
				},
				keywords: {
					label: "屏蔽关键词（每行一个，不分大小写；写成 /正则/ 按正则匹配）",
					type: "textarea"
				},
				comments: {
					label: "关键词也匹配评论内容（命中的楼层按「命中后」的方式处理）",
					type: "text"
				},
				users: {
					label: "屏蔽用户名（每行一个）",
					type: "textarea"
				}
			},
			mount(ctx) {
				// 以前选的「只高亮」（2026-11-09 去掉）：校验时已经被换回默认的「隐藏」，这里照原值改成更接近的「折叠」并存下
				try {
					if (GM_getValue$1(SETTINGS_KEY, {})?.["content-filter"]?.mode === "highlight") ctx.set("mode", "collapse");
				} catch {}
				let matchers = compileKeywordMatchers(ctx.get("keywords"));
				let users = filterLines(ctx.get("users"));
				// 站点黑名单里的人也一起藏（2026-10-18：屏蔽和站点的黑名单连在一起；名单由「站点黑名单」模块缓存）
				const official = new Set((featureState("official-blocklist")?.cache?.names || []).filter((name) => typeof name === "string"));
				const blockedUser = (name) => !!name && (users.includes(name) || official.has(name));
				let seen = new WeakSet();
				// 已处理的条目 → 还原函数；关键词变化时全部还原后重新匹配。
				const filtered = new Map();
				let hotHidden = 0;
				const blocks = (text) => !!text && matchers.some((matcher) => matcher.test(text));
				const highlightTitle = (anchor, undo) => {
					const words = matchers.filter((matcher) => matcher.plain).map((matcher) => matcher.plain);
					if (!words.length) return;
					const walker = document.createTreeWalker(anchor, NodeFilter.SHOW_TEXT);
					const nodes = [];
					while (walker.nextNode()) nodes.push(walker.currentNode);
					for (const node of nodes) {
						const text = node.data;
						const lower = text.toLowerCase();
						const ranges = [];
						for (const word of words) {
							let at = lower.indexOf(word);
							while (at >= 0) {
								ranges.push([at, at + word.length]);
								at = lower.indexOf(word, at + word.length);
							}
						}
						if (!ranges.length) continue;
						ranges.sort((a, b) => a[0] - b[0]);
						const fragment = document.createDocumentFragment();
						let offset = 0;
						for (const [from, to] of ranges) {
							if (from < offset) continue;
							fragment.append(text.slice(offset, from));
							const mark = document.createElement("mark");
							mark.textContent = text.slice(from, to);
							fragment.append(mark);
							offset = to;
						}
						fragment.append(text.slice(offset));
						const inserted = Array.from(fragment.childNodes);
						node.replaceWith(fragment);
						undo.push(() => {
							inserted[0]?.before(node);
							inserted.forEach((child) => child.remove());
						});
					}
				};
				// 折叠：原位置留一行「已屏蔽一条帖子：命中「关键词」」小条，右侧「显示 / 收起」小胶囊（样式见主题「关键词屏蔽」一节）。
				// 折叠时，展开后标题里命中的关键词会标出来；直接隐藏时不用标。
				// 2026-11-09 去掉了「只高亮」（屏蔽了却照常显示，和屏蔽的用途反着来）：以前存的「只高亮」按「折叠」处理
				const hiddenItems = new WeakSet();
				const filter = (item, anchor, reason) => {
					const undo = [];
					const mode = ctx.get("mode") === "hide" ? "hide" : "collapse";
					{
						hiddenItems.add(item);
						undo.push(() => hiddenItems.delete(item));
						const wasHidden = item.hidden;
						item.hidden = true;
						undo.push(() => {
							item.hidden = wasHidden;
						});
						if (mode === "collapse") {
							const placeholder = document.createElement(item.tagName === "LI" ? "li" : "div");
							placeholder.className = "nsmax-filtered";
							const label = document.createElement("span");
							label.className = "nsmax-filtered-label";
							label.textContent = `已屏蔽一条${item.matches(".content-item") ? "回复" : "帖子"}：${reason}`;
							const button = document.createElement("button");
							button.type = "button";
							button.className = "nsmax-filtered-toggle";
							button.textContent = "显示";
							button.setAttribute("aria-expanded", "false");
							button.addEventListener("click", () => {
								item.hidden = !item.hidden;
								button.setAttribute("aria-expanded", String(!item.hidden));
								button.textContent = item.hidden ? "显示" : "收起";
							}, { signal: ctx.signal });
							placeholder.append(label, button);
							item.before(placeholder);
							undo.push(() => placeholder.remove());
						}
					}
					if (anchor && mode !== "hide") highlightTitle(anchor, undo);
					return () => undo.reverse().forEach((fn) => fn());
				};
				const matched = (text) => text ? matchers.find((matcher) => matcher.test(text)) : void 0;
				// 自己的等级：页面配置里的 rank（0～6），没有时读侧栏原生资料卡里的「Lv N」；没登录或读不到时不按等级过滤
				const myLevel = () => {
					const rank = Number(unsafeWindow$1.__config__?.user?.rank);
					if (Number.isInteger(rank) && rank >= 0) return rank;
					const level = Number(document.querySelector("#nsk-right-panel-container .user-card .user-stat")?.textContent.match(/Lv\.?\s*(\d+)/)?.[1]);
					return Number.isInteger(level) ? level : NaN;
				};
				const changed = (type) => document.dispatchEvent(new CustomEvent(type));
				const process = (items) => {
					const level = ctx.get("lockedAbove") === true ? myLevel() : NaN;
					const comments = ctx.get("comments") === true;
					const before = filtered.size;
					items.forEach((item) => {
						if (seen.has(item)) return;
						seen.add(item);
						const anchor = item.querySelector(".post-title a");
						const author = item.querySelector(authorSelector)?.textContent?.trim() || "";
						const lock = item.querySelector("use[href=\"#lock\"]");
						const required = Number(lock?.closest("span")?.textContent?.match(/\d+/)?.[0] ?? NaN);
						const keyword = matched(anchor?.textContent || "") || !anchor && comments && matched(item.querySelector(".post-content")?.textContent || "");
						const reason = keyword ? `命中「${keyword.text}」` : blockedUser(author) ? `屏蔽的用户 ${author}` : Number.isFinite(level) && Number.isFinite(required) && required > level ? `需要 Lv${required}` : "";
						if (reason) filtered.set(item, filter(item, anchor, reason));
					});
					if (filtered.size !== before) changed("nsmax:filter-count");
				};
				const processAll = () => process(document.querySelectorAll(".post-list-item, .comments .content-item"));
				const reset = () => {
					filtered.forEach((undo) => undo());
					filtered.clear();
					seen = new WeakSet();
				};
				const rerun = () => {
					reset();
					processAll();
					changed("nsmax:filter-change");
				};
				// 顶栏「关键词屏蔽」弹窗与侧栏热榜通过它读写关键词；模块关闭时为 null，顶栏不显示屏蔽按钮。
				nsmaxContentFilter = {
					keywords: () => keywordLines(ctx.get("keywords")),
					setKeywords(list) {
						const before = keywordLines(ctx.get("keywords"));
						ctx.edit("keywords", (text) => nsmaxApplyLineEdits(keywordLines(text), before, list).join("\n"));
						matchers = compileKeywordMatchers(ctx.get("keywords"));
						rerun();
					},
					// 资料卡的「屏蔽」按钮用：读写屏蔽用户名单（和站点黑名单一起改，见 personHoverFeature）
					users: () => users.slice(),
					blocksUser: blockedUser,
					setUsers(list) {
						const before = filterLines(ctx.get("users"));
						ctx.edit("users", (text) => [...new Set(nsmaxApplyLineEdits(filterLines(text), before, list.filter(Boolean)))].join("\n"));
						users = filterLines(ctx.get("users"));
						rerun();
					},
					unblockOfficial(name) {
						if (official.delete(name)) rerun();
					},
					blockOfficial(name) {
						if (name && !official.has(name)) {
							official.add(name);
							rerun();
						}
					},
					comments: () => ctx.get("comments") === true,
					setComments(on) {
						ctx.set("comments", on === true);
						rerun();
					},
					blocks,
					// 自动翻页接上来的行 / 楼层：只看这几个，不把整个列表再过一遍
					apply: process,
					// 侧栏热榜用
					hides: blocks,
					count: () => Array.from(filtered.keys()).filter((item) => item.isConnected && hiddenItems.has(item)).length + hotHidden,
					reportHot(count) {
						if (count === hotHidden) return;
						hotHidden = count;
						changed("nsmax:filter-count");
					}
				};
				const stop = ctx.watch(processAll);
				changed("nsmax:filter-change");
				return () => {
					stop();
					reset();
					nsmaxContentFilter = null;
					changed("nsmax:filter-change");
				};
			}
		},
		{
			id: "user-notes",
			title: "用户备注",
			description: "仅保存在本机，用户名后显示备注；可在设置中编辑。",
			group: "用户",
			defaults: {
				enabled: true,
				notes: ""
			},
			fields: { notes: {
				label: "备注（每行 用户名=备注）",
				type: "textarea"
			} },
			mount(ctx) {
				const parse = (text) => new Map(String(text || "").split("\n").flatMap((line) => {
					const index = line.indexOf("=");
					return index > 0 ? [[line.slice(0, index).trim(), line.slice(index + 1).trim()]] : [];
				}));
				let notes = parse(ctx.get("notes"));
				let seen = new WeakSet();
				const added = [];
				const clear = () => {
					added.splice(0).forEach((el) => el.remove());
					seen = new WeakSet();
				};
				// 一条备注都没有时不用每轮整理都把整页作者名查一遍（2026-11-29：帖子页 100 层时每轮 4 倍降速下约 2ms）
				const process = () => notes.size && document.querySelectorAll(authorSelector).forEach((author) => {
					if (seen.has(author)) return;
					seen.add(author);
					const note = notes.get(author.textContent?.trim() || "");
					if (!note) return;
					const badge = document.createElement("span");
					badge.textContent = note;
					badge.title = `备注：${note}`;
					badge.className = "nspp-user-note";
					author.after(badge);
					added.push(badge);
				});
				const stop = ctx.watch(process);
				nsmaxUserNotes = {
					get: (name) => notes.get(String(name || "").trim()) || "",
					// 改一个人的备注：去掉他原来那一行，有内容就在末尾补一行「用户名=备注」；其他行（包括空行）原样保留
					set(name, note) {
						name = String(name || "").trim();
						note = String(note || "").replace(/\s+/g, " ").trim();
						if (!name || name.includes("=")) return false;
						// 在存储里最新的那份上改（别的标签页刚写的备注不被冲掉）
						ctx.edit("notes", (text) => {
							const lines = String(text || "").split("\n").filter((line) => {
								const index = line.indexOf("=");
								return !(index > 0 && line.slice(0, index).trim() === name);
							});
							while (lines.length && !lines.at(-1).trim()) lines.pop();
							if (note) lines.push(`${name}=${note}`);
							return lines.join("\n");
						});
						notes = parse(ctx.get("notes"));
						clear();
						process();
						return true;
					}
				};
				return () => {
					stop();
					clear();
					nsmaxUserNotes = null;
				};
			}
		}
	];
