	// 线条图标（NodeSeek Max 统一图标集，参考 Claude 界面的细线图标）：24×24 网格、1.5px 描边、圆角端点与拐角。
	// 侧栏工具、编辑器与私信工具栏、版块导航、用户卡片、深浅色切换都从这里取，换图标只改这一处。
	var NSMAX_LINE_ICONS = {
		balance: "M12 3v18M6 8l6-3 6 3M3 13l3-5 3 5a3 3 0 0 1-6 0ZM15 13l3-5 3 5a3 3 0 0 1-6 0Z",
		note: "M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4",
		smile: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 14.5c2 3 6 3 8 0M8.5 8.5v1M15.5 8.5v1",
		board: "M4 5h16v14H4ZM8 9h8M8 13h5",
		folder: "M3 7V5.5A1.5 1.5 0 0 1 4.5 4H10l2 3h7.5A1.5 1.5 0 0 1 21 8.5v10a1.5 1.5 0 0 1 -1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5Z",
		hot: "M12 4.95c0.6 3 4.5 4.9 4.5 9.6a4.5 4.5 0 0 1 -9 0c0 -1.8 0.8 -3.2 2 -4.2 0.3 1.3 1 2.1 1.9 2.5C11 10.55 10.9 7.65 12 4.95Z",
		eye: "M2.75 12S6.25 5.75 12 5.75 21.25 12 21.25 12 17.75 18.25 12 18.25 2.75 12 2.75 12ZM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
		ai: "M11.15 4c0.7 4.2 2.6 6.1 6.8 6.8 -4.2 0.7 -6.1 2.6 -6.8 6.8 -0.7 -4.2 -2.6 -6.1 -6.8 -6.8 4.2 -0.7 6.1 -2.6 6.8 -6.8ZM17.65 16v4M15.65 18h4",
		play: "M6.6 5.6v12.8a1 1 0 0 0 1.5 0.86l10 -6.4a1 1 0 0 0 0 -1.72l-10 -6.4A1 1 0 0 0 6.6 5.6Z",
		stop: "M7.5 6.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z",
		close: "M6.5 6.5l11 11M17.5 6.5l-11 11",
		refresh: "M19.5 12a7.5 7.5 0 0 1-13 5.1M4.5 12a7.5 7.5 0 0 1 13-5.1M17.5 3.5v3.4h-3.4M6.5 20.5v-3.4h3.4",
		footprints: "M5 4.5h14A1.5 1.5 0 0 1 20.5 6v9a1.5 1.5 0 0 1-1.5 1.5h-8L6.5 20v-3.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5ZM8 9h8M8 12.5h5",
		monitor: "M3 12h3.5l2.5-6 4.5 12 2.5-6h5",
		messages: "M5 5.5h14A1.5 1.5 0 0 1 20.5 7v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17V7A1.5 1.5 0 0 1 5 5.5ZM4 7l8 6 8-6",
		history: "M4.5 12A7.5 7.5 0 1 0 7 6.4L4.5 8M4.5 4.5V8H8M12 8.5V12l2.5 1.5",
		attendance: "M8 3.5v3M16 3.5v3M4 9.5h16M5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5ZM9 14.5l2 2 4-4",
		settings: "M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4",
		gear: "M10.04 5.59L10.47 3.33A8.8 8.8 0 0 1 13.53 3.33L13.96 5.59A6.7 6.7 0 0 1 15.15 6.08L17.05 4.79A8.8 8.8 0 0 1 19.21 6.95L17.92 8.85A6.7 6.7 0 0 1 18.41 10.04L20.67 10.47A8.8 8.8 0 0 1 20.67 13.53L18.41 13.96A6.7 6.7 0 0 1 17.92 15.15L19.21 17.05A8.8 8.8 0 0 1 17.05 19.21L15.15 17.92A6.7 6.7 0 0 1 13.96 18.41L13.53 20.67A8.8 8.8 0 0 1 10.47 20.67L10.04 18.41A6.7 6.7 0 0 1 8.85 17.92L6.95 19.21A8.8 8.8 0 0 1 4.79 17.05L6.08 15.15A6.7 6.7 0 0 1 5.59 13.96L3.33 13.53A8.8 8.8 0 0 1 3.33 10.47L5.59 10.04A6.7 6.7 0 0 1 6.08 8.85L4.79 6.95A8.8 8.8 0 0 1 6.95 4.79L8.85 6.08A6.7 6.7 0 0 1 10.04 5.59ZM14.75 12a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 0 1 5.5 0Z",
		logout: "M10 19.5H6.5A1.5 1.5 0 0 1 5 18V6A1.5 1.5 0 0 1 6.5 4.5h3.5M15 16l4 -4 -4 -4M19 12h-9",
		bell: "M6.5 9.5a5.5 5.5 0 0 1 11 0c0 5 2 6.5 2 6.5h-15s2-1.5 2-6.5ZM10.3 19a1.9 1.9 0 0 0 3.4 0",
		user: "M12 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5ZM5 20c0-3.6 3.1-6 7-6s7 2.4 7 6",
		users: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3 19.5c0-3 2.7-5 6-5s6 2 6 5M16 4.3a3.5 3.5 0 0 1 0 6.4M17.5 14.7c2 .6 3.5 2.3 3.5 4.8",
		follow: "M10 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5ZM3 20c0-3.6 3.1-6 7-6 1.3 0 2.5.3 3.6.8M18 14v6M15 17h6",
		search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l4 4",
		moon: "M19.5 14.2A7.5 7.5 0 0 1 9.8 4.5a7.5 7.5 0 1 0 9.7 9.7Z",
		"toast-info": "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 11.2V16M12 8v.01",
		"toast-success": "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM8.4 12.3l2.5 2.5 4.8-5",
		"toast-error": "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 7.6v5.2M12 16v.01",
		display: "M4.5 5h15A1.5 1.5 0 0 1 21 6.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15.5v-9A1.5 1.5 0 0 1 4.5 5ZM9 20h6M12 17v3",
		filter: "M4 5.5h16l-6.2 7.3v5.4l-3.6 1.8v-7.2Z",
		sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 3v1.5M12 19.5V21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M3 12h1.5M19.5 12H21M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1",
		copy: "M9 8h9.5A1.5 1.5 0 0 1 20 9.5v9.5a1.5 1.5 0 0 1 -1.5 1.5H9a1.5 1.5 0 0 1 -1.5 -1.5V9.5A1.5 1.5 0 0 1 9 8ZM16.5 8v-3A1.5 1.5 0 0 0 15 3.5H5.5A1.5 1.5 0 0 0 4 5V14.5a1.5 1.5 0 0 0 1.5 1.5h2",
		star: "M12 3.5l2.65 5.45 6 .87-4.35 4.24 1.03 5.99L12 17.2l-5.33 2.85 1.03-5.99L3.35 9.82l6-.87Z",
		check: "M5 12.5l4.5 4.5L19 7.5",
		send: "M12 19V5.5M6.5 11 12 5.5l5.5 5.5",
		bold: "M7.5 5.5h5.25a3.25 3.25 0 0 1 0 6.5H7.5zM7.5 12h6a3.25 3.25 0 0 1 0 6.5h-6z",
		italic: "M10.5 5h7M6.5 19h7M14 5l-4 14",
		strike: "M16 7.5c-.6-1.6-2.1-2.5-4.2-2.5-2.6 0-4.3 1.3-4.3 3.2 0 1.4.8 2.3 2.4 2.8M4.5 12h15M8 16.3c.6 1.7 2.2 2.7 4.4 2.7 2.7 0 4.6-1.3 4.6-3.3 0-.6-.1-1.1-.4-1.6",
		heading: "M6.5 5v14M17.5 5v14M6.5 12h11",
		type: "M5 7.5V5h14v2.5M12 5v14M9.5 19h5",
		unordered: "M9.5 6.5h10M9.5 12h10M9.5 17.5h10M4.25 6.5a.75.75 0 1 0 1.5 0 .75.75 0 1 0-1.5 0M4.25 12a.75.75 0 1 0 1.5 0 .75.75 0 1 0-1.5 0M4.25 17.5a.75.75 0 1 0 1.5 0 .75.75 0 1 0-1.5 0",
		ordered: "M9.75 7.37h10M9.75 12.87h10M9.75 18.37h10M4.25 5.87l1.25 -0.75V9.87M4.25 9.87h2.5M4.25 15.47c0.3 -0.6 0.9 -0.9 1.5 -0.9 0.8 0 1.3 0.5 1.3 1.1 0 1 -2.8 1.6 -2.8 3.2h2.9",
		quote: "M5 12h3.5a1 1 0 0 1 1 1V16.5a1 1 0 0 1 -1 1H6a1 1 0 0 1 -1 -1v-4.5Zm0 0c0 -2.8 1.2 -4.6 3.5 -5.5M14.5 12H18a1 1 0 0 1 1 1V16.5a1 1 0 0 1 -1 1h-2.5a1 1 0 0 1 -1 -1v-4.5Zm0 0c0 -2.8 1.2 -4.6 3.5 -5.5",
		link: "M10.5 13.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1M13.5 10.5a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1",
		image: "M6 4.5h12A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5ZM4.5 15.5l4-4 3.5 3.5 2-2 5.5 5.5M14.75 9a.75.75 0 1 0 1.5 0 .75.75 0 1 0-1.5 0",
		code: "M8.5 8 4.5 12l4 4M15.5 8l4 4-4 4M13.5 5.5l-3 13",
		table: "M6 4.5h12A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5ZM4.5 9.5h15M4.5 14.5h15M10 9.5v10",
		rule: "M4.5 12h15",
		undo: "M9 13.5 4.5 9 9 4.5M4.5 9h10a5 5 0 0 1 0 10H11",
		redo: "M15 13.5 19.5 9 15 4.5M19.5 9h-10a5 5 0 0 0 0 10H13",
		clear: "M8.66 18.81h10.5M5.06 13.91l8.3 -8.3a1.5 1.5 0 0 1 2.1 0l3.4 3.4a1.5 1.5 0 0 1 0 2.1l-7.7 7.7H8.26l-3.2 -3.2a1.2 1.2 0 0 1 0 -1.7ZM9.16 9.81l5.5 5.5",
		document: "M7.5 3.5h6l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1.5-1.5ZM13.5 3.5V8H18M9 12.5h6M9 16h4",
		coffee: "M4.75 10.5h11V15a4.5 4.5 0 0 1 -4.5 4.5h-2A4.5 4.5 0 0 1 4.75 15V10.5ZM15.75 12h1.5a2 2 0 0 1 0 4H15.75M8.25 4.5v3M12.25 4.5v3",
		cpu: "M8 7h8a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1ZM10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5",
		news: "M6 4.5h9.5A1.5 1.5 0 0 1 17 6v13.5H7a2.5 2.5 0 0 1-2.5-2.5V6A1.5 1.5 0 0 1 6 4.5ZM17 9h2.5v8a2.5 2.5 0 0 1-5 0M8 8.5h5.5M8 12h5.5M8 15.5h3",
		flask: "M9.5 3.5h5M10.5 3.5v5.2L5.6 17a2 2 0 0 0 1.7 3h9.4a2 2 0 0 0 1.7-3l-4.9-8.3V3.5M7.5 14h9",
		swap: "M7 7.5h12M15.5 4 19 7.5 15.5 11M17 16.5H5M8.5 13 5 16.5 8.5 20",
		megaphone: "M4.5 10v4a1 1 0 0 0 1 1h2l7.5 4.5v-15L7.5 9h-2a1 1 0 0 0-1 1ZM18.5 9a4 4 0 0 1 0 6M7.5 15l1.5 5",
		leaf: "M5 19c.5-8.5 6-14 14.5-14.5-.5 8.5-6 14-14.5 14.5Zm0 0 7-7",
		terminal: "M5.5 4.5h13A1.5 1.5 0 0 1 20 6v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18V6a1.5 1.5 0 0 1 1.5-1.5ZM7.5 9l3 3-3 3M12.5 15h4",
		alert: "M10.7 5.13 3.6 17.33a1.5 1.5 0 0 0 1.3 2.3h14.2a1.5 1.5 0 0 0 1.3 -2.3L13.3 5.13a1.5 1.5 0 0 0 -2.6 0ZM12 9.83v4M11.25 16.83a0.75 0.75 0 1 0 1.5 0 0.75 0.75 0 1 0 -1.5 0",
		lock: "M7 10.5h10a1.5 1.5 0 0 1 1.5 1.5v6.5A1.5 1.5 0 0 1 17 20H7a1.5 1.5 0 0 1-1.5-1.5V12A1.5 1.5 0 0 1 7 10.5ZM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5",
		box: "M12 3.5l7.5 4v9l-7.5 4-7.5-4v-9l7.5-4ZM4.5 7.5l7.5 4 7.5-4M12 11.5v9",
		award: "M12 14a5 5 0 1 0 0 -10 5 5 0 0 0 0 10ZM8.8 12.9l-1.3 7.1 4.5 -2.5 4.5 2.5 -1.3 -7.1",
		gift: "M4.5 10h15v9.5a1.5 1.5 0 0 1 -1.5 1.5h-12a1.5 1.5 0 0 1 -1.5 -1.5V10ZM3.5 7.5h17v2.5h-17zM12 7.5v13.5M12 7.5H8.8a2.3 2.3 0 1 1 0 -4.6c2.1 0 3.2 4.6 3.2 4.6ZM12 7.5h3.2a2.3 2.3 0 1 0 0 -4.6C13.1 2.9 12 7.5 12 7.5Z",
		coins: "M12 4.5c3.9 0 7 1.1 7 2.5s-3.1 2.5-7 2.5S5 8.4 5 7s3.1-2.5 7-2.5ZM5 7v5c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V7M5 12v5c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-5",
		comment: "M4 6a1.5 1.5 0 0 1 1.5-1.5h13A1.5 1.5 0 0 1 20 6v9a1.5 1.5 0 0 1-1.5 1.5h-9l-4 3.5v-3.5A1.5 1.5 0 0 1 4 15Z",
		reply: "M9.5 8.5 5 13l4.5 4.5M5 13h9a5 5 0 0 0 5-5V6.5",
		at: "M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Zm0 0v1.25a2.25 2.25 0 0 0 4.5 0V12a8 8 0 1 0-3.2 6.4",
		gauge: "M4.5 17.39a8 8 0 1 1 15 0M12 13.89l3.5 -3.5M11.25 13.89a0.75 0.75 0 1 0 1.5 0 0.75 0.75 0 1 0 -1.5 0",
		chart: "M4.5 18.5h15M7.5 15v-4M12 15V5.5M16.5 15V8.5",
		tool: "M15.45 4.15a4.6 4.6 0 0 0 -4.4 6l-6.1 6.1a2 2 0 1 0 2.8 2.8l6.1 -6.1a4.6 4.6 0 0 0 6 -4.4c0 -0.5 -0.1 -1 -0.2 -1.4l-2.7 2.7 -2.4 -0.4 -0.4 -2.4 2.7 -2.7c-0.4 -0.1 -0.9 -0.2 -1.4 -0.2Z",
		thumbup: "M8 10.5v9.5H5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1h3Zm0 0 3.4-6a1.7 1.7 0 0 1 3.1 1.3L13.8 9H18a2 2 0 0 1 2 2.3l-1.2 6.6a2.5 2.5 0 0 1-2.5 2.1H8",
		thumbdown: "M8 13.5v-9.5H5a1 1 0 0 0 -1 1v7.5a1 1 0 0 0 1 1h3Zm0 0 3.4 6a1.7 1.7 0 0 0 3.1 -1.3L13.8 15H18a2 2 0 0 0 2 -2.3l-1.2 -6.6a2.5 2.5 0 0 0 -2.5 -2.1H8",
		drumstick: "M14.27 3.12a6 6 0 0 1 4.2 10.2c-1.7 1.7 -4 2.2 -6 1.5l-2.2 2.2a2 2 0 1 1 -2.6 2.6 2 2 0 1 1 -2.6 -2.6l2.2 -2.2c-0.7 -2 -0.2 -4.3 1.5 -6A6 6 0 0 1 14.27 3.12Z",
		ban: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM6 6l12 12"
	};
	// 弹出对话框（2026-10-24）：不用 showModal。模态对话框会把页面其余部分全变成「不可交互」，浏览器为此把整页每个元素的样式重算一遍——
	// 主题规则多，真站首页一开一关各要 60ms 左右（不装脚本 30ms），手机上翻几倍：看大图、脚本设置、手机 ≡ 菜单、帖子预览每次开关都卡一下。
	// 改成弹出层（popover）：一样在最上层、有 ::backdrop，只是不锁住后面的页面，几乎不花时间。
	// 其余照 <dialog> 的用法：照样有 open 属性（样式和代码里的 [open]、.open 不用改），close() 关闭并发 close 事件；
	// Esc 先发一个能拦下的 cancel 事件、没拦就关；打开时焦点给对话框（有 autofocus 的给它），关掉后回到原来的地方。不支持弹出层的浏览器照旧 showModal
	var nsmaxLayers = [];
	var nsmaxLayerRoots = new WeakSet();
	function nsmaxTouchLayout() {
		if (matchMedia("(pointer: coarse) and (max-width: 700px), (pointer: coarse) and (max-width: 960px) and (max-height: 600px)").matches) return true;
		// document-start 早于 viewport meta：iPhone 的初始布局宽度可能仍是 980px，且 WebKit 此时 (pointer: coarse) 可能尚未生效，先用触控能力与真实屏幕尺寸识别。
		return !document.querySelector('meta[name="viewport"]') && (matchMedia("(pointer: coarse)").matches || "ontouchstart" in window || navigator.maxTouchPoints > 0) && (screen.width <= 700 || screen.width <= 960 && screen.height <= 600);
	}
	var nsmaxMobileScrollOwners = new Set();
	var nsmaxMobileScrollState = null;
	var nsmaxOverlayViewportBound = false;
	function nsmaxSyncOverlayViewport(force = false) {
		if (!nsmaxMobileScrollOwners.size && force !== true && !document.querySelector("body > .nsmax-toast[data-nsmax-shown]")) return;
		const root = document.documentElement;
		if (!root) return;
		const viewport = window.visualViewport;
		const height = Math.round(viewport?.height || innerHeight);
		const top = Math.round(viewport?.offsetTop || 0), bottom = Math.max(0, Math.round(innerHeight - (viewport?.offsetTop || 0) - height));
		// 没弹键盘、没放大（看得见的区域就是整个窗口）时，这四个值和样式里的默认值（100dvh / 0px / 0px / flex）一样：不往根元素上写（2026-11-27）。
		// 根元素上的自定义属性全页每个元素都继承，写一次（或者值变了）整页每个元素都要重算样式——手机首页约 2200 个元素，4 倍降速约 90ms，
		// 以前每次打开页面后第一次点 ≡ 菜单、搜索、脚本设置、弹提示都要卡这一下。弹了键盘、放大了、窗口很矮时照旧写
		// 双指放大了也照旧写：iOS 上 innerHeight 可能跟着看得见的区域一起变，光比高度认不出来，再看一下缩放比例
		const neutral = (!viewport || Math.abs((viewport.scale || 1) - 1) < 0.01) && top === 0 && bottom === 0 && Math.abs(height - innerHeight) <= 1 && height >= 480;
		for (const [name, value] of [["--nsmax-overlay-height", height + "px"], ["--nsmax-overlay-top", top + "px"], ["--nsmax-overlay-bottom", bottom + "px"], ["--nsmax-overlay-tools", height < 480 ? "none" : "flex"]]) {
			if (neutral) { if (root.style.getPropertyValue(name)) root.style.removeProperty(name); }
			else if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
		}
		if (nsmaxOverlayViewportBound) return;
		nsmaxOverlayViewportBound = true;
		window.visualViewport?.addEventListener("resize", nsmaxSyncOverlayViewport, { passive: true });
		window.visualViewport?.addEventListener("scroll", nsmaxSyncOverlayViewport, { passive: true });
		window.addEventListener("resize", nsmaxSyncOverlayViewport, { passive: true });
	}
	function nsmaxMobileLock(owner, on) {
		if (on) {
			if (!nsmaxTouchLayout() || !document.body || nsmaxMobileScrollOwners.has(owner)) return;
			nsmaxMobileScrollOwners.add(owner);
			nsmaxSyncOverlayViewport();
			if (nsmaxMobileScrollState) return;
			const body = document.body;
			const saved = nsmaxMobileScrollState = { x: scrollX, y: scrollY, styles: ["position", "top", "left", "width", "overflow"].map(name => [name, body.style.getPropertyValue(name), body.style.getPropertyPriority(name)]) };
			document.documentElement.setAttribute("data-nsmax-mobile-lock", "");
			for (const [name, value] of [["position", "fixed"], ["top", -saved.y + "px"], ["left", -saved.x + "px"], ["width", "100%"], ["overflow", "hidden"]]) body.style.setProperty(name, value, "important");
		} else {
			nsmaxMobileScrollOwners.delete(owner);
			if (nsmaxMobileScrollOwners.size || !nsmaxMobileScrollState) return;
			const saved = nsmaxMobileScrollState;
			nsmaxMobileScrollState = null;
			document.documentElement.removeAttribute("data-nsmax-mobile-lock");
			for (const [name, value, priority] of saved.styles) if (value) document.body.style.setProperty(name, value, priority); else document.body.style.removeProperty(name);
			const root = document.documentElement, old = root.style.getPropertyValue("scroll-behavior"), priority = root.style.getPropertyPriority("scroll-behavior");
			root.style.setProperty("scroll-behavior", "auto", "important");
			window.scrollTo(saved.x, saved.y);
			if (old) root.style.setProperty("scroll-behavior", old, priority); else root.style.removeProperty("scroll-behavior");
		}
	}
	// 弹出层里 Tab 转圈（2026-11-29）：弹出层不是模态对话框，浏览器不拦 Tab，以前在设置面板里按 Tab 会走到后面页面上的链接、按钮，
	// 焦点落在看不见的地方。最后一个再往后回到第一个，第一个再往前回到最后一个；焦点已经在层外时拉回层里
	var NSMAX_LAYER_FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
	function nsmaxLayerTab(top, event) {
		const items = Array.from(top.querySelectorAll(NSMAX_LAYER_FOCUSABLE)).filter((element) => element.getClientRects().length && !element.closest("[inert]"));
		const active = top.getRootNode().activeElement;
		if (!items.length) {
			event.preventDefault();
			top.focus({ preventScroll: true });
			return;
		}
		const first = items[0], last = items[items.length - 1];
		const inside = active && active !== top && top.contains(active);
		if (!inside && active !== top) {
			event.preventDefault();
			(event.shiftKey ? last : first).focus();
		} else if (event.shiftKey ? active === first || active === top : active === last) {
			event.preventDefault();
			(event.shiftKey ? last : first).focus();
		}
	}
	function nsmaxLayerKey(event) {
		if (event.key === "Tab" && !event.defaultPrevented && !event.altKey && !event.ctrlKey && !event.metaKey) {
			while (nsmaxLayers.length && !nsmaxLayers[nsmaxLayers.length - 1].open) nsmaxLayers.pop();
			const top = nsmaxLayers[nsmaxLayers.length - 1];
			if (top) nsmaxLayerTab(top, event);
			return;
		}
		// 输入法候选词开着时的 Esc 是收起候选词，不关弹层（中文输入时常按）
		if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
		while (nsmaxLayers.length && !nsmaxLayers[nsmaxLayers.length - 1].open) nsmaxLayers.pop();
		const top = nsmaxLayers[nsmaxLayers.length - 1];
		if (!top) return;
		event.preventDefault();
		const cancel = new Event("cancel", { cancelable: true });
		top.dispatchEvent(cancel);
		if (!cancel.defaultPrevented) top.close();
	}
	// 退场（2026-12-24）：弹窗、菜单、卡片以前打开有动画、关掉是一帧没了，看着像闪一下。现在关掉也淡出去（样式是 [data-nsmax-leaving]，约 0.12 秒）。
	// 「关掉」这件事本身照旧当场做完（off：去掉 open、发 close 事件、还焦点、放开滚动），只有画面多留一小会儿：点不到、按 Tab 也走不到，
	// 动画放完才真的收走（gone）。没开动效、系统要求减弱动态、页面看不见或正要离开时不留，和以前一样当场收走
	var nsmaxLeaving = new Map();
	var nsmaxPageGoing = false;
	window.addEventListener("pagehide", () => {
		nsmaxPageGoing = true;
		for (const finish of Array.from(nsmaxLeaving.values())) finish();
	}, true);
	window.addEventListener("pageshow", () => { nsmaxPageGoing = false; }, true);
	function nsmaxCalmMotion() {
		return !document.documentElement.hasAttribute("data-nsmax-motion") || document.hidden || nsmaxPageGoing || matchMedia("(prefers-reduced-motion: reduce)").matches;
	}
	function nsmaxLeave(element, off, gone) {
		nsmaxLeaveNow(element);
		const display = !element.isConnected || nsmaxCalmMotion() ? "none" : getComputedStyle(element).display;
		off?.();
		if (display === "none") {
			gone?.();
			return;
		}
		const queue = gone ? [gone] : [];
		const finish = () => {
			if (nsmaxLeaving.get(element) !== finish) return;
			nsmaxLeaving.delete(element);
			clearTimeout(timer);
			element.removeEventListener("animationend", ended);
			element.removeAttribute("data-nsmax-leaving");
			element.style.removeProperty("display");
			element.inert = false;
			for (const run of queue) run();
		};
		finish.queue = queue;
		const ended = (event) => { if (event.target === element && /-leave$/.test(event.animationName)) finish(); };
		nsmaxLeaving.set(element, finish);
		element.addEventListener("animationend", ended);
		element.style.setProperty("display", display, "important");
		element.setAttribute("data-nsmax-leaving", "");
		element.inert = true;
		// 动画没放（样式还没到）、放一半被打断时兜底，不会一直留着
		const timer = setTimeout(finish, 400);
	}
	// 正在退场的马上收走（又要打开它、要换成别的卡片时）
	function nsmaxLeaveNow(element) {
		nsmaxLeaving.get(element)?.();
	}
	// 用完就删的对话框：退场放完再从页面上拿掉
	function nsmaxRemoveLeft(element) {
		const leaving = nsmaxLeaving.get(element);
		if (leaving) leaving.queue.push(() => element.remove());
		else element.remove();
	}
	// 弹出层的 ::backdrop 不接鼠标（浏览器规定），点弹窗外面会点到后面的页面：开着设置点一下旁边的帖子标题，直接就跳走了（2026-12-24 实测）。
	// 在对话框下面垫一层看不见的挡板：后面的页面点不到、也不跟着悬停变色；点挡板当成点在对话框外面，交给各对话框自己的 click 处理（和 showModal 时一样）
	function nsmaxLayerShield(dialog) {
		const shield = document.createElement("div");
		shield.setAttribute("popover", "manual");
		shield.setAttribute("data-nsmax-shield", "");
		shield.setAttribute("aria-hidden", "true");
		shield.style.cssText = "position:fixed!important;inset:0!important;width:auto!important;height:auto!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;background:transparent!important;opacity:1!important";
		// 焦点留在对话框里
		shield.addEventListener("mousedown", (event) => event.preventDefault());
		shield.addEventListener("click", (event) => {
			event.stopPropagation();
			// 对话框没经过 close() 就不在了：挡板不能留着挡住页面
			if (!dialog.isConnected || !dialog.open) { shield.remove(); return; }
			dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, clientX: event.clientX, clientY: event.clientY }));
		});
		dialog.before(shield);
		shield.showPopover();
		return shield;
	}
	function nsmaxShowDialog(dialog, { bare = false } = {}) {
		if (typeof dialog.showPopover !== "function" || !(dialog instanceof HTMLDialogElement)) {
			nsmaxMobileLock(dialog, true);
			dialog.addEventListener("close", () => nsmaxMobileLock(dialog, false), { once: true });
			try { return dialog.showModal(); } catch (error) { nsmaxMobileLock(dialog, false); throw error; }
		}
		if (dialog.open) return;
		nsmaxLeaveNow(dialog);
		if (!dialog.hasAttribute("data-nsmax-layer")) {
			dialog.setAttribute("data-nsmax-layer", "");
			dialog.setAttribute("popover", "manual");
			// 对话框里的 <form method="dialog">（更新提示的「稍后提醒」）由浏览器直接关，不经过下面的 close()：挡板和弹出层会留在页面上，后面什么都点不到。改成走同一条路
			dialog.addEventListener("submit", (event) => {
				if (event.defaultPrevented || (event.submitter?.formMethod || event.target.method) !== "dialog") return;
				event.preventDefault();
				dialog.close(event.submitter?.value);
			});
			if (!dialog.hasAttribute("tabindex")) dialog.tabIndex = -1;
			// 弹出层和模态对话框的浏览器默认样式不一样（内边距 0.25em / 1em，模态有最大宽高）：补一条零特异度的，各对话框自己的样式照样盖得过
			const root = dialog.getRootNode();
			if (!nsmaxLayerRoots.has(root)) {
				nsmaxLayerRoots.add(root);
				const style = document.createElement("style");
				style.textContent = ":where(dialog[data-nsmax-layer]){padding:1em;max-width:calc(100% - 2em - 6px);max-height:calc(100% - 2em - 6px)}";
				(root instanceof ShadowRoot ? root : document.head || document.documentElement).append(style);
			}
			dialog.close = (value) => {
				const index = nsmaxLayers.indexOf(dialog);
				if (index >= 0) nsmaxLayers.splice(index, 1);
				const wasOpen = dialog.open;
				const back = dialog._nsmaxFocusBack;
				dialog._nsmaxFocusBack = null;
				const active = document.activeElement;
				const inside = !active || active === document.body || dialog.contains(active) || active === dialog.getRootNode().host;
				dialog._nsmaxShield?.remove();
				dialog._nsmaxShield = null;
				// 先按 <dialog> 的方式关（去掉 open、发 close 事件），退场放完再收起弹出层
				const off = () => HTMLDialogElement.prototype.close.call(dialog, value);
				const gone = () => { if (dialog.matches(":popover-open")) dialog.hidePopover(); };
				if (wasOpen && !bare) nsmaxLeave(dialog, off, gone);
				else if (!nsmaxLeaving.has(dialog)) {
					if (wasOpen) off();
					gone();
				}
				nsmaxMobileLock(dialog, false);
				if (!nsmaxLayers.length) window.removeEventListener("keydown", nsmaxLayerKey);
				if (wasOpen && inside && back?.isConnected) back.focus({ preventScroll: true });
			};
		}
		dialog._nsmaxFocusBack = document.activeElement;
		// WebKit 打开弹出层时可能先执行自动聚焦；先记住并锁住原位置，避免聚焦滚动后才记下错误位置。
		nsmaxMobileLock(dialog, true);
		try {
			// 看大图的弹层铺满整个窗口（bare），没有「外面」，也有自己的收回动画
			if (!bare) dialog._nsmaxShield = nsmaxLayerShield(dialog);
			dialog.showPopover();
		} catch (error) {
			dialog._nsmaxShield?.remove();
			dialog._nsmaxShield = null;
			nsmaxMobileLock(dialog, false);
			throw error;
		}
		dialog.setAttribute("open", "");
		nsmaxLayers.push(dialog);
		window.addEventListener("keydown", nsmaxLayerKey);
		(dialog.querySelector("[autofocus]") || dialog).focus({ preventScroll: true });
	}
	function toolIcon(name) {
		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.setAttribute("viewBox", "0 0 24 24");
		svg.setAttribute("width", "18");
		svg.setAttribute("height", "18");
		svg.setAttribute("fill", "none");
		svg.setAttribute("stroke", "currentColor");
		svg.setAttribute("stroke-width", "1.5");
		svg.setAttribute("stroke-linecap", "round");
		svg.setAttribute("stroke-linejoin", "round");
		svg.setAttribute("aria-hidden", "true");
		const path = document.createElementNS(svg.namespaceURI, "path");
		path.setAttribute("d", NSMAX_LINE_ICONS[name] || NSMAX_LINE_ICONS.settings);
		if (name === "monitor") {
			path.setAttribute("pathLength", "100");
			path.classList.add("nspp-ecg-trace");
		}
		svg.append(path);
		if (name === "monitor") {
			const shine = path.cloneNode(true);
			shine.classList.replace("nspp-ecg-trace", "nspp-ecg-shine");
			svg.append(shine);
		}
		return svg;
	}
	var settings_sb_default = /* 构建生成：theme/settings.css */ "";
	var loading_default = "[aria-busy=true],.nspp-sweep-shine{-webkit-text-fill-color:currentColor;cursor:progress;background-image:linear-gradient(110deg,#0000 35%,#ffffff80 50%,#0000 65%);background-repeat:no-repeat;background-size:250% 100%;animation:1.8s linear infinite nspp-busy-feedback;opacity:1!important}@keyframes nspp-busy-feedback{0%{background-position:150% 0}to{background-position:-150% 0}}.nspp-user-badges[aria-busy=true]{-webkit-text-fill-color:transparent;background-image:linear-gradient(110deg,currentColor 35%,#ffffff80 50%,currentColor 65%);-webkit-background-clip:text;background-clip:text}.nspp-action[aria-busy=true]>svg{transform-origin:50%;animation:.7s ease-in-out infinite nspp-attendance-working}@keyframes nspp-attendance-working{0%,to{transform:translateY(0)rotate(-8deg)}50%{transform:translateY(-3px)rotate(8deg)}}@media (prefers-reduced-motion:reduce){[aria-busy=true],.nspp-sweep-shine,.nspp-action[aria-busy=true]>svg{background-image:none;animation:none}.nspp-user-badges[aria-busy=true]{-webkit-text-fill-color:currentColor;background-image:none}}";
