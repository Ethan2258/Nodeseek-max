"use strict";
// 仿站点自己的脚本（/static/js/index.*.js）在帖子页、列表页做的几件事，写法照 2026-12-27 从真站脚本里读到的：
//   - 每层先只有一个空占位 .comment-menu-mount；脚本跑起来以后，页面上排第几的楼层就取 comments 的第几条，new Vue(菜单) 换掉占位
//   - 排第几的楼层，头像就绑 comments 第几条的人：拦下链接，弹站点自己的资料卡；列表里的头像按 data-uid 绑，同样拦下链接
//   - 配置收在页面底部的 #temp-script 里，后面一段内联脚本解出来放到 __config__，再把它删掉
// 脚本单独一个文件，测试里可以让它晚到
const vm = require("node:vm");
const { userCardHtml } = require("./pages.cjs");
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
	// 回复框：填上「@某某 #楼号」，再把编辑器滚到眼前
	const compose = (vm, name) => {
		const row = rows()[vm.commentArrayIndex], md = document.querySelector(".md-editor"), input = md?.querySelector("textarea");
		acts.push([name, vm.commentId]);
		if (!input) return;
		input.value += "@" + row.poster.name + " #" + row.floorIndex + " ";
		input.dispatchEvent(new Event("input", { bubbles: true }));
		md.scrollIntoView();
	};
	const menu = {
		data: () => ({ logined: false, commentArrayIndex: null, isMe: false, floorIndex: null, collectionCount: null, likeCount: 0, dislikeCount: 0, upvoteCount: 0, canPin: false }),
		methods: {
			setIndex(n) {
				const row = rows()[n];
				Object.assign(this, { commentArrayIndex: n, isMe: row.poster.isMe, floorIndex: row.floorIndex, commentId: row.commentId, likeCount: row.likeCount, dislikeCount: row.dislikeCount, upvoteCount: row.upvoteCount, collectionCount: __config__.postData.collectionCount, logined: !!__config__.user });
				if (this.$el) this.patch();
			},
			items() {
				const act = (name) => () => acts.push([name, this.commentId]);
				return [
					["点赞", "good-one", this.upvoteCount, act("点赞")], ["加鸡腿", "chicken-leg", this.likeCount, act("加鸡腿")], ["反对", "bad-one", this.dislikeCount, act("反对")],
					this.floorIndex === 0 && ["收藏", "star-6negdgdk", this.collectionCount, act("收藏")],
					this.logined && ["", "quote", "引用", () => compose(this, "引用")],
					this.logined && this.isMe && ["", "edit", "编辑", act("编辑")],
					this.logined && !this.isMe && ["", "back", "回复", () => compose(this, "回复")]
				].filter(Boolean);
			},
			item([title, icon, text, run]) {
				const item = document.createElement("div");
				item.className = "menu-item";
				if (title) item.title = title;
				item.innerHTML = '<svg class="iconpark-icon"><use href="#' + icon + '"></use></svg><span></span>';
				item.lastChild.textContent = text;
				item.dataset.key = icon;
				item.addEventListener("click", run);
				return item;
			},
			// 数据换了：数字原地改，按钮不一样的才换
			patch() {
				const items = this.items();
				items.forEach((one, i) => {
					const old = this.$el.children[i];
					if (old?.dataset.key !== one[1]) old ? old.replaceWith(this.item(one)) : this.$el.append(this.item(one));
					else { const text = old.querySelector("span").firstChild; if (text.data !== String(one[2])) text.data = String(one[2]); }
				});
				while (this.$el.children.length > items.length) this.$el.lastChild.remove();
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
		commentId: 9000 + Number(id), floorIndex: Number(id), hot: false, pined: false, liked: false, disliked: false, upvoted: false, likeCount: 0, dislikeCount: 0, upvoteCount: 0,
		...comments[id], poster: { uid: Number(uid), name, isMe: Number(uid) === config.user?.member_id }
	}));
	const setter = `<script id="temp-script" type="application/json">${Buffer.from(JSON.stringify(config)).toString("base64")}</script><script>(() => { const el = document.getElementById("temp-script"); window.__config__ = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(el.textContent), (c) => c.charCodeAt(0)))); el.remove(); })()</script>`;
	// <head> 里留一段空脚本：真站这里也有脚本，解析器走到它会停一下，测试里的脚本才赶在 <body> 出现之前跑起来
	let out = html.replace(head, "<script></script>").replace(/<div class="comment-menu">(?:<div class="menu-item"[^>]*>[\s\S]*?<\/span><\/div>)+<\/div>/g, '<div class="comment-menu-mount"></div>');
	if (card) out = out.replace(userCardHtml, () => `<div id="usercard-me" class="skeleton"></div><template id="site-user-card">${userCardHtml}</template>`);
	return out.replace("</body>", () => `${setter}<script src="${SCRIPT_URL}"></script></body>`);
}
// before：站点脚本到之前要做的事（等一会儿、量位置）；这期间页面解析停在这个脚本上。不给就马上到
const serveSiteScript = (page, before) => page.route(SCRIPT_URL, async (route) => { await before?.(page); await route.fulfill({ status: 200, contentType: "application/javascript", body: siteScript }).catch(() => {}); });
module.exports = { sitePage, serveSiteScript, SCRIPT_URL };
