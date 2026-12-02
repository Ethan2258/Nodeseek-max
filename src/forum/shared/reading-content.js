	// eagerImages：前几张图不等可见判定、直接按高优先级开取（帖子悬停预览用）；其它场景仍是懒加载
	function readingContent(source, base, { eagerImages = 0 } = {}) {
		const fragment = document.createDocumentFragment();
		let imageCount = 0;
		const allowed = new Set([
			"P",
			"BR",
			"STRONG",
			"B",
			"EM",
			"I",
			"S",
			"DEL",
			"BLOCKQUOTE",
			"PRE",
			"CODE",
			"UL",
			"OL",
			"LI",
			"H1",
			"H2",
			"H3",
			"H4",
			"HR",
			"TABLE",
			"THEAD",
			"TBODY",
			"TR",
			"TH",
			"TD",
			"A",
			"IMG"
		]);
		const copy = (node, parent) => {
			if (node.nodeType === Node.TEXT_NODE) {
				parent.appendChild(document.createTextNode(node.textContent || ""));
				return;
			}
			if (node.nodeType !== Node.ELEMENT_NODE) return;
			const sourceElement = node;
			if (sourceElement.matches("script, style, iframe, object, embed, form, input, button, textarea, select, svg, math, link, meta, base")) return;
			if (!allowed.has(sourceElement.tagName)) {
				node.childNodes.forEach((child) => copy(child, parent));
				return;
			}
			const el = document.createElement(sourceElement.tagName.toLowerCase());
			// 有序列表从几号开始（「3. …」前面隔了标题、段落时 marked 给 start="3"），不带上就都从 1 数
			if (sourceElement.tagName === "OL" && /^\d{1,6}$/.test(sourceElement.getAttribute("start") || "")) el.setAttribute("start", sourceElement.getAttribute("start"));
			if (sourceElement.tagName === "A" || sourceElement.tagName === "IMG") {
				const attribute = sourceElement.tagName === "A" ? "href" : "src";
				const raw = sourceElement.getAttribute(attribute);
				if (!raw) return;
				let url;
				try {
					url = new URL(raw, base);
				} catch {
					return;
				}
				if (!["http:", "https:"].includes(url.protocol)) return;
				el.setAttribute(attribute, url.href);
				if (el instanceof HTMLAnchorElement) {
					el.target = "_blank";
					el.rel = "noopener noreferrer";
				}
				if (el instanceof HTMLImageElement) {
					el.alt = sourceElement.getAttribute("alt") || "";
					const eager = imageCount < eagerImages;
					imageCount++;
					el.loading = eager ? "eager" : "lazy";
					el.decoding = "async";
					if (eager) el.fetchPriority = "high";
					el.tabIndex = 0;
					el.setAttribute("role", "button");
					el.setAttribute("aria-label", el.alt ? `查看大图：${el.alt}` : "查看大图");
					const kind = (sourceElement.getAttribute("class") || "").match(/\b(?:sticker|smoji|emoji)\b/)?.[0];
					if (kind) el.className = kind;
				}
			}
			node.childNodes.forEach((child) => copy(child, el));
			parent.appendChild(el);
		};
		source.childNodes.forEach((node) => copy(node, fragment));
		return fragment;
	}
