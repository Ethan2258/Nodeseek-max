/* ========================================================================
 * Part 1 · 外链跳转（基于 redirect 外链跳转 1.67.1，sakura-flutter，MIT）
 * 在 document-start 运行：命中中转页时隐藏页面并直接跳到目标地址。
 * 论坛模块会读取 nsmaxRedirecting，跳转进行中时不再启动。
 * ===================================================================== */
// 加载耗时打点（性能面板 / performance.getEntriesByType("mark") 里能看到）：脚本开始执行、同步部分结束
try { performance.mark("nsmax:start"); } catch {}
// 油猴注入时机（2026-10-18）：脚本开始执行时页面已经画过（有 first-paint 记录）或已经解析完，就是「页面画出来之后才注入」——
// 油猴默认的「Content Script API」（先从后台取脚本）就是这样，会先闪一下站点原来的样子。设置「关于」里显示，碰到几次后提示一次
var nsmaxLateInjection = (() => {
	try {
		return document.readyState !== "loading" || performance.getEntriesByType("paint").length > 0;
	} catch {
		return false;
	}
})();
var nsmaxRedirecting = false;
(function() {
	"use strict";
	var __defProp = Object.defineProperty;
	var __exportAll = (all, no_symbols) => {
		let target = {};
		for (var name in all) __defProp(target, name, {
			get: all[name],
			enumerable: true
		});
		if (!no_symbols) __defProp(target, Symbol.toStringTag, { value: "Module" });
		return target;
	};
	var $ = document.querySelector.bind(document);
	function warn(...args) {}
	warn.force = function(...args) {
		console.warn("%c      warn      ", "background: #ffa500; padding: 1px; color: #fff;", ...args);
	};
	function parse(href = location.href) {
		if (!href) return {};
		let search;
		try {
			const url = new URL(href);
			({search} = url);
			if (!search && url.hash.includes("?")) search = url.hash.split("?")[1];
		} catch {
			if (href.includes("?")) search = href.split("?")[1];
			else search = href;
		}
		return Object.fromEntries(new URLSearchParams(search));
	}
	var ready_state_exports = __exportAll({
		DOMContentLoaded: () => DOMContentLoaded,
		complete: () => complete,
		interactive: () => interactive,
		load: () => load,
		loading: () => loading
	});
	var pool = new Map([
		["loading", []],
		["interactive", []],
		["DOMContentLoaded", []],
		["complete", []],
		["load", []]
	]);
	var currentState = document.readyState;
	var execute = (readyState = currentState) => {
		currentState = readyState;
		for (const [state, functions] of pool) {
			while (functions.length) functions.shift()();
			if (readyState === state) break;
		}
	};
	var listening = false;
	var listen = () => {
		if (listening) return;
		listening = true;
		currentState = document.readyState;
		if (document.readyState !== "complete") {
			document.addEventListener("readystatechange", () => execute(document.readyState));
			window.addEventListener("DOMContentLoaded", () => execute("DOMContentLoaded"));
		}
		window.addEventListener("load", () => execute("load"));
	};
	var wrapper = (readyState, fn) => new Promise((resolve) => {
		listen();
		pool.get(readyState).push(function() {
			resolve(fn?.());
		});
		execute();
	});
	var loading = (fn) => wrapper("loading", fn);
	var interactive = (fn) => wrapper("interactive", fn);
	var DOMContentLoaded = (fn) => wrapper("DOMContentLoaded", fn);
	var complete = (fn) => wrapper("complete", fn);
	var load = (fn) => wrapper("load", fn);
	var weibo = async () => {
		let link = $(".open-url a[href]")?.href;
		link ||= await fetch(location.href).then((response) => response.headers.get("location"));
		return link;
	};
	var _unsafeWindow = (() => typeof unsafeWindow != "undefined" ? unsafeWindow : void 0)();
	var weixin$1 = () => {
		window.addEventListener("click", (event) => {
			const target = event.target;
			if (target.nodeName !== "A") return;
			if (target.id !== "js_view_source") return;
			const link = _unsafeWindow.msg_source_url;
			if (link) {
				event.stopPropagation();
				event.preventDefault();
				event.stopImmediatePropagation();
				window.open(link);
			}
		}, true);
	};
	var { atob } = window;
	var weixin = ({ query }) => {
		const { main_type, midpagecode } = query;
		switch (main_type) {
			case "2": {
				const url = new URL(location.href);
				url.searchParams.set("main_type", "1");
				location.replace(url.href);
				return;
			}
		}
		const MAGIC_KEY = atob(atob("Tmpjek56ZGhNbUZrWWpRMFpURTNZekZpTUdGa1lqSTBZalZqWmpKaVpERXlZek0wWkRsaU5UWmxNRFpqWTJRMlpHUTBZekk1TVdJME1qTmlOV0prTjJabU5tUmhZbVJqTlRVM1l6azVNbVkxWkRZd1pEZzVNbUkyT0Rjd1pqYzBOakV3TldNM05HRmhNalJqTXpBMk0yUTNOR1ExT1dJMFlXVTFOVFF6WldJM1lqSmtObVUwT1dOak1qYzNNMkZsTVRjM01UWTNNemcwTmpRM04ySmpOalppTTJNelltUTNPVE5sWkRJNFpEZGhaVE5rTnpZeE0yUm1ZVGRpWW1ReQ=="));
		if (midpagecode && midpagecode !== MAGIC_KEY && !window.cgiData?.url) {
			const url = new URL(location.href);
			url.searchParams.set("midpagecode", MAGIC_KEY);
			location.replace(url.href);
			return;
		}
		return { selector: ".weui-msg__text-area .ui-ellpisis-content p" };
	};
	var doc360 = () => {
		$("#artContent").addEventListener("click", (event) => {
			const { target } = event;
			const href = target.href;
			if (target.nodeName !== "A") return;
			if (!href) return;
			if (new RegExp(location.host).test(new URL(href).host)) return;
			event.stopPropagation();
			window.open(href);
		}, true);
	};
	function parseQQNTUrl(search) {
		for (const pair of search.replace(/^\?/, "").split("&")) {
			const eq = pair.indexOf("=");
			if (eq === -1 || pair.slice(0, eq) !== "url") continue;
			const raw = pair.slice(eq + 1);
			const value = /(%2f)$/i.test(raw) ? raw.slice(0, -3) : raw;
			return value ? decodeURIComponent(value) : void 0;
		}
	}
	var QQNT = () => parseQQNTUrl(location.search);
	var pixiv = ({ query }) => {
		let link;
		for (const [key, value] of Object.entries(query)) {
			try {
				link ||= new URL(key).href;
			} catch {}
			try {
				link ||= new URL(value).href;
			} catch {}
		}
		return { link };
	};
	function openExternalLink(event) {
		const target = event.target;
		if (!(target instanceof Element)) return;
		const link = target.closest("a.normal-external-link-icon[href]");
		if (!link) return;
		event.stopImmediatePropagation();
		event.preventDefault();
		window.open(link.href);
	}
	var linuxDo = () => {
		document.addEventListener("click", openExternalLink, true);
	};
	// NodeSeek / DeepFlood 的 /jump 中转页：遵循「内容增强 → 外链直达」开关（默认开启），
	// 并像论坛模块一样展开多层嵌套 /jump 与相对地址，避免被当作主机名解析。
	var forumJump = async () => {
		try {
			const api = typeof GM !== "undefined" ? GM : null;
			const settings = typeof GM_getValue === "function" ? await GM_getValue(`nspp:settings:${location.hostname}`, {}) : typeof api?.getValue === "function" ? await api.getValue(`nspp:settings:${location.hostname}`, {}) : {};
			const reading = settings?.["reading-content"];
			if (reading?.enabled === false || reading?.cleanLinks === false) return;
			let url = new URL(location.href);
			for (let i = 0; i < 3 && url.origin === location.origin && url.pathname === "/jump" && url.searchParams.has("to"); i++) url = new URL(url.searchParams.get("to"), location.origin);
			if (url.origin === location.origin && url.pathname === "/jump") return;
			return url.href;
		} catch {
			return;
		}
	};
	var sites = [
		{
			name: "简书",
			match: "www.jianshu.com/go-wild",
			parse: ({ query }) => query.url
		},
		{
			name: "知乎",
			match: "link.zhihu.com/",
			parse: ({ query }) => query.target
		},
		{
			name: "微博",
			match: /^t\.cn\//,
			readyState: "interactive",
			parse: weibo
		},
		{
			name: "微博",
			match: "weibo.cn/sinaurl",
			parse: ({ query }) => query.toasturl || query.u
		},
		{
			name: "QQ邮箱",
			match: [
				"mail.qq.com/cgi-bin/readtemplate",
				"mail.qq.com/cgi-bin/mail_spam",
				"wx.mail.qq.com/xmspamcheck/xmsafejump"
			],
			parse: ({ query }) => query.gourl || query.url
		},
		{
			name: "QQPC",
			match: /^c\.pc\.qq\.com\/middle(m|ct).html/,
			parse: ({ query }) => query.pfurl
		},
		{
			name: "QQNT",
			match: /^c\.pc\.qq\.com\/(pc|ios|android)\.html/,
			parse: QQNT
		},
		{
			name: "腾讯文档",
			match: "docs.qq.com/scenario/link.html",
			parse: ({ query }) => query.url
		},
		{
			name: "印象笔记",
			match: /^app\.yinxiang\.com\/OutboundRedirect/,
			parse: ({ query }) => query.dest
		},
		{
			name: "贴吧-旧版",
			match: /^jump2?\.bdimg\.com\/safecheck/,
			readyState: "interactive",
			parse: () => ({
				selector: ".warning_info a:nth-of-type(1)[href]",
				attr: "href"
			})
		},
		{
			name: "贴吧",
			match: "tieba.baidu.com/mo/q/checkurl",
			parse: ({ query }) => query.url
		},
		{
			name: "CSDN",
			match: "link.csdn.net/",
			parse: ({ query }) => query.target
		},
		{
			name: "YouTube",
			match: "www.youtube.com/redirect",
			parse: ({ query }) => query.q
		},
		{
			name: "微信",
			match: /^mp\.weixin\.qq\.com\/s\//,
			parse: weixin$1
		},
		{
			name: "微信2",
			match: /^weixin110\.qq\.com\/cgi-bin\/mmspamsupport-bin\/newredirectconfirmcgi/,
			readyState: "interactive",
			parse: weixin
		},
		{
			name: "微信3",
			match: /^mp\.weixin\.qq\.com\/mp\/readtemplate/,
			parse: ({ query }) => query.url
		},
		{
			name: "企业微信",
			match: "open.work.weixin.qq.com/wwopen/uriconfirm",
			parse: ({ query }) => query.uri
		},
		{
			name: "微信开放社区",
			match: "developers.weixin.qq.com/community/middlepage/href",
			parse: ({ query }) => query.href
		},
		{
			name: "开发者知识库",
			match: /^www\.itdaan.com\/link\//,
			readyState: "interactive",
			parse: () => ({ selector: ".safety-url" })
		},
		{
			name: "豆瓣",
			match: "www.douban.com/link2/",
			parse: ({ query }) => query.url
		},
		{
			name: "个人图书馆",
			match: /^www\.360doc.com\/content\//,
			readyState: "interactive",
			parse: doc360
		},
		{
			name: "Pixiv",
			match: "www.pixiv.net/jump.php",
			parse: pixiv
		},
		{
			name: "搜狗",
			match: /^m\.sogou\.com.*tc$/,
			parse: ({ query }) => query.url
		},
		{
			name: "Google",
			match: /^www\.google\..{2,7}url$/,
			parse: ({ query }) => query.url || query.q
		},
		{
			name: "站长之家",
			match: "www.chinaz.com/go.shtml",
			parse: ({ query }) => query.url
		},
		{
			name: "OSCHINA",
			match: "www.oschina.net/action/GoToLink",
			parse: ({ query }) => query.url
		},
		{
			name: "掘金",
			match: "link.juejin.cn/",
			parse: ({ query }) => query.target
		},
		{
			name: "pc6下载站",
			match: "www.pc6.com/goread.html",
			parse: ({ query }) => query.gourl
		},
		{
			name: "爱发电",
			match: [
				"afdian.net/link",
				"afdian.com/link",
				"ifdian.net/link"
			],
			parse: ({ query }) => query.target
		},
		{
			name: "Gitee",
			match: "gitee.com/link",
			parse: ({ query }) => query.target
		},
		{
			name: "天眼查",
			match: "www.tianyancha.com/security",
			parse: ({ query }) => query.target
		},
		{
			name: "爱企查",
			match: "aiqicha.baidu.com/safetip",
			parse: ({ query }) => query.target
		},
		{
			name: "企查查",
			match: "www.qcc.com/web/transfer-link",
			parse: ({ query }) => query.link
		},
		{
			name: "优设网",
			match: "link.uisdc.com/",
			parse: ({ query }) => query.redirect
		},
		{
			name: "51CTO",
			match: "blog.51cto.com/transfer",
			parse: () => location.search.slice(1)
		},
		{
			name: "力扣",
			match: "leetcode.cn/link/",
			parse: ({ query }) => query.target
		},
		{
			name: "花瓣网",
			match: "huaban.com/go",
			readyState: "interactive",
			parse: () => {
				return JSON.parse($("#__NEXT_DATA__").textContent).props.pageProps?.data.link;
			}
		},
		{
			name: "飞书",
			match: /security\.feishu\.cn\/link\/safety(\/block_template)?/,
			parse: ({ query }) => query.target || query.url
		},
		{
			name: "Epic",
			match: /^redirect\.epicgames\.com\//,
			parse: ({ query }) => query.redirectTo
		},
		{
			name: "Steam",
			match: "steamcommunity.com/linkfilter/",
			parse: ({ query }) => query.url || query.u
		},
		{
			name: "语雀",
			match: /\.yuque\.com\/r\/goto(\/?)$/,
			parse: ({ query }) => query.url
		},
		{
			name: "牛客网",
			match: "hd.nowcoder.com/link.html",
			parse: ({ query }) => query.target
		},
		{
			name: "哔哩哔哩",
			match: ["game.bilibili.com/linkfilter/", "www.bilibili.com/york/link-middle-page/pc"],
			parse: ({ query }) => query.url || query.redirect_url
		},
		{
			name: "少数派",
			match: /^(niu\.)?sspai\.com\/link/,
			parse: ({ query }) => query.target
		},
		{
			name: "5ch",
			match: "jump.5ch.net/",
			parse: () => location.search.slice(1)
		},
		{
			name: "金山文档",
			match: "www.kdocs.cn/office/link",
			parse: ({ query }) => query.target
		},
		{
			name: "石墨文档",
			match: "shimo.im/outlink/black",
			parse: ({ query }) => query.url
		},
		{
			name: "urlshare",
			match: "google.urlshare.cn/umirror_url_check",
			parse: ({ query }) => query.url
		},
		{
			name: "酷安",
			match: "www.coolapk.com/link",
			parse: ({ query }) => query.url
		},
		{
			name: "网盘分享",
			match: "wpfx.org/go/",
			parse: ({ query }) => query.url
		},
		{
			name: "腾讯云开发者社区",
			match: "cloud.tencent.com/developer/tools/blog-entry",
			parse: ({ query }) => query.target
		},
		{
			name: "腾讯兔小巢",
			match: /^(support|txc)\.qq\.com\/products\/\d+\/link-jump$/,
			parse: ({ query }) => query.jump
		},
		{
			name: "云栖社区",
			match: "yq.aliyun.com/go/articleRenderRedirect",
			parse: ({ query }) => query.url
		},
		{
			name: "NodeSeek",
			match: ["www.nodeseek.com/jump", "www.deepflood.com/jump"],
			parse: forumJump
		},
		{
			name: "亿企查",
			match: "www.yiqicha.com/thirdPage",
			parse: ({ query }) => query.link
		},
		{
			name: "异次元软件",
			match: "www.iplaysoft.com/link/",
			readyState: "interactive",
			parse: () => ({ selector: "#targetUrl > a" })
		},
		{
			name: "HelloGitHub",
			match: "hellogithub.com/periodical/statistics/click",
			parse: ({ query }) => query.target
		},
		{
			name: "知更鸟",
			match: "zmingcx.com/go.html",
			parse: ({ query }) => query.target
		},
		{
			name: "巴哈姆特",
			match: "ref.gamer.com.tw/redir.php",
			parse: ({ query }) => query.url
		},
		{
			name: "ABABTOOLS",
			match: "ababtools.com/",
			parse: ({ query }) => query.url
		},
		{
			name: "阿里云帮助中心",
			match: "help.aliyun.com/redirect",
			parse: ({ query }) => query.targetUrl
		},
		{
			name: "LINUX DO",
			match: /^linux\.do\//,
			parse: linuxDo
		}
	];
	function hidePage() {
		if (!document.documentElement) return;
		const style = document.createElement("style");
		style.textContent = "html{visibility:hidden!important}";
		document.documentElement.append(style);
	}
	new class App {
		static #SAFE_PROTOCOLS = new Set(["http:", "https:"]);
		#sites;
		constructor(sites) {
			this.#sites = sites;
		}
		async run() {
			const hostPath = location.host + location.pathname;
			const site = this.#sites.find((s) => this.#matches(s.match, hostPath));
			if (!site) return;
			if (site.readyState) await ready_state_exports[site.readyState]();
			const ctx = this.#createContext();
			const redirection = await this.#resolve(site.parse, ctx);
			if (!redirection) return;
			nsmaxRedirecting = true;
			hidePage();
			window.stop();
			location.replace(redirection);
		}
		#matches(match, url) {
			return (Array.isArray(match) ? match : [match]).some((item) => {
				if (typeof item === "string") return item === url;
				if (item instanceof RegExp) return item.test(url);
				return false;
			});
		}
		#createContext() {
			let queryCache;
			return { get query() {
				return queryCache ??= parse();
			} };
		}
		async #resolve(parse$1, ctx) {
			const result = await parse$1(ctx);
			if (!result) return;
			if (typeof result === "string") return this.#sanitize(result);
			const { searchParam, link, selector, attr } = result;
			let redirection;
			if (searchParam) redirection = parse()[searchParam];
			else if (link) redirection = link;
			else if (selector) redirection = $(selector)?.[attr ?? "innerText"];
			return this.#sanitize(redirection);
		}
		#sanitize(input) {
			const raw = input?.trim();
			if (!raw) return;
			let url;
			for (const candidate of [raw, `http://${raw}`]) try {
				url = new URL(candidate);
				break;
			} catch {}
			if (!url) return;
			if (!App.#SAFE_PROTOCOLS.has(url.protocol)) {
				warn.force("不安全的重定向：", raw);
				return;
			}
			if (url.href === location.href) return;
			return url.href;
		}
	}(sites).run().catch(() => {});
})();

