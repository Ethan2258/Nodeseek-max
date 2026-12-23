"use strict";
// 论坛时间的兜底解析（nsmaxParseISO，2026-12-01 起代替 date-fns 的 parseISO）：下面的期望值是删 date-fns 之前用 parseISO 算出来的，
// 两个时区（有没有夏令时）各对一遍，换写法时结果要一模一样；解析不了的是 null
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "..", "nodeseek-max.user.js"), "utf8");
const helpers = {};
vm.runInNewContext(source.slice(source.indexOf("\tfunction nsmaxParseISO"), source.indexOf("\tfunction postPath")), helpers);
const expected = {
	"Asia/Shanghai": [
		["2026-11-01", 1793462400000],
		["20261101", 1793462400000],
		["2026-1101", 1793462400000],
		["2024-02-29", 1709136000000],
		["2026-02-29", null],
		["2026-04-31", null],
		["2026-13-01", null],
		["0099-05-05", -59032310743000],
		["2026-11-1", null],
		["2026/11/01", null],
		["2026-11-01T10", 1793498400000],
		["2026-11-01T10:20", 1793499600000],
		["2026-11-01 10:20:30", 1793499630000],
		["2026-11-01T102030", 1793499630000],
		["2026-11-01T10:20:30.5", 1793499630500],
		["2026-11-01T10:20:30,123", 1793499630123],
		["2026-11-01T10:20:30.123456", 1793499630123],
		["2026-11-01T24:00", 1793548800000],
		["2026-11-01T24:01", null],
		["2026-11-01T23:60", null],
		["2026-11-01T10:20:60", null],
		["2026-11-01T25:00", null],
		["2026-12-31T24:00:00", 1798732800000],
		["2026-11-01T10:20Z", 1793528400000],
		["2026-11-01T10:20:30+08:00", 1793499630000],
		["2026-11-01T10:20:30+0800", 1793499630000],
		["2026-11-01T10:20:30+08", 1793499630000],
		["2026-11-01T10:20:30-05:30", 1793548230000],
		["2026-11-01T10:20:30+08:60", null],
		["2026-11-01T10:20:30z", null],
		["2026-03-08T02:30", 1772908200000],
		["2026-11-01T01:30", 1793467800000],
	],
	"America/New_York": [
		["2026-11-01", 1793505600000],
		["20261101", 1793505600000],
		["2026-1101", 1793505600000],
		["2024-02-29", 1709182800000],
		["2026-02-29", null],
		["2026-04-31", null],
		["2026-13-01", null],
		["0099-05-05", -59032263838000],
		["2026-11-1", null],
		["2026/11/01", null],
		["2026-11-01T10", 1793545200000],
		["2026-11-01T10:20", 1793546400000],
		["2026-11-01 10:20:30", 1793546430000],
		["2026-11-01T102030", 1793546430000],
		["2026-11-01T10:20:30.5", 1793546430500],
		["2026-11-01T10:20:30,123", 1793546430123],
		["2026-11-01T10:20:30.123456", 1793546430123],
		["2026-11-01T24:00", 1793595600000],
		["2026-11-01T24:01", null],
		["2026-11-01T23:60", null],
		["2026-11-01T10:20:60", null],
		["2026-11-01T25:00", null],
		["2026-12-31T24:00:00", 1798779600000],
		["2026-11-01T10:20Z", 1793528400000],
		["2026-11-01T10:20:30+08:00", 1793499630000],
		["2026-11-01T10:20:30+0800", 1793499630000],
		["2026-11-01T10:20:30+08", 1793499630000],
		["2026-11-01T10:20:30-05:30", 1793548230000],
		["2026-11-01T10:20:30+08:60", null],
		["2026-11-01T10:20:30z", null],
		["2026-03-08T02:30", 1772955000000],
		["2026-11-01T01:30", 1793511000000],
	],
};

for (const [zone, cases] of Object.entries(expected)) test(`和 date-fns parseISO 结果一致（${zone}）`, () => {
	const saved = process.env.TZ;
	process.env.TZ = zone;
	try {
		for (const [text, time] of cases) {
			const value = helpers.nsmaxParseISO(text).getTime();
			assert.equal(Number.isNaN(value) ? null : value, time, text);
		}
	} finally {
		if (saved === undefined) delete process.env.TZ;
		else process.env.TZ = saved;
	}
});

test("forumTime：站点常见写法、相对时间、解析不了返回 null", () => {
	const saved = process.env.TZ;
	process.env.TZ = "Asia/Shanghai";
	try {
		const now = new Date("2026-12-01T12:00:00+08:00");
		// 结果对象是脚本那边造的，比较前复制一份
		const at = (value) => { const result = helpers.forumTime(value, now); return result && { ...result }; };
		assert.deepEqual(at("2026-12-01T03:59:30.000Z"), { text: "刚刚", full: "2026-12-01 11:59:30" });
		assert.deepEqual(at("2026/12/01 10:30:00"), { text: "1 小时前", full: "2026-12-01 10:30:00" });
		assert.deepEqual(at("2026-11-28"), { text: "3 天前", full: "2026-11-28 00:00:00" });
		assert.deepEqual(at("2026-12-01T11:30:00+0800"), { text: "30 分钟前", full: "2026-12-01 11:30:00" });
		assert.deepEqual(at("2025-01-02T03:04:05+08:00"), { text: "2025-01-02 03:04", full: "2025-01-02 03:04:05" });
		assert.equal(at("昨天"), null);
		// 手机列表用的短日期：今年的省掉年份，不是完整日期的原样
		assert.deepEqual(["2026-10-03 04:00", "2025-01-02 03:04", "3 天前", "刚刚"].map((text) => helpers.compactForumDate(text, now)), ["10-03", "2025-01-02", "3 天前", "刚刚"]);
		assert.equal(at("2026-W48-2"), null);
	} finally {
		if (saved === undefined) delete process.env.TZ;
		else process.env.TZ = saved;
	}
});
