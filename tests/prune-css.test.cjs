"use strict";
// 构建时去掉永远轮不到的声明（scripts/prune-css.mjs）：该删的删、兜底写法和条件更窄的留着（2026-11-27）
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const postcss = require("postcss");
const source = fs.readFileSync(path.join(__dirname, "..", "nodeseek-max.user.js"), "utf8");
// 和 build-sb.mjs 用同一个特异度算法
const optimize = {};
vm.runInNewContext(source.slice(source.indexOf("\tfunction nsmaxSplitTop"), source.indexOf("\tvar __create")), optimize);
// chunks：第几条规则（按出现顺序）放在哪一段，没写就是 base
const run = async (css, { chunks = [], wide = true } = {}) => {
	const { pruneOverridden } = await import("../scripts/prune-css.mjs");
	const root = postcss.parse(css);
	const order = [];
	root.walkRules((rule) => { order.push(rule); });
	const stats = pruneOverridden(root, (rule) => new Map(rule.selectors.map((selector) => [selector, chunks[order.indexOf(rule)] || "base"])), wide ? (selector) => optimize.nsmaxSpecificity(selector) : null);
	return { css: root.toString(), stats };
};

test("同一选择器后面又写了同一属性：前面那条删掉，删空的规则和 @media 一起去掉", async () => {
	assert.equal((await run(".a{color:red;margin:0}.a{color:blue}")).css, ".a{margin:0}.a{color:blue}");
	assert.equal((await run(".a{color:red}.b{x:1}.a{color:blue}")).css, ".b{x:1}.a{color:blue}");
	assert.equal((await run(".a{color:red;color:blue}")).css, ".a{color:blue}");
	assert.equal((await run("@media (max-width:700px){.a{color:red}}.a{color:blue}")).css, ".a{color:blue}");
	assert.equal((await run(".a{--x:1px}.a{--x:2px}")).css, ".a{--x:2px}");
	assert.equal((await run(".a{color:red}.a{color:blue!important}")).css, ".a{color:blue!important}");
	// 后面的值里有 var()：属性认识就一定接受
	assert.equal((await run(".a{height:100vh}.a{height:var(--h,100dvh)}")).css, ".a{height:var(--h,100dvh)}");
});

test("赢不了的情况都留着：!important、条件更窄、只盖住一部分选择器、后面的值是兼容写法、@keyframes 里", async () => {
	for (const css of [
		".a{color:red!important}.a{color:blue}",
		".a{color:red}@media (max-width:700px){.a{color:blue}}",
		"@media (hover:hover){.a{color:red}}@media (max-width:700px){.a{color:blue}}",
		".a,.b{color:red}.a{color:blue}",
		".a{height:100vh}.a{height:100dvh}",
		".a{background:#fff}.a{background:color-mix(in srgb,#fff 50%,#000)}",
		".a{width:100%}.a{width:-webkit-fill-available}",
		".a{width:100%}.a{width:stretch}",
		"@keyframes k{0%{color:red}0%{color:blue}}",
	]) assert.equal((await run(css)).css, css);
});

test("只差特异度垫片：特异度高的不管先后都赢，一样高的看先后；真的多了条件不算", async () => {
	const pad = "html[data-nsmax-theme]:is(:root,#x#x#x)";
	assert.equal((await run(`html[data-nsmax-theme] .a{color:red}${pad} .a{color:blue}`)).css, `${pad} .a{color:blue}`);
	// 前面那条特异度更高：后面那条才是永远轮不到的
	assert.equal((await run(`${pad} .a{color:blue}html[data-nsmax-theme] .a{color:red}`)).css, `${pad} .a{color:blue}`);
	assert.equal((await run(".a:is(#x, *){color:blue}.a{color:red}")).css, ".a:is(#x, *){color:blue}");
	assert.equal((await run("html[data-nsmax-theme]:root:root:root .a{color:blue}html[data-nsmax-theme] .a{color:red}")).css, "html[data-nsmax-theme]:root:root:root .a{color:blue}");
	// 只认完全相同的选择器时不动
	const strict = `html[data-nsmax-theme] .a{color:red}${pad} .a{color:blue}`;
	assert.equal((await run(strict, { wide: false })).css, strict);
	for (const css of [".a{color:red}.a.b:is(#x, *){color:blue}", "html .a{color:red}html.dark:is(:root,#x#x#x) .a{color:blue}"]) assert.equal((await run(css)).css, css);
});

