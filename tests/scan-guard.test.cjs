"use strict";
// 整页整理的每一步都要单独兜着（2026-12-02，见 nsmaxTry）：一步出错只影响它自己那一块，不连累后面的步骤。
// 这里按语法树查（不开浏览器）：整页整理 scan()、首帧整理 step() 和 nsmaxEarlyVisuals() 里，每一处调用 nsmax 开头的函数
// （语句、if 的条件、赋值、循环里都算）都要在 nsmaxTry（或同样兜着的 nsmaxWhenIdle、首帧 region 的整理函数）里面，
// 只判断地址的纯函数除外。以后往这几处加新的一步忘了兜，这里会报出来
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "nodeseek-max.user.js"), "utf8");
const SKIP = new Set(["start", "end", "parent_scope", "scope", "thedef", "enclosed", "variables", "block_scope"]);
// 调用时自己兜着的函数：第几个参数（从 0 数）是回调时，回调里的调用算兜住了。region(name, find, work) 只兜 work
const GUARDS = { nsmaxTry: [1], nsmaxWhenIdle: [1], region: [2] };
// 只看地址、返回真假或字符串的纯函数，不会出错
const PURE = new Set(["nsmaxPageKind", "nsmaxIsMemberList", "nsmaxIsLotteryView", "nsmaxNewPostPage", "nsmaxSidePage", "nsmaxPrerenderTargets"]);

const walk = (node, visit, seen = new Set()) => {
	if (!node || typeof node !== "object" || seen.has(node)) return;
	seen.add(node);
	if (Array.isArray(node)) { for (const item of node) walk(item, visit, seen); return; }
	if (visit(node) === false) return;
	for (const key in node) if (!SKIP.has(key)) walk(node[key], visit, seen);
};
// 函数体里没兜住的 nsmax 调用（包括 if 条件、表达式、里面再定义的函数；兜住的参数里不再往下查）
const unguarded = (body, allow = []) => {
	const found = [];
	const visit = (node, guarded, seen = new Set()) => {
		if (!node || typeof node !== "object" || seen.has(node)) return;
		seen.add(node);
		if (Array.isArray(node)) { for (const item of node) visit(item, guarded, seen); return; }
		if (node.TYPE === "Call" && node.expression?.TYPE === "SymbolRef") {
			const name = node.expression.name;
			// 只有回调（箭头函数、function）和直接传函数名才算兜住：nsmaxTry("x", nsmaxWork()) 里的 nsmaxWork() 在进 nsmaxTry 之前就跑了
			if (GUARDS[name]) { node.args.forEach((arg, index) => visit(arg, guarded || GUARDS[name].includes(index) && /^(Arrow|Function|SymbolRef)$/.test(arg.TYPE), seen)); return; }
			if (!guarded && name.startsWith("nsmax") && !PURE.has(name) && !allow.includes(name)) found.push(`${name}（第 ${node.start.line} 行）`);
		}
		for (const key in node) if (!SKIP.has(key)) visit(node[key], guarded, seen);
	};
	visit(body, false);
	return found;
};
// 函数体里（进 if / 代码块）的循环：每一轮都要整个经 nsmaxTry，否则一轮出错后面的步骤全跳过
const unguardedLoops = (list, found = []) => {
	for (const statement of list || []) {
		if (!statement) continue;
		if (statement.TYPE === "If") unguardedLoops([statement.body, statement.alternative], found);
		else if (statement.TYPE === "BlockStatement") unguardedLoops(statement.body, found);
		else if (/^(For|ForOf|ForIn|While|Do)$/.test(statement.TYPE)) {
			const inner = statement.body?.TYPE === "BlockStatement" ? statement.body.body : [statement.body];
			const call = inner.length === 1 && inner[0]?.TYPE === "SimpleStatement" ? inner[0].body : null;
			if (!(call?.TYPE === "Call" && call.expression?.TYPE === "SymbolRef" && call.expression.name === "nsmaxTry")) found.push(`循环（第 ${statement.start.line} 行）`);
		}
	}
	return found;
};

test("整页整理 scan()、首帧整理 step() / nsmaxEarlyVisuals() 里调用的每一步都经 nsmaxTry", async () => {
	const { minify } = await import("terser");
	const { ast } = await minify(SOURCE, { compress: false, mangle: false, format: { ast: true, code: false } });
	const bodies = {};
	walk(ast, (node) => {
		if (node.TYPE !== "Defun" || !["nsmaxEarlyVisuals", "mountLeanUi", "startEarlyPass"].includes(node.name?.name)) return;
		if (node.name.name === "nsmaxEarlyVisuals") { bodies.nsmaxEarlyVisuals = node.body; return; }
		for (const statement of node.body) {
			if (statement.TYPE !== "Const" && statement.TYPE !== "Let") continue;
			for (const def of statement.definitions) {
				const name = def.name?.name;
				if (node.name.name === "mountLeanUi" && name === "scan" || node.name.name === "startEarlyPass" && name === "step") bodies[name] = def.value?.body;
			}
		}
	});
	for (const name of ["scan", "step", "nsmaxEarlyVisuals"]) assert.ok(Array.isArray(bodies[name]), `没找到 ${name}`);
	assert.deepEqual(unguarded(bodies.scan), [], "scan() 里没经 nsmaxTry 的调用");
	assert.deepEqual(unguardedLoops(bodies.scan), [], "scan() 里没经 nsmaxTry 的循环");
	// nsmaxEarlyVisuals 里面每一步自己兜着（下面单独查）；nsmaxReleaseRender 只是放行首帧
	assert.deepEqual(unguarded(bodies.step, ["nsmaxEarlyVisuals", "nsmaxReleaseRender"]), [], "首帧 step() 里没经 nsmaxTry 的调用");
	assert.deepEqual(unguarded(bodies.nsmaxEarlyVisuals), [], "nsmaxEarlyVisuals() 里没经 nsmaxTry 的调用");
});
