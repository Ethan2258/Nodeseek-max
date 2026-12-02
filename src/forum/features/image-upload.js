	// 欧记图床走油猴跨域请求：不带站点 Cookie，并以图床自己的 Origin 发送，以通过它的来源校验。
	function uploadViaUserscript(request, signal) {
		return new Promise((resolve, reject) => {
			if (signal.aborted) {
				reject(new Error("上传已取消"));
				return;
			}
			if (typeof _GM_xmlhttpRequest !== "function") {
				reject(new Error("请重新安装最新版脚本，授予图床连接权限"));
				return;
			}
			const cleanup = () => signal.removeEventListener("abort", cancel);
			const transfer = _GM_xmlhttpRequest({
				method: "POST",
				url: request.url,
				data: request.body,
				headers: request.headers,
				anonymous: true,
				responseType: "json",
				timeout: 12e4,
				onload: (response) => {
					cleanup();
					const payload = response.response && typeof response.response === "object" ? response.response : null;
					if (response.status >= 200 && response.status < 300) {
						resolve(payload);
						return;
					}
					const code = payload?.code || payload?.error;
					const message = typeof payload?.message === "string" ? payload.message : "";
					if (code === "INVALID_ORIGIN") reject(new Error("图床拒绝了跨站上传（来源校验未通过），请在图床后台为脚本放行或换用其他上传方式"));
					else if (response.status === 401 || code === "INVALID_API_TOKEN") reject(new Error("图床 API Key / Token 无效或已过期，请在上传按钮旁重新填写"));
					else if (code === "PUBLIC_UPLOAD_DISABLED" || code === "LOGIN_REQUIRED_FOR_PUBLIC_UPLOAD") reject(new Error(`${message || "图床未开放访客上传"}，请在上传按钮旁填写 API Key / Token`));
					else reject(new Error(message ? `图床上传失败：${message}` : `图床上传失败（HTTP ${response.status}）`));
				},
				onerror: () => {
					cleanup();
					reject(new Error("无法连接图床，请检查网络和脚本连接权限"));
				},
				ontimeout: () => {
					cleanup();
					reject(new Error("上传超时，请检查图床是否已收到图片后再重试"));
				},
				onabort: () => {
					cleanup();
					reject(new Error("上传已取消"));
				}
			});
			function cancel() {
				transfer.abort();
			}
			signal.addEventListener("abort", cancel, { once: true });
		});
	}
	function sendUpload(ctx, provider, request) {
		if (provider === "NodeImage") return uploadNodeImage(request.body, request.headers, ctx.signal);
		// 其他图床经脚本管理器上传（不受 CORS 限制、不带 cookie）；脚本管理器没给这个接口时才退回页面请求
		if (typeof _GM_xmlhttpRequest === "function") return uploadViaUserscript(request, ctx.signal);
		return ctx.request(request.url, {
			method: "POST",
			headers: request.headers,
			body: request.body
		});
	}
	function uploadNodeImage(body, headers, signal) {
		return new Promise((resolve, reject) => {
			if (signal.aborted) {
				reject(new Error("上传已取消"));
				return;
			}
			if (typeof _GM_xmlhttpRequest !== "function") {
				reject(new Error("请重新安装最新版脚本，授予 NodeImage 连接权限"));
				return;
			}
			const cleanup = () => signal.removeEventListener("abort", cancel);
			const request = _GM_xmlhttpRequest({
				method: "POST",
				url: "https://api.nodeimage.com/api/upload",
				data: body,
				headers,
				anonymous: true,
				responseType: "json",
				timeout: 12e4,
				onload: (response) => {
					cleanup();
					if (response.status === 401 || response.status === 403) {
						reject(new Error("NodeImage 密钥无效或无权限，请到官网 API 页面检查"));
						return;
					}
					if (response.status < 200 || response.status >= 300) {
						reject(new Error(`NodeImage 上传失败（HTTP ${response.status}）`));
						return;
					}
					resolve(response.response);
				},
				onerror: () => {
					cleanup();
					reject(new Error("无法连接 NodeImage，请检查网络和脚本连接权限"));
				},
				ontimeout: () => {
					cleanup();
					reject(new Error("上传超时，请检查图床是否已收到图片后再重试"));
				},
				onabort: () => {
					cleanup();
					reject(new Error("上传已取消"));
				}
			});
			function cancel() {
				request.abort();
			}
			signal.addEventListener("abort", cancel, { once: true });
		});
	}
	function getNodeImageKey(signal) {
		return new Promise((resolve, reject) => {
			if (signal.aborted) {
				reject(new Error("已取消"));
				return;
			}
			if (typeof _GM_xmlhttpRequest !== "function") {
				reject(new Error("请更新脚本并允许连接 NodeImage"));
				return;
			}
			const cleanup = () => signal.removeEventListener("abort", cancel);
			const request = _GM_xmlhttpRequest({
				method: "GET",
				url: "https://api.nodeimage.com/api/user/api-key",
				anonymous: false,
				headers: { Accept: "application/json" },
				responseType: "json",
				timeout: 2e4,
				onload: (response) => {
					cleanup();
					const key = response.response?.api_key;
					if (response.status === 200 && typeof key === "string" && key.trim()) resolve(key.trim());
					else reject(new Error("请先登录 NodeImage，返回论坛后重试"));
				},
				onerror: () => {
					cleanup();
					reject(new Error("无法读取 NodeImage 登录状态，可手动填写 API Key"));
				},
				ontimeout: () => {
					cleanup();
					reject(new Error("获取 NodeImage 登录状态超时"));
				},
				onabort: () => {
					cleanup();
					reject(new Error("已取消"));
				}
			});
			function cancel() {
				request.abort();
			}
			signal.addEventListener("abort", cancel, { once: true });
		});
	}
	// 图床（v1.9.9 起重新开放，移植自上游 NodeSeek++ 26.1030）：第三方图床改走脚本管理器发请求（GM_xmlhttpRequest），
	// 不再受图床 CORS 限制（v1.8.0 当初就是因为页面直接上传总被 CORS 拦掉才只留 NodeImage）；另加「自定义接口」。
	var NSMAX_IMAGE_PROVIDERS = ["NodeImage", "Custom", "LskyPro", "Chevereto", "EasyImages", "Telegraph", "Telegraph2"];
	var NSMAX_IMAGE_PROVIDER_LABELS = { NodeImage: "NodeImage 官方图床（默认）", Custom: "自定义接口", LskyPro: "兰空图床 LskyPro", Chevereto: "Chevereto", EasyImages: "简单图床 EasyImages", Telegraph: "Telegraph 兼容接口（自建）", Telegraph2: "Telegraph 兼容接口（返回 data 字符串）" };
	function uploadRequest(provider, configuredBase, key, file, custom = {}) {
		const base = new URL(provider === "NodeImage" ? "https://api.nodeimage.com" : String(configuredBase || "").trim());
		if (base.protocol !== "https:" || base.username || base.password || base.hash || (provider !== "Custom" && base.search)) throw new Error("Invalid service URL");
		const root = base.origin + base.pathname.replace(/\/$/, "");
		const body = new FormData();
		const headers = { Accept: "application/json" };
		let path = "/upload";
		let field = "file";
		// 自定义接口：上传地址原样用；表单字段名、请求头（每行「名称: 值」，{key} 换成页面上填的密钥）都按设置
		if (provider === "Custom") {
			field = String(custom.field || "").trim() || "file";
			for (const line of String(custom.headers || "").split("\n")) {
				if (!line.trim()) continue;
				const split = line.indexOf(":");
				const name = line.slice(0, split).trim();
				if (split < 1 || !/^[A-Za-z0-9-]+$/.test(name)) throw new Error("Invalid header line");
				const template = line.slice(split + 1).trim();
				if (template.includes("{key}") && !key) throw new Error("API Key required");
				headers[name] = template.replaceAll("{key}", key);
			}
			body.append(field, file);
			return {
				url: base.href,
				base: base.origin,
				body,
				headers
			};
		}
		if (provider === "NodeImage") {
			path = "/api/upload";
			field = "image";
			headers["X-API-Key"] = key;
		} else if (provider === "LskyPro") {
			path = "/api/v1/upload";
			headers.Authorization = `Bearer ${key}`;
		} else if (provider === "Chevereto") {
			path = "/api/1/upload";
			field = "source";
			headers["X-API-Key"] = key;
		} else if (provider === "EasyImages") {
			path = key ? "/api/index.php" : "/app/upload.php";
			field = key ? "image" : "file";
			body.append(key ? "token" : "sign", key || String(Math.floor(Date.now() / 1e3)));
		} else if (!["Telegraph", "Telegraph2"].includes(provider)) throw new Error("Unknown provider");
		if ([
			"NodeImage",
			"LskyPro",
			"Chevereto"
		].includes(provider) && !key) throw new Error("API Key required");
		body.append(field, file);
		return {
			url: root + path,
			base: root,
			body,
			headers
		};
	}
	// 按 data.url、data[0].src、[0].src 这样的路径从返回的 JSON 里取值
	function nsmaxPickPath(value, path) {
		return path.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean).reduce((node, part) => node && typeof node === "object" ? node[part] : void 0, value);
	}
	function uploadResult(provider, base, raw, resultPath = "") {
		if (!raw || typeof raw !== "object") throw new Error("Invalid upload response");
		const result = raw;
		let direct;
		if (provider === "Telegraph" && Array.isArray(result)) direct = result[0]?.src;
		else if (provider === "Custom") {
			if (!Array.isArray(result) && result.success === false) throw new Error("Upload failed");
			direct = nsmaxPickPath(raw, String(resultPath || "").trim() || "url");
		} else if (!Array.isArray(result)) {
			if (result.success === false) throw new Error("Upload failed");
			if (provider === "NodeImage") direct = result.links?.direct;
			else if (provider === "Telegraph2" && typeof result.data === "string") direct = result.data;
			else if (provider === "LskyPro" && typeof result.data === "object") direct = result.data?.links?.url;
			else if (provider === "Chevereto") direct = result.image?.url;
			else if (provider === "EasyImages") direct = result.url;
		}
		if (typeof direct !== "string" || !direct) throw new Error("Missing image URL");
		const url = new URL(direct, base + "/");
		if (!["https:", "http:"].includes(url.protocol)) throw new Error("Invalid image URL");
		return url;
	}
	var NSMAX_UPLOAD_ERRORS = {
		"Invalid URL": "请先在设置中填写 HTTPS 图床地址",
		"Invalid service URL": "图床地址须为 HTTPS，且不含账号信息",
		"API Key required": "请先在上传按钮旁填写图床 API Key / Token",
		"Invalid header line": "自定义请求头格式应为每行「名称: 值」",
		"Upload failed": "图床返回上传失败",
		"Invalid upload response": "图床返回格式无效",
		"Missing image URL": "没在返回结果里找到图片地址，请检查图床协议或返回路径",
		"Invalid image URL": "图床返回的图片地址无效",
		"Unknown provider": "不认识的图床协议，请在设置里重新选择"
	};
	function nsmaxUploadErrorText(error) {
		if (!(error instanceof Error)) return "图片上传失败，请重试";
		return NSMAX_UPLOAD_ERRORS[error.message] || (/[\u4e00-\u9fff]/.test(error.message) ? error.message : "上传失败：请检查图床地址、API Key、协议或网络");
	}
	// 只有用得上密钥的图床才在上传按钮旁显示密钥输入框（密钥只留在当前页面内存，不保存）
	function nsmaxUploadNeedsKey(provider, customHeaders = "") {
		return provider === "Custom" ? String(customHeaders).includes("{key}") : ["LskyPro", "Chevereto", "EasyImages"].includes(provider);
	}
	// 当前图床设置。存储键用新的 host / hostUrl：v1.8.0 之前存下、之后没再保存过设置的旧 provider / base 还留在存储里，
	// 不能让它们突然重新生效（那时的 Telegraph 官方接口早关了）；不认识的值回到 NodeImage
	function nsmaxUploadConfig(settings = {}) {
		const provider = NSMAX_IMAGE_PROVIDERS.includes(settings.host) ? settings.host : "NodeImage";
		return {
			provider,
			base: String(settings.hostUrl || ""),
			custom: { field: settings.customField, headers: settings.customHeaders },
			resultPath: settings.customResult
		};
	}
	var imageUpload = {
		id: "image-upload",
		title: "图片上传",
		group: "操作辅助",
		description: "选择、粘贴或拖拽图片上传并插入图片链接。默认用 NodeImage（论坛官方图床，在 nodeimage.com 登录一次即可）；也可以换成常见图床或「自定义接口」，上传经脚本管理器发出，第一次连新图床时脚本管理器会询问是否允许。API Key 只在当前页面填写、不保存。",
		defaults: { enabled: true, host: "NodeImage", hostUrl: "", customField: "file", customHeaders: "", customResult: "data.url" },
		fields: {
			host: { label: "图床", type: "select", options: NSMAX_IMAGE_PROVIDERS.map((value) => ({ label: NSMAX_IMAGE_PROVIDER_LABELS[value], value })) },
			hostUrl: { label: "图床地址（HTTPS；自定义接口填完整的上传地址）", type: "text", showWhen: (values) => !!values.host && values.host !== "NodeImage" },
			customField: { label: "图片表单字段名", type: "text", showWhen: (values) => values.host === "Custom" },
			customHeaders: { label: "请求头（每行「名称: 值」，{key} 换成上传时填的密钥，例如 Authorization: Bearer {key}）", type: "textarea", showWhen: (values) => values.host === "Custom" },
			customResult: { label: "返回 JSON 里图片地址的路径（如 data.url、data[0].src）", type: "text", showWhen: (values) => values.host === "Custom" }
		},
		mount(ctx) {
			const config = nsmaxUploadConfig({ host: ctx.get("host"), hostUrl: ctx.get("hostUrl"), customField: ctx.get("customField"), customHeaders: ctx.get("customHeaders"), customResult: ctx.get("customResult") });
			const provider = config.provider;
			const bound = new WeakSet();
			const bars = [];
			let apiKey = "";
			let auth;
			let lastCheck = 0;
			const ensureKey = () => {
				if (apiKey) return Promise.resolve(apiKey);
				return auth ||= getNodeImageKey(ctx.signal).then((value) => {
					if (!ctx.signal.aborted) apiKey = value;
					return value;
				}).finally(() => {
					auth = void 0;
				});
			};
			const checkLogin = () => {
				if (provider !== "NodeImage" || apiKey || !bars.length || Date.now() - lastCheck < 3e3) return;
				lastCheck = Date.now();
				ensureKey().then(() => {
					if (!ctx.signal.aborted) bars.forEach((bar) => {
						const status = bar.querySelector("[role=\"status\"]");
						if (!status.hasAttribute("aria-busy")) status.textContent = "";
						bar.querySelector("a").hidden = true;
					});
				}).catch(() => {
					// 确认没登录才露出「登录 NodeImage」（2026-11-01）：以前先显示、查到已登录再收起，发帖页的表单先往下推一行再弹回来
					if (!ctx.signal.aborted && !apiKey) bars.forEach((bar) => { bar.querySelector("a").hidden = false; });
				});
			};
			window.addEventListener("focus", checkLogin, { signal: ctx.signal });
			function scan() {
				ctx.root.querySelectorAll(".md-editor").forEach((host) => {
					if (bound.has(host)) return;
					const cm = host.querySelector(".CodeMirror")?.CodeMirror;
					const ta = host.querySelector("textarea");
					if (!cm && !ta) return;
					bound.add(host);
					const bar = document.createElement("div");
					bar.className = "nspp-compose nspp-upload-status";
					const nodeImage = provider === "NodeImage";
					const official = document.createElement("a");
					official.href = "https://www.nodeimage.com/";
					official.target = "_blank";
					official.rel = "noopener noreferrer";
					official.textContent = "登录 NodeImage";
					// 先不显示：查过登录状态（checkLogin）确认没登录再露出来
					official.hidden = true;
					const key = document.createElement("input");
					key.type = "password";
					key.placeholder = "图床 API Key（只在本页）";
					key.hidden = true;
					key.autocomplete = "off";
					key.setAttribute("aria-label", "图床 API Key / Token");
					key.addEventListener("input", () => {
						apiKey = key.value.trim();
					}, { signal: ctx.signal });
					const input = document.createElement("input");
					input.type = "file";
					input.hidden = true;
					input.multiple = true;
					input.accept = "image/*";
					input.setAttribute("aria-label", "选择要上传至所选图床的图片");
					const status = document.createElement("span");
					status.setAttribute("role", "status");
					let uploading = false;
					async function uploadFiles(files) {
						if (uploading) return;
						uploading = true;
						try {
							for (const file of files) if (ctx.signal.aborted || !await upload(file)) break;
						} finally {
							uploading = false;
						}
					}
					input.addEventListener("change", () => {
						uploadFiles(Array.from(input.files || []));
					}, { signal: ctx.signal });
					host.addEventListener("paste", (event) => {
						if (!(event.target instanceof Element) || !event.target.closest(".CodeMirror, textarea") || event.target.closest(".nspp-compose")) return;
						const files = Array.from(event.clipboardData?.items || []).filter((item) => item.kind === "file" && item.type.startsWith("image/")).map((item) => item.getAsFile()).filter((file) => !!file);
						if (files.length) {
							event.preventDefault();
							event.stopPropagation();
							uploadFiles(files);
						}
					}, {
						signal: ctx.signal,
						capture: true
					});
					host.addEventListener("dragover", (event) => {
						if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
					}, { signal: ctx.signal });
					host.addEventListener("drop", (event) => {
						const files = Array.from(event.dataTransfer?.files || []).filter((file) => file.type.startsWith("image/"));
						if (files.length) {
							event.preventDefault();
							event.stopPropagation();
							uploadFiles(files);
						}
					}, {
						signal: ctx.signal,
						capture: true
					});
					async function upload(file) {
						if (input.disabled) return false;
						if (!file.type.startsWith("image/")) {
							status.textContent = "请选择图片文件";
							input.value = "";
							return false;
						}
						input.disabled = true;
						key.disabled = true;
						status.setAttribute("aria-busy", "true");
						status.textContent = "上传中…";
						try {
							if (provider === "NodeImage" && !apiKey) {
								status.textContent = "正在获取 NodeImage 登录状态…";
								await ensureKey();
								status.textContent = "上传中…";
							}
							const request = uploadRequest(provider, config.base, apiKey, file, config.custom);
							const result = await sendUpload(ctx, provider, request);
							const url = uploadResult(provider, request.base, result, config.resultPath);
							if (ctx.signal.aborted) return false;
							const markdown = `![image](<${url.href.replace(/>/g, "%3E")}>)`;
							if (cm) {
								cm.replaceSelection(markdown);
								cm.focus();
							} else {
								ta.setRangeText(markdown, ta.selectionStart, ta.selectionEnd, "end");
								ta.dispatchEvent(new Event("input", { bubbles: true }));
							}
							status.textContent = "";
							if (nodeImage) official.hidden = true;
							return true;
						} catch (error) {
							if (error instanceof Error && /密钥无效|无权限/.test(error.message)) {
								apiKey = "";
								key.value = "";
								if (nodeImage) official.hidden = false;
							}
							if (!ctx.signal.aborted) status.textContent = nsmaxUploadErrorText(error);
							return false;
						} finally {
							input.disabled = false;
							key.disabled = false;
							input.value = "";
							status.removeAttribute("aria-busy");
						}
					}
					bar.append(official);
					if (nsmaxUploadNeedsKey(provider, config.custom.headers)) {
						key.hidden = false;
						bar.append(key);
					}
					bar.append(input, status);
					const imageSelector = ".toolbar-item.i-icon.i-icon-pic[title=\"图片\"]";
					host.addEventListener("click", (event) => {
						if (!(event.target instanceof Element) || !event.target.closest(imageSelector)) return;
						event.preventDefault();
						event.stopImmediatePropagation();
						if (!uploading) input.click();
					}, {
						signal: ctx.signal,
						capture: true
					});
					// 上传按钮放在「发布评论」按钮同一行的左侧（NodeSeek Max）；编辑器还没渲染出提交按钮时先放在末尾，之后再挪过去。
					const choose = document.createElement("button");
					choose.type = "button";
					choose.className = "nspp-upload-choose";
					choose.title = "上传图片（也可直接粘贴或拖入图片）";
					choose.setAttribute("aria-label", "上传图片");
					const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
					icon.setAttribute("viewBox", "0 0 24 24");
					icon.setAttribute("aria-hidden", "true");
					const path = document.createElementNS(icon.namespaceURI, "path");
					path.setAttribute("d", NSMAX_LINE_ICONS.image);
					icon.append(path);
					choose.append(icon);
					choose.addEventListener("click", () => {
						if (!uploading) input.click();
					}, { signal: ctx.signal });
					bar.prepend(choose);
					placeBar(host, bar);
					bars.push(bar);
					barOf.set(host, bar);
				});
			}
			const barOf = /* @__PURE__ */ new WeakMap();
			const submitOf = (host) => Array.from(host.querySelectorAll("button")).find((button) => !button.closest(".nspp-compose") && (button.matches(".submit") || /^(发布评论|发布|回复|提交|评论|发送)$/.test((button.textContent || "").trim())));
			function placeBar(host, bar) {
				const submit = submitOf(host);
				const row = submit?.parentElement;
				if (row && row !== host && bar.parentElement !== row) {
					row.prepend(bar);
					row.setAttribute("data-nsmax-submit-row", "");
				} else if (submit && row === host && bar.nextElementSibling !== submit) {
					// 「发布评论」直接挂在编辑器下（没有单独的按钮行）：上传按钮放在它前面，由样式把两者排在同一行（NodeSeek Max）。
					submit.before(bar);
					host.setAttribute("data-nsmax-submit-inline", "");
				} else if (!submit && !bar.isConnected) host.append(bar);
			}
			scan();
			checkLogin();
			const unwatch = ctx.watch(() => {
				const count = bars.length;
				scan();
				for (const host of ctx.root.querySelectorAll(".md-editor")) {
					const bar = barOf.get(host);
					if (bar && !bar.parentElement?.hasAttribute("data-nsmax-submit-row") && !host.hasAttribute("data-nsmax-submit-inline")) placeBar(host, bar);
				}
				if (bars.length > count) checkLogin();
			});
			return () => {
				unwatch();
				apiKey = "";
				bars.forEach((bar) => {
					bar.parentElement?.removeAttribute("data-nsmax-submit-row");
					bar.closest(".md-editor")?.removeAttribute("data-nsmax-submit-inline");
					bar.remove();
				});
			};
		}
	};