test("分段：它在的时候盖住它的那段一定注入了，靠先后定输赢的还要在同一张样式表里", async () => {
	// 后面那条在 base（每页都有）：页面段里的被盖住
	assert.equal((await run(".a{color:red}.a{color:blue}", { chunks: ["post"] })).css, ".a{color:blue}");
	// 后面那条在页面段、前面在 base：别的页面没有那段，留着
	assert.equal((await run(".a{color:red}.a{color:blue}", { chunks: ["base", "post"] })).stats.declarations, 0);
	// 前面在浮层段（晚注入的另一张样式表，层叠里排在后面）、后面在 base：特异度一样时前面那条反而赢，留着
	assert.equal((await run(".a{color:red}.a{color:blue}", { chunks: ["overlay", "base"] })).stats.declarations, 0);
	// 特异度更高就不看先后：浮层段里的被 base 段里特异度更高的盖住
	assert.equal((await run(".a{color:red}.a:is(#x, *){color:blue}", { chunks: ["overlay", "base"] })).css, ".a:is(#x, *){color:blue}");
	// 组合段「post+touch」被 post 段盖住：注入组合段时 post 段一定在；反过来不行
	assert.equal((await run(".a{color:red}.a{color:blue}", { chunks: ["post+touch", "post"] })).css, ".a{color:blue}");
	assert.equal((await run(".a{color:red}.a{color:blue}", { chunks: ["post", "post+touch"] })).stats.declarations, 0);
});

test("某个浏览器里 D 不在：D 所在规则里有别的拿不准的选择器、值是新写法或写错的单位、不带名字的 @layer、特异度算不准的伪类，前面那条都留着", async () => {
	for (const css of [
		// 顶层选择器列表有一条不认识，整条规则作废（Chrome 不认 -moz-、Safari 15.4 以前不认 :focus-visible、::picker() 只有新 Chrome 认）
		".a{color:red}.a,.b::-moz-selection{color:blue}",
		".a{color:red}.a,.b:focus-visible{color:blue}",
		"select{appearance:auto}select,select::picker(select){appearance:none}",
		// 不带名字的 @layer 每块单独一层，带 !important 时前面那层赢
		"@layer{.a{color:red!important}}@layer{.a{color:blue!important}}",
		// 新写法、不认识的单位
		".a{width:10px}.a{width:10pxx}",
		".a{width:50vw}.a{width:50vi}",
		".a{overflow-wrap:break-word}.a{overflow-wrap:anywhere}",
		".a{display:inline-flex}.a{display:inline flex}",
		".a::before{content:'x'}.a::before{content:'y' / ''}",
		".a{color:red}.a{color:revert-layer}",
		".a{white-space:nowrap}.a{white-space:collapse}",
		".a{background:linear-gradient(red,blue)}.a{background:linear-gradient(in oklab,red,blue)}",
		".a{background:linear-gradient(red,blue)}.a{background:linear-gradient(in hsl longer hue,red,blue)}",
		".a{font-size:12px}.a{font-size:math}",
		".a{--x:1px}.a{--x:}",
		// :nth-child(… of S) 浏览器还要加上 S 的特异度：前面那条 (1,2,0) 比后面 (0,2,0) 高，前面赢
		":nth-child(2 of .a:is(#x, *)){color:red}:nth-child(2 of .a){color:blue}",
		// :-webkit-any() 浏览器只算一个伪类：两条一样高，后面那条赢，也不能删
		":-webkit-any(.a:is(#x, *)){color:red}:-webkit-any(.a){color:blue}",
	]) assert.equal((await run(css)).css, css);
	// 和 s 一样的那条选择器拿不准不要紧（s 自己也一起作废）；带名字的 @layer 是同一层；一模一样的特殊伪类照常比
	assert.equal((await run(".a::placeholder{color:red}.a:is(#x, *)::placeholder{color:blue}")).css, ".a:is(#x, *)::placeholder{color:blue}");
	assert.equal((await run(".a:focus-visible{color:red}.a:focus-visible{color:blue}")).css, ".a:focus-visible{color:blue}");
	assert.equal((await run("@layer a{.a{color:red!important}}@layer a{.a{color:blue!important}}")).stats.declarations, 1);
	assert.equal((await run(":nth-child(2 of .a){color:red}:nth-child(2 of .a){color:blue}")).css, ":nth-child(2 of .a){color:blue}");
});

