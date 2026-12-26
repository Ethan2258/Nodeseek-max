"use strict";
// 2026-12-26 逐页走查修下来的细节：论坛设置各分页、星辰账簿、管理记录、时间写法、等级锁、资料卡未读数、设置面板
const test = require("node:test"), assert = require("node:assert/strict");
const { webkit, devices } = require("playwright"), { launch, open } = require("./harness.cjs"), P = require("./fixtures/pages.cjs");
const S = "https://www.nodeseek.com";
const seed = { "nspp:settings:www.nodeseek.com": { "attendance": { enabled: false }, "modern-theme": { font: "system" } } };
const desk = { viewport: { width: 1280, height: 900 }, seed };
const phone = (width = 390) => ({ viewport: { width, height: 844 }, device: { ...devices["iPhone 13"], viewport: { width, height: 844 } }, seed });
const ready = (page) => page.waitForFunction(() => performance.getEntriesByName("nsmax:deferred-start").length && !document.documentElement.hasAttribute("data-nsmax-mounting"));
const near = (a, b, d = 1) => Math.abs(a - b) <= d;
const engines = (process.env.NSMAX_MOBILE_ENGINES || "chromium,webkit").split(",");

for (const engine of engines) {
	let browser;
	test.before(async () => { browser = engine === "webkit" ? await webkit.launch() : await launch(); });
	test.after(async () => { await browser?.close(); });
	const visit = async (url, options, run) => {
		const { context, page, errors } = await open(browser, S + url, options);
		try {
			await ready(page);
			await run(page);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	};

	test(`${engine} 论坛设置的开关：圆钮在轨道里上下居中，标签和名字对齐，最后一行和别的行一样高`, async () => {
		for (const [name, device, mobile] of [["电脑", desk, false], ["手机", phone(), true]]) {
			await visit("/setting#preference", { ...device, html: P.settingTabPage("preference", { mobile }) }, async (page) => {
				await page.waitForSelector(".switch-wrapper .storage-tip");
				await page.waitForFunction(() => document.querySelector(".storage-tip")?.textContent !== "Local");
				const s = await page.evaluate(() => {
					const box = (e) => e.getBoundingClientRect(), mid = (e) => (box(e).top + box(e).bottom) / 2;
					return {
						rows: [...document.querySelectorAll(".configure-groups > .switch-wrapper")].map((row) => {
							const label = row.querySelector("label.switch"), track = row.querySelector(".slider"), circle = row.querySelector(".circle"), on = row.querySelector("input").checked;
							const inset = on ? box(track).right - box(circle).right : box(circle).left - box(track).left;
							return { height: box(row).height, fill: Math.abs(box(track).width - box(label).width) + Math.abs(box(track).height - box(label).height), dot: Math.abs(mid(circle) - mid(track)), inset, tip: Math.abs(mid(row.querySelector(".storage-tip")) - mid(row.firstElementChild)), gap: box(row.querySelector(".storage-tip")).left - box(row.firstElementChild).right };
						}),
						basis: (() => { const row = document.querySelector(".configure-groups > div:not(.switch-wrapper) > div"); return box(row.querySelector(".storage-tip")).left - box(row.firstElementChild).right; })()
					};
				});
				for (const row of s.rows) assert.ok(row.fill <= 1 && row.dot <= 1 && row.inset >= 1 && row.inset <= 6 && row.tip <= 1.5 && row.height >= 44, name + JSON.stringify(s));
				assert.ok(near(s.rows.at(-1).height, s.rows[0].height, 1.5), name + JSON.stringify(s));
				assert.ok(near(s.basis, s.rows[0].gap), name + "「夜间模式依据」和标签的距离与别的行一样：" + JSON.stringify(s));
			});
		}
	});

	test(`${engine} 论坛设置：没出错的提示、没开放的「确定」藏着；安全页的时间和小标题是中文，三个单选分得开`, async () => {
		await visit("/setting#security", { ...desk, html: P.settingTabPage("security") }, async (page) => {
			await page.waitForFunction(() => /前/.test(document.querySelector(".ip-list p")?.textContent || ""));
			const s = await page.evaluate(() => ({
				invalid: [...document.querySelectorAll(".pure-form-message.invalid")].filter((e) => e.offsetHeight).length,
				times: [...document.querySelectorAll(".ip-list p")].map((e) => e.textContent.trim()),
				heading: document.querySelector(".selector-right-side h2").textContent.trim(),
				gaps: [...document.querySelectorAll("label.pure-radio")].slice(1).map((e) => Math.round(e.getBoundingClientRect().left - e.previousElementSibling.getBoundingClientRect().right))
			}));
			assert.equal(s.invalid, 0, JSON.stringify(s));
			assert.deepEqual(s.times, ["8 分钟前", "2 小时前"]);
			assert.equal(s.heading, "最近登录的 IP 地址");
			assert.ok(s.gaps.length === 2 && s.gaps.every((gap) => gap >= 16), JSON.stringify(s));
		});
		// 站点把提示露出来（真出错了）时照样要看得见
		await visit("/setting#security", { ...desk, html: P.settingTabPage("security").replace('style="display: none;">密码不匹配', '>密码不匹配') }, async (page) => {
			assert.equal(await page.getByText("密码不匹配").isVisible(), true);
		});
	});

	test(`${engine} 论坛设置「联系方式」：「发送验证码」和输入框一样高、同一行，占位文字是中文，「解除绑定」是红字，没开放的那一行不显示`, async () => {
		for (const [name, device, mobile] of [["电脑", desk, false], ["手机", phone(), true]]) {
			await visit("/setting#contact", { ...device, html: P.settingTabPage("contact", { mobile }) }, async (page) => {
				await page.waitForSelector("button[data-nsmax-danger]", { state: "attached" });
				const s = await page.evaluate(() => {
					const box = (e) => e.getBoundingClientRect(), probe = document.createElement("i");
					probe.style.color = "var(--danger)";
					document.querySelector(".selector-right-side").append(probe);
					const danger = getComputedStyle(probe).color;
					probe.remove();
					const input = document.querySelector("fieldset > input"), send = document.querySelector("fieldset > button"), unbind = document.querySelector("button[data-nsmax-danger]");
					return { top: box(input).top - box(send).top, height: box(input).height - box(send).height, right: box(send).right - box(document.querySelector('.contact-form input[type="password"]')).right, holders: [...document.querySelectorAll("fieldset > input")].map((e) => e.placeholder), unbind: getComputedStyle(unbind).color === danger, solid: getComputedStyle(unbind).backgroundColor === "rgb(204, 52, 52)", phone: document.querySelector("[data-phone-actions]").offsetHeight };
				});
				assert.ok(near(s.top, 0) && near(s.height, 0) && near(s.right, 0), name + JSON.stringify(s));
				assert.deepEqual(s.holders, ["邮箱地址", "邮件里的验证码"]);
				assert.deepEqual([s.unbind, s.solid, s.phone], [true, false, 0], name + JSON.stringify(s));
			});
		}
	});

	test(`${engine} 论坛设置：和卡片标题重复的小标题不再写第二遍，「自定义style」写成中文；手机上「添加屏蔽」不折行`, async () => {
		for (const [tab, heading] of [["2fa", ".twofa-title"], ["homepage", ".selector-right-side h2"], ["preference", ".selector-right-side h2"]]) {
			await visit("/setting#" + tab, { ...desk, html: P.settingTabPage(tab) }, async (page) => {
				await page.waitForSelector(`${heading}[data-nsmax-dup-title]`, { state: "attached" });
				assert.equal(await page.locator(heading).isVisible(), false, tab);
			});
		}
		await visit("/setting#extend", { ...desk, html: P.settingTabPage("extend") }, async (page) => {
			await page.waitForSelector(".nsmax-setting-hint");
			assert.deepEqual(await page.evaluate(() => [document.querySelector("fieldset > h2").textContent.trim(), document.querySelector("textarea").placeholder]), ["自定义样式", "CSS 代码"]);
		});
		await visit("/setting#block", { ...phone(), html: P.settingTabPage("block", { mobile: true }) }, async (page) => {
			const s = await page.evaluate(() => {
				const box = (e) => e.getBoundingClientRect(), input = document.querySelector("#block_member_name"), add = input.nextElementSibling;
				return { height: box(input).height - box(add).height, table: box(document.querySelector(".block-list table")).right, del: box(document.querySelector(".block-list td button")).right, vw: innerWidth };
			});
			assert.ok(near(s.height, 0) && s.table <= s.vw && s.table - s.del <= 24, JSON.stringify(s));
		});
	});

	test(`${engine} 星辰账簿：一张卡片一行一条，标题、编号、时间是中文写法，变动分红绿；「加载更多」接上来的也一样`, async () => {
		for (const [name, device, mobile] of [["电脑", desk, false], ["手机", phone(320), true]]) {
			await visit("/stardust/list", { ...device, html: P.stardustPage({ mobile }) }, async (page) => {
				await page.waitForSelector("[data-nsmax-stardust]");
				await page.waitForFunction(() => /^编号/.test(document.querySelector(".stardust-meta > .id").textContent));
				await page.evaluate(() => {
					const list = document.querySelector(".stardust-list"), card = list.children[0].cloneNode(true);
					card.querySelector(".id").textContent = "ID: 7 ,";
					card.querySelector(".created-time").textContent = "2026/1/2 下午12:03:04";
					card.setAttribute("data-added", "");
					list.querySelector(".load-more").before(card);
				});
				await page.waitForFunction(() => document.querySelector("[data-added] .id").textContent === "编号 7");
				const s = await page.evaluate(() => {
					const box = (e) => e.getBoundingClientRect(), cards = [...document.querySelectorAll(".stardust-card")], color = (n) => getComputedStyle(cards[n].querySelector(".change")).color;
					const first = cards[0], text = (selector) => first.querySelector(selector).textContent;
					return {
						title: document.querySelector("[data-nsmax-stardust] > h1").textContent.trim(), meta: [text(".id"), text(".ref-id"), text(".comment-id"), text(".created-time")], tip: first.querySelector(".created-time").title,
						midnight: cards[1].querySelector(".created-time").textContent, noon: document.querySelector("[data-added] .created-time").textContent,
						size: parseFloat(getComputedStyle(first.querySelector(".change")).fontSize), plus: color(0), minus: color(2), stacked: cards.every((card, i) => !i || Math.abs(box(card).top - box(cards[i - 1]).bottom) < 1),
						members: box(first.querySelector(".stardust-members")).left < box(first.querySelector(".change")).left, over: document.documentElement.scrollWidth - innerWidth,
						more: getComputedStyle(document.querySelector(".load-more > button")).borderTopStyle, moreMid: (box(document.querySelector(".load-more > button")).left + box(document.querySelector(".load-more > button")).right) / 2 - (box(document.querySelector(".stardust-list")).left + box(document.querySelector(".stardust-list")).right) / 2
					};
				});
				assert.equal(s.title, "星辰账簿");
				assert.deepEqual(s.meta, ["编号 358498", "关联 10", "评论 15339595", "2026-12-26 16:40"]);
				assert.deepEqual([s.tip, s.midnight, s.noon], ["2026-12-26 16:40:45", "2026-12-26 00:07", "2026-01-02 12:03"]);
				assert.ok(s.more === "solid" && near(s.moreMid, 0) && s.size <= 16 && s.plus !== s.minus && s.stacked && s.members && s.over <= 0, name + JSON.stringify(s));
			});
		}
	});

	test(`${engine} 管理记录、签到、发帖页：右栏「我的通知」后面有未读数；管理记录、星辰账簿的时间写法统一，站点自己更新时跟着变`, async () => {
		// 这几页站点不给右栏，资料卡是脚本自己画的
		for (const [url, html] of [["/ruling", P.rulingPage()], ["/board", P.boardRealPage()], ["/new-discussion", P.newPostPage()]]) {
			await visit(url, { ...desk, html }, (page) => page.waitForFunction(() => [...document.querySelectorAll("#nsk-right-panel-container a")].some((a) => /^我的通知\s*[1-9]/.test(a.textContent.trim()))));
		}
		for (const [url, html, cell] of [["/stardust/list", P.stardustPage(), ".created-time"], ["/ruling", P.rulingPage().replaceAll(/<td>(\d{4})-(\d{2})-(\d{2})[^<]*<\/td><\/tr>/g, "<td>\n  2026/12/26 下午3:54:33\n </td></tr>"), ".ruling-log td:last-child"]]) {
			await visit(url, { ...desk, html }, async (page) => {
				await page.waitForFunction((cell) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(document.querySelector(cell).textContent), cell);
				// Vue 更新时写的是原来那个文字节点：节点换掉了，新内容就到不了页面上
				await page.evaluate((cell) => { document.querySelector(cell).firstChild.data = "2026/12/25 上午9:08:07"; }, cell);
				await page.waitForFunction((cell) => document.querySelector(cell).textContent === "2026-12-25 09:08", cell);
			});
		}
	});

	test(`${engine} 楼层「edited … ago」写成「编辑于 …」，和发布时间一个写法`, async () => {
		const stamp = (ms) => new Date(ms + 8 * 36e5).toISOString().slice(0, 19).replace("T", " ");
		const recent = Date.now() - 2.6 * 36e5;
		const html = P.postPage().replaceAll(/(<span class="date-created">[\s\S]*?<\/time><\/span>)/g, `$1 <span title="Edited ${stamp(recent)} by someone" class="date-updated">edited\n   2h 35min ago</span>`);
		await visit("/post-1000-1", { ...desk, html }, async (page) => {
			await page.waitForFunction(() => /^编辑于/.test(document.querySelector(".date-updated")?.textContent.trim() || ""));
			const s = await page.evaluate(() => { const el = document.querySelector(".date-updated"); return [el.textContent.trim(), el.title]; });
			assert.equal(s[0], "编辑于 2 小时前");
			assert.match(s[1], /^someone 编辑于 \d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
		});
	});

	test(`${engine} 个人主页列表：「私有」的锁不写成「Lv私有」，没写标题的帖子写「（没有标题）」`, async () => {
		await visit("/space/10#/discussions", { ...desk, html: P.spaceTopicsPage({}) }, async (page) => {
			await page.evaluate(() => {
				document.querySelector(".discussion-wrapper").innerHTML = '<div class="discussion-item"><a href="/post-4999-1"><span></span><span style="color:rgb(255,152,152)"><svg class="iconpark-icon"><use href="#lock"></use></svg> 私有</span></a><span></span></div><div class="discussion-item"><a href="/post-4998-1"><span>写了标题</span><span style="color:rgb(255,152,152)"><svg class="iconpark-icon"><use href="#lock"></use></svg> 3</span></a><span></span></div>';
			});
			await page.waitForSelector("span[data-nsmax-lock-level='私有']");
			await page.waitForSelector("span[data-nsmax-untitled]");
			const s = await page.evaluate(() => [...document.querySelectorAll(".discussion-item > a")].map((a) => {
				const lock = a.querySelector("span[data-nsmax-lock]"), title = a.querySelector(":scope > span:not([data-nsmax-lock])");
				return [getComputedStyle(lock, "::after").content, getComputedStyle(title, "::before").content];
			}));
			assert.ok(!/Lv/.test(s[0][0]), JSON.stringify(s));
			assert.equal(s[0][1], '"（没有标题）"');
			assert.ok(/Lv/.test(s[1][0]) && s[1][1] !== '"（没有标题）"', JSON.stringify(s));
		});
	});

	test(`${engine} 发帖页写「版块」；设置面板「关于」不再重复写版本号和「检查更新」，勾选项说明和文字分得开`, async () => {
		await visit("/new-discussion", { ...desk, html: P.newPostPage() }, async (page) => {
			await page.waitForFunction(() => document.querySelector('.topic-select label[for="category"]').textContent.trim() === "版块");
		});
		await visit("/", { ...desk, html: P.listPage() }, async (page) => {
			await page.getByRole("button", { name: "NodeSeek Max 设置", exact: true }).click();
			const host = page.locator("#nspp-settings");
			assert.equal(await host.getByRole("button", { name: "检查更新", exact: true }).count(), 1);
			const s = await page.evaluate(() => {
				const root = document.querySelector("#nspp-settings").shadowRoot || document.querySelector("#nspp-settings");
				return { about: /v\d+\.\d+\.\d+/.test(root.querySelector(".about-content > p").textContent), gaps: [...root.querySelectorAll(".check small")].map((e) => parseFloat(getComputedStyle(e).marginLeft)) };
			});
			assert.equal(s.about, false);
			assert.ok(s.gaps.length && s.gaps.every((gap) => gap >= 8), JSON.stringify(s));
		});
	});

	test(`${engine} 帖子页中等宽度：编辑过的楼层，时间和右边的操作胶囊不叠在一起；900px 起同一行、同一条中线；701–1000px 楼层和大标题左边对齐`, async () => {
		const edited = '<span title="Edited 2026-10-03 14:41:17 by x" class="date-updated">edited 98days ago</span>';
		const html = P.postPage({ realMeta: true }).replaceAll(/(<span class="date-created">(?:(?!<\/span>)[\s\S])*<\/span>)(?! <span title="Edited)/g, "$1 " + edited).replace('class="author-name">buyer</a>', 'class="author-name">buyer</a><span class="is-poster role-tag nsk-badge">楼主</span>');
		for (const width of [900, 1001, 1024, 1060, 1100, 1161, 1240, 1241, 1280]) {
			await visit("/post-1000-1", { ...desk, viewport: { width, height: 900 }, html }, async (page) => {
				await page.waitForSelector(".nsmax-op-actions");
				await page.waitForSelector("li.content-item > .nsmax-floor-actions");
				const rows = await page.evaluate(() => [...document.querySelectorAll(".nsk-post .content-item, ul.comments > li.content-item")].map((li) => {
					const box = (e) => e.getBoundingClientRect(), mid = (e) => (box(e).top + box(e).bottom) / 2;
					const actions = li.querySelector(":scope > .nsk-content-meta-info > .nsmax-op-actions") || li.querySelector(":scope > .nsmax-floor-actions"), updated = li.querySelector(".date-updated");
					return { gap: box(actions).left - box(updated).right, time: mid(li.querySelector(".content-info time")) - mid(actions), updated: mid(updated) - mid(actions), left: box(li.querySelector("article")).left - box(document.querySelector(".post-title h1")).left };
				}));
				for (const row of rows) assert.ok(row.gap >= 8 && near(row.time, 0, 1.5) && near(row.updated, 0, 1.5), width + JSON.stringify(rows));
				if (width <= 1000) for (const row of rows) assert.ok(near(row.left, 0), width + JSON.stringify(rows));
			});
		}
	});

	test(`${engine} 窄手机：通知页三个标签都有未读数（360px 起两位数）时，标题栏仍是一行；设置面板标题栏有版本号`, async () => {
		for (const width of [320, 360, 375, 390]) {
			const count = width < 360 ? 1 : 12;
			await visit("/notification", { ...phone(width), html: P.notificationPage({ mobile: true }), api: { "/api/notification/unread-count": [{ status: 200, body: { success: true, unreadCount: { all: count * 3, atMe: count, reply: count, message: count } } }] } }, async (page) => {
				await page.waitForFunction(() => [...document.querySelectorAll(".nsmax-message-tabs .nspp-messages-count")].filter((e) => e.offsetWidth).length === 3);
				const s = await page.evaluate(() => { const top = document.querySelector(".nspp-messages-top"), tabs = top.querySelector(".nsmax-message-tabs"); return { height: top.getBoundingClientRect().height, clipped: tabs.scrollWidth - tabs.clientWidth }; });
				assert.ok(s.height < 60 && s.clipped <= 0, width + JSON.stringify(s));
				if (width < 360) return;
				await page.getByRole("button", { name: "NodeSeek Max 设置", exact: true }).click();
				assert.equal(await page.locator("#nspp-settings .version").isVisible(), true, String(width));
			});
		}
	});
}
