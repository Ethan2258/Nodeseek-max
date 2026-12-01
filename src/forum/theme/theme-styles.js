	// SB Theme UI 套件的 CSS 在发布构建时内置到这里；规则已在导入时限定到 html[data-nsmax-theme]。
	// 侧栏热榜面板样式：不依赖主题开关（主题关闭时沿用站点配色变量）。
	var nsmax_theme_tokens = /* 构建生成：主题样式压缩用的字符表 */ {};
	var nsmax_theme_segments = /* 构建生成：theme/ 下的主题样式，按页面分段 */ [];
	var hot_sidebar_default = `
.nsmax-hot-panel{--nsmax-hot-surface:var(--nsmax-card,var(--bg-color,#fff));padding:0!important;overflow:hidden;margin-bottom:15px;box-sizing:border-box;border:1px solid var(--nsmax-stroke,var(--border-color,#e5e7eb));border-radius:var(--nsmax-radius,var(--border-radius,8px));background-color:var(--nsmax-hot-surface);background-image:linear-gradient(165deg,var(--nsmax-sheen,transparent) 0%,transparent 46%);box-shadow:var(--nsmax-shadow,0 1px 3px rgb(0 0 0/.08));color:var(--nsmax-text,var(--text-color,inherit))}
.nsmax-hot-head{display:flex;align-items:center;gap:8px;padding:12px 12px 4px 14px}
.nsmax-hot-icon{display:inline-flex;color:#ff5a3c}
.nsmax-hot-icon svg{width:18px;height:18px}
.nsmax-hot-title{flex:1;min-width:0;font-size:15px;font-weight:600;color:inherit!important;text-decoration:none!important;letter-spacing:.01em}
.nsmax-hot-title:hover{opacity:.72}
.nsmax-hot-refresh{display:inline-grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:min(var(--nsmax-control-radius,8px),999px);background:transparent;color:var(--nsmax-muted,var(--text-color-secondary,#888));cursor:pointer}
.nsmax-hot-refresh:hover{background:transparent;color:var(--nsmax-text,inherit)}
.nsmax-hot-refresh svg{width:16px;height:16px}
.nsmax-hot-refresh[data-busy] svg{animation:nsmax-spin .9s linear infinite}
@keyframes nsmax-spin{to{rotate:360deg}}
.nsmax-hot-tabs{position:relative;display:grid;grid-template-columns:repeat(3,1fr);margin:8px 12px;padding:3px;border-radius:var(--nsmax-seg-radius,8px);background:var(--nsmax-fill,var(--bg-color-grey,rgb(0 0 0/.05)))}
.nsmax-hot-slider{--nsmax-hot-index:0;position:absolute;top:3px;bottom:3px;left:3px;width:calc((100% - 6px)/3);border-radius:calc(var(--nsmax-seg-radius,8px) - 3px);background:var(--nsmax-surface,var(--bg-color,#fff));box-shadow:0 1px 3px rgb(0 0 0/.1),0 4px 12px rgb(0 0 0/.06),inset 0 1px 0 var(--nsmax-highlight,transparent);transform:translateX(calc(var(--nsmax-hot-index)*100%));transition:transform 220ms var(--ease-out,cubic-bezier(.23,1,.32,1))}
.nsmax-hot-tabs button{position:relative;z-index:1;height:30px;padding:0;border:0;background:transparent;font:inherit;font-size:13px;font-weight:500;color:var(--nsmax-muted,var(--text-color-secondary,#888));cursor:pointer;border-radius:calc(var(--nsmax-seg-radius,8px) - 3px)}
.nsmax-hot-tabs button[aria-selected=true]{color:var(--nsmax-text,var(--text-color,inherit));font-weight:650}
.nsmax-hot-list{list-style:none!important;margin:0!important;padding:2px 6px 4px!important;counter-reset:none}
.nsmax-hot-list>li{margin:0;padding:0;border:0}
.nsmax-hot-list>li>a{display:flex;align-items:flex-start;gap:10px;padding:7px 8px;border-radius:min(var(--nsmax-control-radius,10px),12px);color:var(--nsmax-text,var(--text-color,inherit))!important;text-decoration:none!important;line-height:1.5}
.nsmax-hot-list>li>a:hover{background:transparent}
.nsmax-hot-list>li>a:hover .nsmax-hot-text{color:var(--nsmax-text,inherit);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px;text-decoration-color:var(--nsmax-accent-line,currentColor)}
/* 序号是纯数字（参考 sb.sb），与标题第一行按基线对齐；前三名加粗、用强调色 */
.nsmax-hot-list>li>a{align-items:baseline!important}
.nsmax-hot-rank{display:inline-block;flex:none;width:18px;margin:0;padding:0;background:none;color:var(--nsmax-muted,var(--text-color-secondary,#888));font-size:12px;font-weight:600;text-align:center;font-variant-numeric:tabular-nums}
.nsmax-hot-rank[data-rank="1"],.nsmax-hot-rank[data-rank="2"],.nsmax-hot-rank[data-rank="3"]{color:var(--nsmax-accent,#e5484d);font-weight:600}
.nsmax-hot-text{flex:1;min-width:0;font-size:14px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;transition:color .2s ease}
.nsmax-hot-count{flex:none;margin-left:auto;padding-left:6px;color:var(--nsmax-muted,var(--text-color-secondary,#888));font-size:12px;font-variant-numeric:tabular-nums}
.nsmax-hot-skeleton{display:flex;align-items:center;gap:10px;padding:9px 8px!important}
.nsmax-hot-skeleton .nsmax-hot-rank{color:transparent}
.nsmax-hot-line{display:block;height:12px;border-radius:6px;background-color:var(--nsmax-fill,rgb(0 0 0/.06))}
.nsmax-hot-empty{padding:28px 12px!important;text-align:center;color:var(--nsmax-muted,var(--text-color-secondary,#888));font-size:13px}
.nsmax-hot-empty button{border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.nsmax-hot-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 14px 10px;border-top:1px solid var(--nsmax-divider,var(--border-color,#eee));font-size:12px;color:var(--nsmax-muted,var(--text-color-secondary,#888))}
.nsmax-hot-status.nsmax-hot-error{color:#ff3b30;font-weight:600}
.nsmax-hot-toggle{border:0;padding:2px 8px;border-radius:min(var(--nsmax-control-radius,8px),999px);background:transparent;color:inherit;font:inherit;cursor:pointer}
.nsmax-hot-toggle:hover{background:transparent;color:var(--nsmax-text,inherit)}
@media (prefers-reduced-motion:reduce){.nsmax-hot-slider{transition:none}.nsmax-hot-refresh[data-busy] svg{animation:none}}
`;