// 2026-12-02 清掉了脚本早就不生成的元素的样式（签名里的 Telegram 标签、旧的消息中心导航、顶栏「精华」、旧的统计卡片……共 40 个类名和属性）。
// 以后删功能时样式要一起删：主题源文件里一定要匹配上的 nsmax- / nspp- 类名和 data-nsmax- / data-nspp- 属性，脚本里都得有地方提到
// （生成它、查它都算；按 "前缀-" + 变量拼出来的也算）。原版 NodeSeek++ 等上游脚本（upstream/）生成的也算：用户没停用原版时，
// 主题靠这些样式把重复的面板藏起来、统一外观。:not() 里的、多个参数的 :is() / :where() 里的不算一定要匹配，不查
test("主题样式里一定要匹配上的脚本类名 / 属性，脚本里都有地方用到（没人生成的元素，样式就是死的）", () => {
	const sp = require("postcss-selector-parser");
	const files = [];
	(function walk(dir) { for (const name of fs.readdirSync(dir)) { const full = path.join(dir, name); if (fs.statSync(full).isDirectory()) walk(full); else if (name.endsWith(".js")) files.push(full); } })(path.join(__dirname, "..", "src"));
	files.push(path.join(__dirname, "..", "theme", "ui-runtime.js"));
	for (const name of fs.readdirSync(path.join(__dirname, "..", "upstream"))) if (name.endsWith(".user.js")) files.push(path.join(__dirname, "..", "upstream", name));
	const js = files.map((file) => fs.readFileSync(file, "utf8")).join("\n");
	// 整个名字要单独出现：nsmax-space-tg-btn 不能算 nsmax-space-tg 有人用，data-nsmax-x 也不能算 nsmax-x 有人用
	const mentions = (name) => new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`).test(js);
	const used = (token) => {
		if (mentions(token)) return true;
		if (token.startsWith("data-") && mentions(token.slice(5).replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase()))) return true;
		const parts = token.split("-");
		for (let i = parts.length - 1; i >= 2; i--) {
			const prefix = parts.slice(0, i).join("-") + "-";
			if (["${", "\" +", "\"+", "' +"].some((tail) => js.includes(prefix + tail))) return true;
		}
		return false;
	};
	const orphans = new Map();
	for (const name of ["design", "sb-adapter", "mobile", "messages", "tools", "settings", "header"]) {
		postcss.parse(fs.readFileSync(path.join(__dirname, "..", "theme", name + ".css"), "utf8")).walkRules((rule) => {
			if (rule.parent.type === "atrule" && /keyframes$/.test(rule.parent.name)) return;
			for (const selector of rule.selectors) sp((root) => root.walk((node) => {
				const token = node.type === "class" ? node.value : node.type === "attribute" ? node.attribute : "";
				if (!/^(?:nsmax|nspp|data-nsmax|data-nspp)-/.test(token) || used(token)) return;
				for (let arg = node.parent, pseudo = arg.parent; pseudo && pseudo.type === "pseudo"; arg = pseudo.parent, pseudo = arg.parent) if (pseudo.value === ":not" || pseudo.nodes.length > 1) return;
				orphans.set(token, `${name}.css：${selector.slice(0, 120)}`);
			})).processSync(selector);
		});
	}
	assert.deepEqual([...orphans].map(([token, where]) => `${token}（${where}）`), []);
});
