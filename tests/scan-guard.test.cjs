"use strict";
// 整页整理的每一步都要单独兜着（2026-12-02，见 nsmaxTry）：一步出错只影响它自己那一块，不连累后面的步骤。
// 这里按语法树查（不开浏览器）：整页整理 scan()、首帧整理 step() 和 nsmaxEarlyVisuals() 里，直接调用 nsmax 开头函数的语句
// 都要经 nsmaxTry；scan() 里循环（编辑器整理）的每一轮也要经 nsmaxTry。以后往这几处加新的一步忘了兜，这里会报出来
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "nodeseek-max.user.js"), "utf8");
// 本来就不会出错、或者自己就是兜底的调用
const ALLOWED = new Set(["nsmaxTry", "nsmaxWhenIdle", "nsmaxRecordError"]);

const walk = (node, visit, seen = new Set()) => {
	if (!node || typeof node !== "object" || seen.has(node)) return;
	seen.add(node);
	if (Array.isArray(node)) { for (const item of node) walk(item, visit, seen); return; }
	if (visit(node) === false) return;
	for (const key in node) if (!["start", "end", "parent_scope", "scope", "thedef", "enclosed", "variables", "block_scope"].includes(key)) walk(node[key], visit, seen);
};
const callee = (expression) => expression?.TYPE === "Call" && expression.expression?.TYPE === "SymbolRef" ? expression.expression.name : "";
// 一个函数体里（进 if / 代码块，不进里面再定义的函数）没经 nsmaxTry 的步骤
const unguarded = (body, { loops = false, allow = [] } = {}) => {
	const found = [];
	const statements = (list) => {
		for (const statement of list || []) {
			if (!statement) continue;
			if (statement.TYPE === "SimpleStatement") {
				const name = callee(statement.body);
				if (name.startsWith("nsmax") && !ALLOWED.has(name) && !allow.includes(name)) found.push(`${name}（第 ${statement.start.line} 行）`);
			} else if (statement.TYPE === "If") {
				statements([statement.body]);
				statements([statement.alternative]);
			} else if (statement.TYPE === "BlockStatement") statements(statement.body);
			else if (loops && /^(For|ForOf|ForIn|While|Do)$/.test(statement.TYPE)) {
				const inner = statement.body?.TYPE === "BlockStatement" ? statement.body.body : [statement.body];
				if (!(inner.length === 1 && inner[0]?.TYPE === "SimpleStatement" && callee(inner[0].body) === "nsmaxTry")) found.push(`循环（第 ${statement.start.line} 行）`);
			}
		}
	};
	statements(body);
	return found;
};

test("整页整理 scan()、首帧整理 step() / nsmaxEarlyVisuals() 的每一步都经 nsmaxTry", async () => {
	const { minify } = await import("terser");
	const { ast } = await minify(SOURCE, { compress: false, mangle: false, format: { ast: true, code: false } });
	const bodies = {};
	walk(ast, (node) => {
		if (node.TYPE === "Defun" && ["nsmaxEarlyVisuals", "mountLeanUi", "startEarlyPass"].includes(node.name?.name)) {
			if (node.name.name === "nsmaxEarlyVisuals") bodies.nsmaxEarlyVisuals = node.body;
			else for (const statement of node.body) {
				if (statement.TYPE !== "Const" && statement.TYPE !== "Let") continue;
				for (const def of statement.definitions) {
					const name = def.name?.name;
					if (node.name.name === "mountLeanUi" && name === "scan" || node.name.name === "startEarlyPass" && name === "step") bodies[name] = def.value?.body;
				}
			}
		}
	});
	for (const name of ["scan", "step", "nsmaxEarlyVisuals"]) assert.ok(Array.isArray(bodies[name]), `没找到 ${name}`);
	assert.deepEqual(unguarded(bodies.scan, { loops: true }), [], "scan() 里没经 nsmaxTry 的步骤");
	// nsmaxEarlyVisuals 里面每一步自己兜着（下面单独查）；nsmaxReleaseRender 只是放行首帧
	assert.deepEqual(unguarded(bodies.step, { allow: ["nsmaxEarlyVisuals", "nsmaxReleaseRender"] }), [], "首帧 step() 里没经 nsmaxTry 的步骤");
	assert.deepEqual(unguarded(bodies.nsmaxEarlyVisuals), [], "nsmaxEarlyVisuals() 里没经 nsmaxTry 的步骤");
});
