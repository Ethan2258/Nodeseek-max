// 把 src/ 按 src/index.mjs 的顺序拼成脚本源码（生成块还是占位，由 build-sb.mjs 填）。
// 只被 build-sb.mjs 调用；单独运行时打印各文件行数，方便看清单和磁盘上的文件对不对得上。
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import order from "../src/index.mjs";

const srcDir = fileURLToPath(new URL("../src/", import.meta.url));

function listed() {
	const seen = new Set();
	for (const name of order) {
		if (seen.has(name)) throw new Error(`src/index.mjs 里 ${name} 出现了两次`);
		seen.add(name);
	}
	const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		return entry.isDirectory() ? walk(full) : [path.relative(srcDir, full).split(path.sep).join("/")];
	});
	const missing = walk(srcDir).filter((name) => name.endsWith(".js") && !seen.has(name));
	if (missing.length) throw new Error(`src/ 下这些文件没写进 src/index.mjs，不会进脚本：${missing.join("、")}`);
	return order;
}

export function assembleSource() {
	return listed().map((name) => {
		const text = readFileSync(path.join(srcDir, name), "utf8").replace(/\r\n?/g, "\n");
		if (!text.endsWith("\n")) throw new Error(`src/${name} 要以换行结尾`);
		return text;
	}).join("");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
	for (const name of listed()) console.log(`${String(readFileSync(path.join(srcDir, name), "utf8").split("\n").length - 1).padStart(6)}  src/${name}`);
}
