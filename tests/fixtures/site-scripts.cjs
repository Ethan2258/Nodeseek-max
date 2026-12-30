"use strict";
// 仿站点自己的脚本（/static/js/index.*.js）在帖子页、列表页做的几件事，写法照 2026-12-27 从真站脚本里读到的：
//   - 每层先只有一个空占位 .comment-menu-mount；脚本跑起来以后，页面上排第几的楼层就取 comments 的第几条，new Vue(菜单) 换掉占位
//   - 排第几的楼层，头像就绑 comments 第几条的人：拦下链接，弹站点自己的资料卡；列表里的头像按 data-uid 绑，同样拦下链接
//   - 菜单的数据换了，下一个微任务才重画；重画时位置相同的按钮接着用同一个元素，只改站点自己写的那些（图标、字、点击），别人补上的 title 留着
//   - 编辑器（window.editor）有「发布评论 / 编辑评论 / 编辑帖子」几种状态：点「编辑」整个换成原来写的，点「回复」「引用」只往后面添字、不换状态
//   - 编辑器里写的字按帖子存成草稿（真站存在 IndexedDB，要过一会儿才落盘）：第一次改动马上存，之后 10 毫秒里的改动丢掉、不补存；编辑时写的也存在同一份里。
//     打开时晚一点放回来（window.__draftLate：晚多少毫秒），放进去的时候总是「发布评论」状态
//   - 提交：按钮灰着等回话（window.__saving：等多少毫秒），没成功（window.__refuse）按钮亮回来、草稿留着；成功就删掉草稿，编辑的把地址改成 #楼号 再刷新，
//     以后点「编辑」填进来的就是改过的。
//     成不成功都按回话来的时候的状态处理：保存编辑的回话还没来就换回「发布评论」，它去打开回话里没有的地址，到了 /NaN
//     新回复提交成功后跳到站点给的那一页的 #楼号，还是这一页的话也要再刷新一次（window.__posted：刚发出去的是第几楼）。
//     只有测试先设了 window.__drafts 才这样，别的测试不受上次留下的草稿影响
//   - 配置收在页面底部的 #temp-script 里，后面一段内联脚本解出来放到 __config__，再把它删掉
// 脚本单独一个文件，测试里可以让它晚到
const vm = require("node:vm");
const { userCardHtml, postPage } = require("./pages.cjs");
const SCRIPT_URL = "https://www.nodeseek.com/static/js/index.test.js";
const siteScript = `(() => {
	const acts = window.__acts = [], cards = window.__cards = [];
	function Vue(options = {}) {
		this.$options = Object.assign(Object.create(null), this.constructor.options, options);
		Object.assign(this, this.$options.data?.call(this));
		for (const [name, fn] of Object.entries(this.$options.methods || {})) this[name] = fn.bind(this);
		this.$parent = options.parent;
	}
	Vue.options = { components: {}, directives: {}, filters: {}, _base: Vue };
	Vue.prototype.$mount = function (el) { const box = this.$options.render.call(this); el.replaceWith(box); box.__vue__ = this; this.$el = box; return this; };
	Vue.prototype.$destroy = function () {};
	const rows = () => __config__.postData.comments;
	const md = document.querySelector(".md-editor"), input = md?.querySelector("textarea"), submit = md?.querySelector("button.submit");
	const words = { "new-comment": "发布评论", "edit-comment": "编辑评论", "edit-discussion": "编辑帖子" };
	let mode = "new-comment", editing = 0, shown = mode;
	const fill = (value) => { input.value = value; input.dispatchEvent(new Event("input", { bubbles: true })); };
	// 编辑主帖时最上面多一个标题框
	const titleBox = () => {
		document.querySelector(".title-input")?.remove();
		if (mode !== "edit-discussion") return;
		md.prepend(Object.assign(document.createElement("div"), { className: "title-input", innerHTML: '<input type="text" name="title" id="mde-title">' }));
		document.getElementById("mde-title").value = __config__.postData.title;
	};
	// 回复框：填上「@某某 #楼号」，再把编辑器滚到眼前
	const mention = (n) => { const row = rows()[n]; fill(input.value + "@" + row.poster.name + " #" + row.floorIndex + " "); md.scrollIntoView(); };
	if (input) {
		window.editor = {
			setMode(next) { mode = next; Promise.resolve().then(() => { if (shown !== mode) { submit.textContent = words[shown = mode]; titleBox(); } }); },
			edit(n) { editing = n; this.setMode(rows()[n].floorIndex ? "edit-comment" : "edit-discussion"); fill(rows()[n].markdown); md.scrollIntoView(); },
			reply: mention, quote: mention
		};
		submit?.addEventListener("click", () => acts.push(["提交 " + mode, mode === "edit-comment" ? rows()[editing].commentId : null, input.value]));
		if (window.__drafts) {
			const key = "site:draft:" + __config__.postData.postId;
			const old = localStorage.getItem(key), savedKey = "site:saved:" + __config__.postData.postId, saved = JSON.parse(localStorage.getItem(savedKey) || "{}");
			for (const row of rows()) if (saved[row.floorIndex]) row.markdown = saved[row.floorIndex].text;
			if (saved[0]) __config__.postData.title = saved[0].title;
			if (old) setTimeout(() => fill(old), window.__draftLate || 30);
			let busy = false;
			input.addEventListener("input", () => {
				if (busy) return;
				busy = true;
				setTimeout(() => { busy = false; }, 10);
				const value = input.value;
				setTimeout(() => value ? localStorage.setItem(key, value) : localStorage.removeItem(key), 5);
			});
			submit?.addEventListener("click", () => {
				const sent = mode, text = input.value, title = document.getElementById("mde-title")?.value;
				submit.disabled = true;
				setTimeout(() => {
					if (window.__refuse || !sent.startsWith("edit") && !window.__posted) submit.disabled = false;
					if (window.__refuse) return;
					localStorage.removeItem(key);
					if (sent.startsWith("edit")) localStorage.setItem(savedKey, JSON.stringify({ ...saved, [rows()[editing].floorIndex]: { text, title } }));
					setTimeout(() => {
						if (mode.startsWith("edit")) { location.hash = rows()[editing].floorIndex; location.reload(); }
						else if (sent.startsWith("edit")) location = NaN;
						else if (window.__posted) { location = location.pathname + "#" + window.__posted; location.reload(); }
					}, 10);
				}, window.__saving || 0);
			});
		}
	}
	const compose = (vm, name) => { acts.push([name, vm.commentId]); if (input) editor[{ "编辑": "edit", "引用": "quote", "回复": "reply" }[name]](vm.commentArrayIndex); };
	const menu = {
		data: () => ({ logined: false, commentArrayIndex: null, isMe: false, floorIndex: null, collectionCount: null, likeCount: 0, dislikeCount: 0, upvoteCount: 0, canPin: false }),
		methods: {
			setIndex(n) {
				const row = rows()[n];
				Object.assign(this, { commentArrayIndex: n, isMe: row.poster.isMe, floorIndex: row.floorIndex, commentId: row.commentId, likeCount: row.likeCount, dislikeCount: row.dislikeCount, upvoteCount: row.upvoteCount, collectionCount: __config__.postData.collectionCount, logined: !!__config__.user });
				if (this.$el) Promise.resolve().then(() => this.patch());
			},
			items() {
				const act = (name) => () => acts.push([name, this.commentId]);
				return [
					["点赞", "good-one", this.upvoteCount, act("点赞")], ["加鸡腿", "chicken-leg", this.likeCount, act("加鸡腿")], ["反对", "bad-one", this.dislikeCount, act("反对")],
					this.floorIndex === 0 && ["收藏", "star-6negdgdk", this.collectionCount, act("收藏")],
					this.logined && ["", "quote", "引用", () => compose(this, "引用")],
					this.logined && this.isMe && ["", "edit", "编辑", () => compose(this, "编辑")],
					this.logined && !this.isMe && ["", "back", "回复", () => compose(this, "回复")]
				].filter(Boolean);
			},
			item(one) {
				const item = document.createElement("div");
				item.className = "menu-item";
				item.innerHTML = '<svg class="iconpark-icon"><use></use></svg><span> </span>';
				item.addEventListener("click", () => item.__one[3]());
				this.put(item, one);
				return item;
			},
			// 站点只改它自己写过的：上次写了、这次没有的 title 才去掉
			put(item, one) {
				const [title, icon, text] = one, use = item.querySelector("use"), words = item.querySelector("span").firstChild;
				if (title) item.title = title; else if (item.__one?.[0]) item.removeAttribute("title");
				if (use.getAttribute("href") !== "#" + icon) use.setAttribute("href", "#" + icon);
				if (words.data !== String(text)) words.data = String(text);
				item.__one = one;
			},
			patch() {
				const items = this.items(), old = Array.from(this.$el.children).filter((el) => el.__one);
				items.forEach((one, i) => old[i] ? this.put(old[i], one) : this.$el.append(this.item(one)));
				for (const el of old.slice(items.length)) el.remove();
			}
		},
		render() { const box = document.createElement("div"); box.className = "comment-menu"; box.append(...this.items().map((one) => this.item(one))); return box; }
	};
	const card = document.getElementById("usercard-me");
	if (card) card.replaceWith(document.getElementById("site-user-card").content.cloneNode(true));
	Array.from(document.querySelectorAll(".content-item")).forEach((n, t) => { const vm = new Vue(menu); vm.setIndex(t); vm.$mount(n.querySelector(".comment-menu-mount")); });
	const stop = (uid) => (event) => { event.preventDefault(); cards.push(uid); };
	Array.from(document.querySelectorAll(".content-item")).forEach((n, e) => n.querySelector(".avatar-normal").addEventListener("click", stop(rows()[e].poster.uid)));
	Array.from(document.querySelectorAll(".post-list .avatar-normal")).forEach((n) => n.addEventListener("click", stop(Number(n.dataset.uid))));
	window.__siteReady = true;
	window.__onSiteReady?.();
})();`;
const floorPattern = /<(?:li|div) class="content-item" id="(\d+)">[\s\S]*?<a href="\/space\/(\d+)"[\s\S]*?class="author-name">([^<]+)</g;
// 把夹具页改成站点脚本跑起来之前的样子。comments：按楼号补充某一层的数据，如 { 2: { upvoteCount: 3 } }；card：登录后右栏先是一个空骨架
function sitePage(html, { comments = {}, card = false } = {}) {
	const head = /<script>window\.__config__ = [\s\S]*?<\/script>/.exec(html)[0];
	const config = vm.runInNewContext(`const window = {}; ${head.slice(8, -9)}; window.__config__`);
	if (config.postData) config.postData.comments = Array.from(html.matchAll(floorPattern), ([, id, uid, name]) => ({
		commentId: 9000 + Number(id), floorIndex: Number(id), markdown: `第 ${id} 楼原来写的`, hot: false, pined: false, liked: false, disliked: false, upvoted: false, likeCount: 0, dislikeCount: 0, upvoteCount: 0,
		...comments[id], poster: { uid: Number(uid), name, isMe: Number(uid) === config.user?.member_id }
	}));
	const setter = `<script id="temp-script" type="application/json">${Buffer.from(JSON.stringify(config)).toString("base64")}</script><script>(() => { const el = document.getElementById("temp-script"); window.__config__ = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(el.textContent), (c) => c.charCodeAt(0)))); el.remove(); })()</script>`;
	// <head> 里留一段空脚本：真站这里也有脚本，解析器走到它会停一下，测试里的脚本才赶在 <body> 出现之前跑起来
	let out = html.replace(head, "<script></script>").replace(/<div class="comment-menu">(?:<div class="menu-item"[^>]*>[\s\S]*?<\/span><\/div>)+<\/div>/g, '<div class="comment-menu-mount"></div>');
	if (card) out = out.replace(userCardHtml, () => `<div id="usercard-me" class="skeleton"></div><template id="site-user-card">${userCardHtml}</template>`);
	// 真站的输入框是脚本建的，返回时浏览器没有东西可以回填；这里写在页面里，要关掉
	out = out.replace('<textarea placeholder="说点什么…"', '<textarea autocomplete="off" placeholder="说点什么…"');
	return out.replace("</body>", () => `${setter}<script src="${SCRIPT_URL}"></script></body>`);
}
// before：站点脚本到之前要做的事（等一会儿、量位置）；这期间页面解析停在这个脚本上。不给就马上到。change：把脚本改一改再给（站点改版以后的样子）
const serveSiteScript = (page, before, change = (source) => source) => page.route(SCRIPT_URL, async (route) => { await before?.(page); await route.fulfill({ status: 200, contentType: "application/javascript", body: change(siteScript) }).catch(() => {}); });
// 有楼中楼、有热评顶在最前面的一页：5（热评）、1、2（回复 1）、3、4（回复 3，自己写的）、6（回复 2，也收进 1 的框里）、7、8
const thread = (options = {}) => {
	const base = postPage(options), floor = /<li class="content-item" id="3">[\s\S]*?<\/li>/.exec(base)[0], uid = /href="\/space\/(\d+)"/.exec(floor)[1], name = /class="author-name">([^<]+)</.exec(floor)[1], words = /<article class="post-content">([\s\S]*?)<\/article>/.exec(floor)[1];
	const at = (n) => `<a href="/space/${20 + n}">@user${n}</a> <a href="/post-1000-1#${n}">#${n}</a> `;
	const make = (n, body, id = 20 + n) => floor.replaceAll('id="3"', `id="${n}"`).replaceAll('href="#3"', `href="#${n}"`).replaceAll(">#3<", `>#${n}<`).replaceAll(`"/space/${uid}"`, `"/space/${id}"`).replaceAll(`data-uid="${uid}"`, `data-uid="${id}"`).replaceAll(`>${name}<`, `>${id === 1 ? "tester" : "user" + n}<`).replace(words, `<p>${body}</p>`);
	const long = "这一层写得长一点，长到一行放不下要折行：先说价格，再说线路，最后说说售后，一共要写满两行才行，不然看不出右边多出一排按钮以后正文会不会重新折行。";
	const list = options.floors ? options.floors(make, at, long) : [make(5, "热评"), make(1, "收了，私信你"), make(2, at(1) + long), make(3, "价格不错"), make(4, at(3) + "我也想要", 1), make(6, at(2) + "同求"), make(7, long), make(8, "帮顶")];
	return base.replace(/<ul class="comments">[\s\S]*?<\/ul>/, () => `<ul class="comments">${list.join("")}</ul>`);
};
module.exports = { sitePage, serveSiteScript, thread, SCRIPT_URL };
