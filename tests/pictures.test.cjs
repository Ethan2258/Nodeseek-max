"use strict";
// 2026-12-27：楼层和楼中楼里的图片。楼中楼里跟在「@某某 #楼号」后面的图以前只有 25px 高；图片加载失败时不留痕迹，只贴了一张图的楼层看着是空的
const test = require("node:test"), assert = require("node:assert/strict");
const { webkit, devices } = require("playwright"), { launch, open } = require("./harness.cjs"), P = require("./fixtures/pages.cjs");
const S = "https://www.nodeseek.com", HOST = "https://img.example.net/";
const seed = { "nspp:settings:www.nodeseek.com": { "attendance": { enabled: false }, "modern-theme": { font: "system" } } };
const desk = { viewport: { width: 1280, height: 900 }, seed };
const phone = { viewport: { width: 390, height: 844 }, device: { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } }, seed };
const ready = (page) => page.waitForFunction(() => performance.getEntriesByName("nsmax:deferred-start").length && !document.documentElement.hasAttribute("data-nsmax-mounting"));
const engines = (process.env.NSMAX_MOBILE_ENGINES || "chromium,webkit").split(",");
// 真站给没下好、没下成的图留 80 × 60（灰白格子）
const css = ".post-content .img-loading,.post-content .img-error{min-width:80px;min-height:60px}";
const at = (n, page = 1) => `<a href="/member?t=user${n}">@user${n}</a> <a href="/post-1000-${page}#${n}">#${n}</a> `;
const img = (name, alt = "") => `<img src="${HOST}${name}.png" alt="${alt}">`;
const sticker = '<img class="sticker" src="/static/image/sticker/ac/01.png" alt="ac01">';
const thread = (floors, mobile) => {
	const base = P.postPage({ mobile }), floor = /<li class="content-item" id="3">[\s\S]*?<\/li>/.exec(base)[0], uid = /href="\/space\/(\d+)"/.exec(floor)[1], name = /class="author-name">([^<]+)</.exec(floor)[1];
	const make = ([n, body]) => floor.replaceAll('id="3"', `id="${n}"`).replaceAll('href="#3"', `href="#${n}"`).replaceAll(">#3<", `>#${n}<`).replaceAll(`"/space/${uid}"`, `"/space/${20 + n}"`).replaceAll(name, `user${n}`)
		.replace(/<article class="post-content">[\s\S]*?<\/article>/, () => `<article class="post-content">${body.startsWith("<p>") ? body : `<p>${body}</p>`}</article>`);
	return base.replace(/<ul class="comments">[\s\S]*?<\/ul>/, () => `<ul class="comments">${floors.map(make).join("")}</ul>`);
};
// 图床：名字里带 宽x高 的照这个大小给，bad 开头的一直失败，late 开头的先失败、__ok 之后成功
const serve = (state = {}) => async (page) => {
	await page.route("**/sticker/ac/01.png", (route) => route.fulfill({ contentType: "image/svg+xml", body: "<svg xmlns='http://www.w3.org/2000/svg' width='50' height='50'><circle cx='25' cy='25' r='24' fill='#fa0'/></svg>" }));
	await page.route(HOST + "**", async (route) => {
		const name = new URL(route.request().url()).pathname.slice(1), size = /(\d+)x(\d+)/.exec(name);
		(state.asked ||= []).push(name);
		await new Promise((resolve) => setTimeout(resolve, 120));
		if (name.startsWith("bad") || name.startsWith("late") && !state.ok) return route.abort().catch(() => {});
		await route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns='http://www.w3.org/2000/svg' width='${size[1]}' height='${size[2]}'><rect width='100%' height='100%' fill='#6a8'/></svg>` }).catch(() => {});
	});
};

for (const engine of engines) {
	let browser;
	test.before(async () => { browser = engine === "webkit" ? await webkit.launch() : await launch(); });
	test.after(async () => { await browser?.close(); });
	const visit = async (options, run) => {
		const { context, page, errors } = await open(browser, S + "/post-1000-1", { css, ...options });
		try {
			await ready(page);
			await run(page);
			assert.deepEqual(errors, []);
		} finally { await context.close(); }
	};
	// 一张图和它同一段里的字：图的大小、在不在字的下面一行（under：离上面最后一行字多远）、是不是和字排在同一行（inline）、左边对不对齐
	const look = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("ul.comments article.post-content img")].map((el) => {
		const r = el.getBoundingClientRect(), p = el.closest("p"), words = document.createRange(), before = [], all = [];
		for (const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); walker.nextNode();) {
			const node = walker.currentNode;
			if (!node.data.trim()) continue;
			words.selectNodeContents(node);
			const lines = [...words.getClientRects()].filter((x) => x.width > 0);
			all.push(...lines);
			if (node.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) before.push(...lines);
		}
		const last = before.at(-1), name = (el.getAttribute("src").split("/").pop() || "").replace(/\.png$/, "");
		return [name, { w: Math.round(r.width), h: Math.round(r.height), under: last ? Math.round(r.top - last.bottom) : null, inline: all.some((x) => Math.min(x.bottom, r.bottom) - Math.max(x.top, r.top) > 8), left: Math.round(r.left - el.closest("article").getBoundingClientRect().left), top: r.top, bottom: r.bottom }];
	})));

	test(`${engine} 楼层和楼中楼里的图：贴在「@某某 #楼号」或字后面的大图单独成块、看得清；小图标、徽章、表情留在字里；同一段的两张图之间有缝`, async () => {
		const floors = [[1, "一级楼层"], [2, at(1) + img("a-900x500")], [3, at(1) + "你看这个 " + img("b-640x800") + " 是不是很离谱"], [4, at(2) + img("c-48x48") + " 小图标 " + sticker + " 表情 " + img("d-120x20") + " 徽章"], [5, `<p>${at(1)}看下面</p><p>${img("e-900x500")}</p>`],
			[10, at(99, 9) + img("f-300x200")], [11, "先说两句 " + img("g-300x200")], [12, img("h-300x200") + img("i-300x200")], [13, "徽章 " + img("j-120x20") + " 和图标 " + img("k-32x32") + " 在字里"]];
		for (const [name, options, mobile] of [["电脑", desk, false], ["手机", phone, true]]) await visit({ ...options, html: thread(floors, mobile), beforeNavigate: serve() }, async (page) => {
			// 楼中楼默认收起一部分：全部展开再量
			await page.waitForSelector("li[id='1'] .nsmax-nested-replies > li[id='5']", { state: "attached" });
			await page.evaluate(() => { for (const button of document.querySelectorAll(".nsmax-fb-foot :is(button, a)")) if (/展开/.test(button.textContent)) button.click(); for (const el of document.querySelectorAll("ul.comments img")) el.loading = "eager"; });
			await page.waitForFunction(() => [...document.querySelectorAll("ul.comments img")].every((el) => el.complete && el.naturalWidth), null, { timeout: 5e3 });
			await page.waitForTimeout(400);
			const s = await look(page), say = name + " " + JSON.stringify(s);
			// 楼中楼：最宽 320px；高的图电脑上最高 240px、手机上最高 360px
			for (const [key, w, h] of [["a-900x500", 900, 500], ["b-640x800", 640, 800], ["e-900x500", 900, 500]]) {
				assert.ok(s[key].h >= 100 && s[key].w <= 320 && s[key].h <= (mobile ? 360 : 240), key + " 看得清、不撑满屏：" + say);
				assert.ok(Math.abs(s[key].h - s[key].w * h / w) <= 1.5, key + " 没变形：" + say);
				assert.ok(s[key].left <= 1, key + " 靠左：" + say);
			}
			for (const key of ["a-900x500", "b-640x800", "f-300x200", "g-300x200"]) assert.ok(!s[key].inline && s[key].under >= 0 && s[key].under <= 14, key + " 在字的下面一行，离得不远：" + say);
			for (const key of ["c-48x48", "d-120x20", "01"]) assert.ok(s[key].h <= 26 && s[key].h >= 18 && s[key].inline, key + " 留在字里：" + say);
			for (const key of ["j-120x20", "k-32x32"]) assert.ok(s[key].h === Number(key.split("x")[1]) && s[key].inline, key + " 留在字里，原大小：" + say);
			assert.equal(s["f-300x200"].w, 300, say);
			assert.ok(s["i-300x200"].top - s["h-300x200"].bottom >= 6, "两张图之间有缝：" + say);
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "没有撑出横向滚动");
		});
	});

	test(`${engine} 图片没加载出来：原来的位置写明「图片没加载出来」和图床，能看原图；点「重试」成功就换成图；表情不管`, async () => {
		const floors = [[1, "一级楼层"], [2, at(1) + img("bad-2")], [10, img("late-300x200", "报价")], [11, `<p>前面</p><p><a href="https://example.com/x">${img("bad-3")}</a></p><p>后面</p>`], [12, img("bad-4") + " 字 " + sticker.replace("01.png", "404.png")]];
		for (const [name, options, mobile] of [["电脑", desk, false], ["手机", phone, true]]) {
			const state = {};
			await visit({ ...options, html: thread(floors, mobile), beforeNavigate: serve(state) }, async (page) => {
				await page.waitForFunction(() => document.querySelectorAll(".nsmax-image-broken").length >= 4, null, { timeout: 6e3 });
				await page.waitForTimeout(300);
				const s = await page.evaluate(() => [...document.querySelectorAll(".nsmax-image-broken")].map((el) => {
					const r = el.getBoundingClientRect(), a = el.querySelector("a");
					return { floor: el.closest("li.content-item").id, text: el.textContent.replace(/\s+/g, " ").trim(), w: Math.round(r.width), h: Math.round(r.height), href: a.href, target: a.target, rel: a.rel, nested: !!el.parentElement.closest("a"), broken: [...el.closest("article").querySelectorAll("img[data-nsmax-broken]")].every((x) => !x.checkVisibility()), fits: r.right <= innerWidth };
				}));
				assert.deepEqual(s.map((x) => x.floor).sort(), ["10", "11", "12", "2"], name + JSON.stringify(s));
				for (const x of s) {
					assert.match(x.text, /图片没加载出来/, JSON.stringify(x));
					assert.match(x.text, /img\.example\.net/, "写明是哪个图床：" + JSON.stringify(x));
					assert.ok(x.h >= 24 && x.h <= 44 && x.w > 120 && x.fits, name + JSON.stringify(x));
					assert.ok(x.broken && !x.nested && x.target === "_blank" && /noopener/.test(x.rel) && x.href.startsWith("https://img.example.net/"), JSON.stringify(x));
				}
				// 再失败：还在，能再点；成功：换成图
				const retry = page.locator("li[id='10'] .nsmax-image-broken button"), asked = () => state.asked.filter((x) => x.startsWith("late")).length, was = asked();
				await retry.click();
				await page.waitForTimeout(500);
				assert.equal(asked(), was + 1, "点一下重新要一次");
				assert.equal(await retry.isEnabled(), true);
				state.ok = true;
				await retry.click();
				await page.waitForFunction(() => { const el = document.querySelector("li[id='10'] article img"); return el.complete && el.naturalWidth && el.checkVisibility(); }, null, { timeout: 4e3 });
				await page.waitForTimeout(150);
				const after = await page.evaluate(() => { const li = document.getElementById("10"), el = li.querySelector("article img"); return { note: li.querySelectorAll(".nsmax-image-broken").length, w: el.offsetWidth, h: el.offsetHeight, alt: el.alt }; });
				assert.deepEqual(after, { note: 0, w: 300, h: 200, alt: "报价" });
			});
		}
	});

	// 「重试」成功以后，图上下的空、后面的换行、整段的样子，都和一次就加载出来的一样
	test(`${engine} 图片重试成功以后，排版和一次加载成功的一模一样；没点过「重试」的不会写「还是没加载出来」`, async () => {
		const floors = [[1, "字在前面<br>" + img("late-300x200") + "<br>字在后面"], [2, img("late-301x200")], [3, "只坏一次 " + img("bad-1") + " 完"]];
		// 有的浏览器轮到整理时图已经失败、报错的事件却还排着队：脚本自己查出来一次、事件又来一次，不能把第二次当成「重试又失败」
		const init = `(() => { if (window.top !== window) return; const decode = HTMLImageElement.prototype.decode; HTMLImageElement.prototype.decode = function () { if (/bad-1/.test(this.src)) { this.dispatchEvent(new Event("error")); setTimeout(() => this.dispatchEvent(new Event("error")), 30); return Promise.reject(new Error("坏图")); } return decode.call(this); }; })();`;
		const read = (page) => page.evaluate(() => ["1", "2"].map((id) => {
			const p = document.querySelector(`li[id='${id}'] article p`), el = p.querySelector("img"), top = p.getBoundingClientRect().top, r = el.getBoundingClientRect();
			return { p: Math.round(p.getBoundingClientRect().height), img: [r.top - top, r.width, r.height].map(Math.round), cls: p.className, box: [...el.attributes].map((a) => a.name).filter((n) => /^data-nsmax/.test(n) && n !== "data-nsmax-sized").sort().join(), brs: [...p.querySelectorAll("br")].map((br) => getComputedStyle(br).display) };
		}));
		const good = {}, state = { ok: true };
		for (const [when, ok] of [["一次成功", true], ["重试成功", false]]) {
			state.ok = ok;
			await visit({ ...desk, init, html: thread(floors), beforeNavigate: serve(state) }, async (page) => {
				await page.waitForSelector("li[id='3'] .nsmax-image-broken", { timeout: 6e3 });
				if (!ok) {
					await page.waitForFunction(() => document.querySelectorAll(".nsmax-image-broken").length === 3);
					state.ok = true;
					for (const id of ["1", "2"]) await page.locator(`li[id='${id}'] .nsmax-image-broken button`).click();
				}
				await page.waitForFunction(() => ["1", "2"].every((id) => document.querySelector(`li[id='${id}'] article img`).naturalWidth));
				await page.waitForTimeout(700);
				good[when] = await read(page);
				assert.match(await page.evaluate(() => document.querySelector("li[id='3'] .nsmax-image-broken").textContent), /^\s*图片没加载出来/, when);
			});
		}
		assert.deepEqual(good["重试成功"], good["一次成功"]);
	});

	test(`${engine} 图片没加载出来的说明不算楼层写的字：按关键词屏蔽评论时不会因为「重试」「原图」和图床地址把楼层藏掉`, async () => {
		const filter = { "nspp:settings:www.nodeseek.com": { ...seed["nspp:settings:www.nodeseek.com"], "content-filter": { enabled: true, comments: true, mode: "hide", keywords: "暂时用不到" } } };
		const floors = [[1, "看图 " + img("bad-1")], [2, "这个原图在哪里能找到"], [3, "普通的一层 " + '<img src="javascript:void 0" alt="">']];
		await visit({ ...desk, seed: filter, html: thread(floors), beforeNavigate: serve() }, async (page) => {
			await page.waitForSelector("li[id='1'] .nsmax-image-broken");
			// 换一批屏蔽词：每一层都重新匹配一遍
			await page.getByRole("button", { name: "关键词屏蔽", exact: true }).click();
			const pop = page.locator(".nsmax-pop[data-kind=keywords]");
			for (const word of ["原图", "重试", "example.net", "没加载出来"]) {
				await pop.getByRole("textbox", { name: "要屏蔽的关键词" }).fill(word);
				await pop.getByRole("button", { name: "添加", exact: true }).click();
			}
			await page.waitForFunction(() => document.querySelector("li[id='2']").hidden);
			assert.deepEqual(await page.evaluate(() => [1, 2, 3].map((id) => document.getElementById(id).hidden)), [false, true, false], "只藏自己写了「原图」的第 2 层");
			assert.equal(await page.evaluate(() => document.querySelectorAll("li[id='3'] .nsmax-image-broken").length), 0, "地址不是网址的图不给「原图」链接");
		});
	});

	test(`${engine} 图后面跟着换行：不多空出一行；外面包着链接的坏图，链接还点得到`, async () => {
		const floors = [[1, img("a-300x200") + "<br>图下面的字<br>" + img("b-300x200") + "<br>" + img("c-300x200")], [2, `<a href="https://example.com/x">${img("bad-1")}</a><br>坏图下面的字`]];
		for (const [name, options, mobile] of [["电脑", desk, false], ["手机", phone, true]]) await visit({ ...options, html: thread(floors, mobile), beforeNavigate: serve() }, async (page) => {
			await page.evaluate(() => { for (const el of document.querySelectorAll("ul.comments img")) el.loading = "eager"; });
			await page.waitForFunction(() => document.querySelectorAll(".nsmax-image-broken").length === 1 && [...document.querySelectorAll("li[id='1'] article img")].every((el) => el.naturalWidth), null, { timeout: 5e3 });
			await page.waitForTimeout(300);
			const s = await page.evaluate(() => {
				const line = (id, text) => { const words = document.createRange(), walker = document.createTreeWalker(document.querySelector(`li[id='${id}'] article`), NodeFilter.SHOW_TEXT); while (walker.nextNode()) if (walker.currentNode.data.includes(text)) { words.selectNodeContents(walker.currentNode); return words.getBoundingClientRect(); } };
				const [a, b, c] = [...document.querySelectorAll("li[id='1'] article img")].map((el) => el.getBoundingClientRect()), text = line(1, "图下面的字"), note = document.querySelector(".nsmax-image-broken"), below = line(2, "坏图下面的字");
				return { gaps: [text.top - a.bottom, b.top - text.bottom, c.top - b.bottom].map(Math.round), note: Math.round(below.top - note.getBoundingClientRect().bottom), links: [...note.querySelectorAll("a")].map((x) => x.href) };
			});
			assert.ok(s.gaps[0] >= 4 && s.gaps[0] <= 14 && s.gaps[1] >= 4 && s.gaps[1] <= 14 && s.gaps[2] === 6, name + JSON.stringify(s));
			assert.ok(s.note >= 0 && s.note <= 14, name + JSON.stringify(s));
			assert.deepEqual(s.links, [HOST + "bad-1.png", "https://example.com/x"], name);
		});
	});

	test(`${engine} 记得大小的小图标、徽章：没下好时就按原大小留在字里，下好以后什么都不挪`, async () => {
		const sizes = { "ico-48x48": "48x48", "tag-120x20": "120x20" };
		const floors = [[1, "图标 " + img("ico-48x48") + " 徽章 " + img("tag-120x20") + " 后面的字"], [2, at(1) + "图标 " + img("ico-48x48") + " 后面的字"]];
		const init = `if (window.top === window) localStorage.setItem("nsmax:image-sizes", ${JSON.stringify(JSON.stringify(Object.fromEntries(Object.entries(sizes).map(([key, size]) => [`${HOST}${key}.png`, size]))))});`;
		for (const [name, options, mobile] of [["电脑", desk, false], ["手机", phone, true]]) {
			let release;
			const gate = new Promise((resolve) => { release = resolve; });
			const beforeNavigate = (page) => page.route(HOST + "**", async (route) => { const [, w, h] = /(\d+)x(\d+)/.exec(route.request().url()); await gate; await route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'/>` }); });
			await visit({ ...options, html: thread(floors, mobile), init, beforeNavigate }, async (page) => {
				await page.waitForSelector("li[id='1'] > .nsmax-floor-box > .nsmax-nested-replies > li[id='2']");
				const read = () => page.evaluate(() => ({ loaded: [...document.querySelectorAll("ul.comments article img")].every((el) => el.complete && el.naturalWidth > 0), imgs: [...document.querySelectorAll("ul.comments article img")].map((el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); }), floors: [...document.querySelectorAll("ul.comments li.content-item")].map((el) => Math.round(el.getBoundingClientRect().height)) }));
				// 站点脚本跑起来会给没下好的图加上这两个类
				await page.evaluate(() => { for (const el of document.querySelectorAll("ul.comments article img")) el.classList.add("skeleton", "img-loading"); });
				const before = await read();
				release();
				await page.waitForFunction(() => [...document.querySelectorAll("ul.comments article img")].every((el) => el.complete && el.naturalWidth));
				await page.evaluate(() => { for (const el of document.querySelectorAll("ul.comments article img")) el.classList.remove("skeleton", "img-loading"); });
				await page.waitForTimeout(200);
				const after = await read();
				assert.deepEqual([before.loaded, after.loaded], [false, true], name);
				assert.deepEqual({ ...before, loaded: true }, after, name);
			});
		}
	});

	test(`${engine} 楼中楼里带表情的回复：深色和浅色一样高，名字和后面的字在同一条线上`, async () => {
		const floors = [[1, "一级楼层"], [2, at(1) + "先来一条"], [3, at(2) + "表情 " + sticker + " 后面的字"]];
		const read = {};
		for (const colorMode of ["light", "dark"]) await visit({ ...desk, colorScheme: colorMode, seed: { "nspp:settings:www.nodeseek.com": { ...seed["nspp:settings:www.nodeseek.com"], "modern-theme": { font: "system", colorMode } } }, html: thread(floors), beforeNavigate: serve() }, async (page) => {
			await page.waitForFunction(() => document.querySelector("li[id='3'] article img")?.naturalWidth);
			await page.waitForTimeout(200);
			read[colorMode] = await page.evaluate(() => {
				const li = document.querySelector("li[id='3']"), box = (el) => { const words = document.createRange(); words.selectNodeContents(el); return words.getBoundingClientRect(); };
				return { dark: document.documentElement.hasAttribute("data-nsmax-dark"), height: li.getBoundingClientRect().height, name: box(li.querySelector(".nsmax-fb-name")).bottom - box(li.querySelector(".nsmax-fb-to")).bottom };
			});
		});
		assert.deepEqual([read.light.dark, read.dark.dark], [false, true]);
		assert.equal(read.dark.height, read.light.height, JSON.stringify(read));
		assert.ok(Math.abs(read.dark.name) <= 1 && Math.abs(read.light.name) <= 1, JSON.stringify(read));
	});
}
