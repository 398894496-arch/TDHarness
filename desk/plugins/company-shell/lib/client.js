window.__ModuleLoader__.load({
	id: "company-shell",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		const React = require("react");
		// The host's static modules include react-dom (createPortal): 聊天's own column at the window's right
		// edge is drawn on document.body, outside the kernel's frame (company-chat-dock-v1).
		const ReactDOM = require("react-dom");
		// Verified live on the desk (2026-08-21): the host's per-plugin require
		// resolves this to the same icon/primitive set the shipped rows use —
		// real SVG icon components (IconPanelLeftOutline16, IconCloseOutline16,
		// IconChevronLeftOutline14/Right, IconCheckOutline16, ...) plus Button /
		// Pill / Tooltip. Using these instead of Unicode glyphs (◧ ✕) is what
		// makes the collapse toggle and close button match the rest of the frame
		// instead of rendering as font-dependent boxes.
		const P0 = require("@deepseek-ai/dsh-client-ui-primitives");
		// 0.1.7 renamed Icon*16 / Icon*14 / Icon*20 to Regular / Medium.
		// A missing icon crashes CompanySidebar on first paint and the left
		// workspace column disappears.
		const P = Object.assign({}, P0);
		const ICON_ALIAS = {
			IconArchiveOutline20: "IconArchiveOutlineRegular",
			IconCheckOutline16: "IconCheckOutlineRegular",
			IconCloseFill14: "IconCloseFillRegular",
			IconCloseOutline16: "IconCloseOutlineRegular",
			IconDownloadOutline16: "IconDownloadOutlineRegular",
			IconEditOutline16: "IconEditOutlineRegular",
			IconEllipsisOutline16: "IconEllipsisOutlineRegular",
			IconPanelLeftOutline16: "IconPanelLeftOutlineRegular",
			IconPersonalizationOutline16: "IconPersonalizationOutlineRegular",
			IconPlusOutline16: "IconPlusOutlineRegular",
			IconSearchOutline16: "IconSearchOutlineRegular"
		};
		for (const oldName in ICON_ALIAS) {
			if (!P[oldName]) P[oldName] = P0[ICON_ALIAS[oldName]];
		}
		const inject = ["slots", "workspaces", "layout", "sessions"];
		// Latin from the system UI face (Segoe UI on Windows, SF on macOS), Chinese
		// from the system CJK face. Neither Segoe nor SF carries Chinese glyphs, so
		// no Chinese name is ever drawn by a Latin font's fallback.
		const FONT = '"Segoe UI Variable Text", "Segoe UI", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
		const MONO = '"Cascadia Mono", Consolas, "SF Mono", Menlo, "Microsoft YaHei UI", monospace';

		// The sidebar publishes its own live width as a CSS variable so the third
		// column docks against the real edge instead of a number baked in here
		// (the sidebar is user-resizable and collapsible).
		const SIDEBAR_VAR = "--company-sidebar-width";

		// Colors come from the shipped theme alias tokens, never hard-coded. Those
		// tokens are what the official appearance row overrides, so reading them
		// is how this shell follows light/dark.
		//
		// Note that bg-base / bg-layer-1 / bg-layer-2 can collapse to the same
		// value under some themes, so surfaces must be separated by borders, not
		// by fill.
		const T = {
			base: "var(--dsw-alias-bg-base)",
			sidebar: "var(--dsw-specific-sidebar-fill)",
			border1: "var(--dsw-alias-border-l1)",
			border2: "var(--dsw-alias-border-l2)",
			brand: "var(--dsw-alias-brand-primary)",
			label: "var(--dsw-alias-label-primary)",
			label2: "var(--dsw-alias-label-secondary)",
			ok: "var(--dsw-alias-state-success-primary)",
			err: "var(--dsw-alias-state-error-primary)",
			warn: "var(--dsw-alias-state-warn-primary)"
		};
		const tint = function (token, pct) {
			return "color-mix(in srgb, " + token + " " + pct + "%, transparent)";
		};

		// Declared here, not next to the docking helpers that also use it: the CSS
		// string below is built at module scope, so anything it interpolates has to
		// be initialized before it. A `const` further down parses fine and then
		// fails at import time with "cannot access before initialization", which
		// takes the whole frame with it now that the shipped sidebar row is off.
		const ANIM = "var(--ds-transition-duration-slow, 240ms) var(--ds-ease-in-out, ease-in-out)";
		// company-chat-dock-v1: 聊天's own column at the right edge, from this window width up (the CSS and
		// ChatDock read the same query), and how wide it is (300px is the right sidebar's own minimum; the chat
		// page goes to one column at a time under 640px).
		const CHAT_DOCK_MEDIA = "(min-width: 1100px)";
		const CHAT_DOCK_WIDTH = "clamp(300px, 26vw, 400px)";
		const DOCK_W_KEY = "cs-dock-w";
		// The kernel keeps its two columns (about 560px with the left one); the chat column takes the rest at most.
		function dockClamp(w) { return Math.round(Math.max(300, Math.min(Number(w) || 300, window.innerWidth - 560, 1400))); }
		// Layout hard-codes the collapsed track at 56. We paint a 48px rail and
		// override the frame's first grid track when the sidebar is collapsed
		// (see [data-sidebar-collapsed] below). Keep the two numbers in lockstep.
		const RAIL_W = 48;
		// The site's brand on the three brand seats (sidebar mark, sidebar name, hero mark).
		// A site fills these with a site patch: images as data URLs (painted as a mask in the
		// chrome's label colour), the wordmark's width / height, and the name screen readers
		// say. Without them the desk shows the product name as text. @@SITE_BRAND
		const SITE_BRAND_WORDMARK = "";
		// The product mark (server/tdharness.ico as a mask: the square in ink, the letters cut out).
		// A site's own brand still goes in through a site patch, never into this file.
		const SITE_BRAND_MARK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAGPklEQVR42u2dTWhcVRTHf+/NZGpjrdYP6idtYwqiwaihEhctbd341ZV1J4I7F4obBTcuggiCm4IuXBQ32oVKNwaErowNaGlBKYiITSklFGljWhqTJmlm5rm45yWH55uZ92bezJvOnD9cZubN3Hff/P/3nvt17r0eyeHLa1VetwLjwF7gWWAY2A4MAh69iQC4AVwGZoDTwDRwCliowVPL8ICC+jwGHJEHCCwQCBdHhJsQhSwyoq/ejwLfAGWVcBWoSKj2EeG1/ndZOBqtwWEqhLm+BEwAyyqhtT4jPIkga+rzsnBWinCZmvwhYCqisBFeP2iOpoTDVCL4ytbPWo5vuUTMqrrBT0r+08AVRb6R2lwIubsinNYVIfxiB3DJTE7mJumScBsrQtjULEm71nJ+e0rCtHC83kQtKEWqwIfAGxJhAENW8IXTXcLzj3It0MVhBFiRImMVbnsq5rJwPKJNUdhbO252v2P1wXFl+td7uWvSszOi2hsqwvWoNj9vAsXQJhnaPqBXFM7xZVTzULRIGNqGkONDwFZfhpR3iTK+8dORFlEgnI/7wD5RxcxPZ82QB+zzgT3GR27Y4wO7zf7nVg/s9oB/gS3GSS5Y9KSHZrk/p7rAKt8uaBIZTAATwGACmAAGE8AEMJgAJoDBBDABDCaACWDoAIpNxvsZuIDzngtamJSoANuAF9T1E8BVnNdeUCduCbgTeBA3v1pKkfYPwHWVRhF4NUG8Chv+Ux7Oz2c78Dwtzk+mDfszzAT3R+79cBP3uAd4Dfgl4fPfFXOP+QTxzsfEe6wVP6FmTdDdwCbgNsl5OgxIztJhIOZ3Ydz7Yu5dUE6shZi4Op2QvO+A54B3Egqm09iS0BwPyP/WcbflYYIWgNUUv6/U+e5a5HNZeehVE8QvKJMA8DlwEfi+TpxoGpUU1qLZuJkK8AywJH++qh5uAOcHf14REgAP4JaxltX1cDp0Z4KGwlO45a8VRcIKbvXJdXW/QHLmJPAB8Am3iI9KluFrJW4o8Psp4j8eaaENCslxv10S07Mz4m0Q+t//USNedKHEZimJjZ7tYsSlH9wa6Y7XAfWwFhE2LPKtZJCVGt8NAoeB39lwr/FVvI/6sR/gJbzW6j01bge+UIKHnh6TykRZR6zNOAg8qcj3gEXgpwwaCmRQkvuiJ7xflZiw1JxO0ZdI0vzuip5wt2Ik5tpfDeoXgJvA68AdNTbZCFt4c1luwtGLAtwbQ+61hObn2K00FtSt2BRzbTlFXC9Bi2zVBEiHpD3VVSsBrSOOxM0NmrfhaOhbMq5TjikJYR3wN3A0S3/aXhPgn5i+w9YE8UrAZyQbA/uy1fGfXm6G/hlzbThhb3s+pcAmAPETRURMxDjp9kjqqMXoJRM0A5xRdj2QIYqDNhRBJiO2jfC22GZPLQV9pR29134TwMPNntXCb7g52ROR5bYebvcXenFSvpNYAQ6wMSHjqT145nBj9HrLnZIMLbwHPGECtI4q8GuDUuyp9zeBl4BP6WG3lEZmrahaFV5KU1dUk/GVBi2USkyb/F3cJqpp0iikMIdF9UyVZrakbLcAy9Kb1GPniyniX40httKAlIeAF4X8JGZnPpLGYsJRzjXV266kGOzrqAAvA1+xMTC2iptUT4qjCR2zitLCeQR4NOUzHuP/jllJWks7cDvjRh2zWmph2Dpha4aaAAYTwAQwmAAmgMEEMAEMJoAJYDABTACDCdA/+xgb8kHg49ZZGfLBko+b2MZKQi5uNnM+cM4EyE2Acz7Om8yQD874wMnISnMDHXE2C4CTPu4w4gtq5bqBtvs5ecL5KR/n8z5p9UDH7f+kOoXbjrEix2OsPOAsbncRP8vVHwbiPPl84fpsWO/aUYY5HmVYUMdXXcZ5iB2QHxYsw2aKsvD7MfCt8ua242zJ8ThbO9C5Sw50tiPNu+BI86gIY7gtwcIbWcWcrsINyZ8VLlPNv4QV8BAwFVOcLDQ2OYFwN5RiGWysCCVgArfwIrAS0TDHB8LVhNpMtpDFlOUobnFCOZJwuNKk2meEx/3vsnA0muW0rxdRcAy3BmvGcv56mBFOxiIWxGt1M7y40lBVm2CMA3txWzcO45brDPbw0HYA3JBO6wxuO7RpGVFeqMFTXfwHCT8zDNoIFSMAAAAASUVORK5CYII=";
		const SITE_BRAND_RATIO = 0;
		const SITE_BRAND_LABEL = "TDHarness";
		// The middle tabs this site shows besides 助手 (site patch patch_site_brand.py, runtime\brand\tabs.txt): "*" all,
		// otherwise a comma list of erp / mail / library ("" = 助手 only). @@SITE_TABS
		const SITE_TABS = "*";
		try { window.__tdhSiteTabs = SITE_TABS; } catch (err) {} // company-library-v2: 加入素材库 on pictures only where the tab is on
		// 1: draw the site's images in their own colours (a coloured logo), not as a mask in the chrome's ink.
		const SITE_BRAND_COLOR = 0;

		// company-settings-look-v2. Every page this shell adds to settings, and
		// the sidebar's new-session / panel rows, share this one look: a page
		// title, grouped cards of rows, quiet buttons, chips for choices. Colors
		// are theme tokens only, so dark mode follows the official appearance row.
		const CARD_FILL = "var(--dsw-alias-settings-card-fill, " + T.base + ")";
		const CARD_LINE = "var(--dsw-alias-settings-card-stroke, " + T.border2 + ")";
		const HOVER = "var(--dsw-alias-interactive-bg-hover, " + tint(T.label2, 8) + ")";
		const QUIET = "var(--dsw-alias-fill-tsp-secondary, " + tint(T.label2, 10) + ")";
		const LABEL3 = "var(--dsw-alias-label-tertiary, " + T.label2 + ")";
		const svgUrl = function (body) {
			return "url(\"data:image/svg+xml," + encodeURIComponent(
				"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'>" + body + "</svg>"
			) + "\")";
		};
		const NAV_ICONS = {
			account: svgUrl("<circle cx='8' cy='5.5' r='2.6'/><path d='M3 13.4c.6-2.3 2.6-3.8 5-3.8s4.4 1.5 5 3.8'/>"),
			floor: svgUrl("<circle cx='6' cy='5.6' r='2.2'/><path d='M1.9 13c.5-2 2.1-3.3 4.1-3.3s3.6 1.3 4.1 3.3'/><path d='M10.4 3.5a2.2 2.2 0 0 1 0 4.2'/><path d='M11.6 9.9c1.3.4 2.2 1.5 2.5 3.1'/>"),
			people: svgUrl("<rect x='2' y='3' width='12' height='10' rx='2'/><circle cx='6' cy='7' r='1.5'/><path d='M3.9 10.9c.4-.9 1.2-1.5 2.1-1.5s1.7.6 2.1 1.5'/><path d='M9.8 6.6h2.6'/><path d='M9.8 9h1.8'/>"),
			version: svgUrl("<path d='M13.2 8a5.2 5.2 0 1 1-1.5-3.7'/><path d='M13.2 2.6v2.2H11'/><path d='M8 5.4V8l1.8 1.2'/>")
		};
		const NAV_GLYPH = { "账号": "account", "同事": "floor", "人员": "people", "版本": "version" };
		const SETTINGS_HIDDEN_ROWS = ["上传 Session Log", "帮助改进 DeepSeek", "当前版本：", "当前版本:", "选择新会话的默认权限模式", "显示代码工作视图", "Upload Session Log", "Current version"];
		const CHEVRON = svgUrl("<path d='M4.5 6.25 8 9.75l3.5-3.5'/>");
		const LOOK_CSS = [
			// Settings nav glyphs for the sections this shell adds (the host falls
			// back to a gear for every id it does not know).
			".VOzbGW_navCell[data-cs-nav] .VOzbGW_navIcon { display: none !important; }",
			".VOzbGW_navCell[data-cs-nav]::before {",
			"  content: \"\"; flex: none; width: 16px; height: 16px; background: currentColor;",
			"  -webkit-mask: var(--cs-ico) center / 16px 16px no-repeat; mask: var(--cs-ico) center / 16px 16px no-repeat;",
			"}",
			".VOzbGW_navCell[data-cs-nav=\"account\"] { --cs-ico: " + NAV_ICONS.account + "; }",
			".VOzbGW_navCell[data-cs-nav=\"floor\"] { --cs-ico: " + NAV_ICONS.floor + "; }",
			".VOzbGW_navCell[data-cs-nav=\"people\"] { --cs-ico: " + NAV_ICONS.people + "; }",
			".VOzbGW_navCell[data-cs-nav=\"version\"] { --cs-ico: " + NAV_ICONS.version + "; }",

			// company-settings-look-v3 (the user, 2026-11-29: 「整体视觉与排版统一」): the window as wide as the screen allows
			// (800 px held 人员's rows to three lines a person); the page's column reads at most 760 px.
			// company-hide-models-v1: a reply's 用量 details list the model it went to (模型 · office/…): that row goes.
			"[class*=\"_details\"] dt:has(+ dd[class*=\"_route\"]), dd[class*=\"_route\"] { display: none !important; }",
			".VOzbGW_panel { width: min(1040px, calc(100vw - 48px)) !important; max-width: none !important; height: min(820px, calc(100vh - 48px)) !important; }",
			".cs-set { max-width: 760px; padding: 2px 0 28px; color: " + T.label + "; font-size: 13px; line-height: 20px; }",
			".cs-set *, .cs-set *::before, .cs-set *::after { box-sizing: border-box; }",
			".cs-set-title { margin: 0 0 4px; font-size: 20px; line-height: 28px; font-weight: 600; letter-spacing: -0.01em; color: " + T.label + "; }",
			".cs-set-desc { margin: 0 0 22px; font-size: 13px; line-height: 20px; color: " + T.label2 + "; }",
			".cs-set-group { margin: 0 0 22px; }",
			".cs-set-gh { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 26px; margin: 0 2px 8px; }",
			".cs-set-gl { font-size: 12px; font-weight: 600; color: " + T.label2 + "; letter-spacing: 0.02em; }",
			".cs-set-gx { font-size: 12px; color: " + LABEL3 + "; display: inline-flex; align-items: center; gap: 8px; }",
			".cs-set-card { border-radius: 12px; border: 0.5px solid " + CARD_LINE + "; background: " + CARD_FILL + "; overflow: hidden; }",
			".cs-set-row { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 10px 16px; }",
			".cs-set-card > * + * { border-top: 0.5px solid " + T.border1 + "; }",
			".cs-set-main { flex: 1; min-width: 0; }",
			".cs-set-rt { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 14px; line-height: 20px; font-weight: 500; color: " + T.label + "; }",
			".cs-set-rt > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-set-rd { margin-top: 2px; font-size: 12px; line-height: 18px; color: " + T.label2 + "; overflow: hidden; text-overflow: ellipsis; }",
			".cs-set-side { flex: none; display: flex; align-items: center; gap: 8px; }",
			".cs-set-row-tall { min-height: 76px; padding: 14px 16px; gap: 14px; }",
			".cs-set-row-tall .cs-set-rt { font-size: 15px; }",
			".cs-set-row-off .cs-avatar, .cs-set-row-off .cs-set-rt > span:first-child { opacity: 0.5; }",
			".cs-set-empty { padding: 18px 16px; font-size: 13px; color: " + LABEL3 + "; text-align: center; }",
			".cs-set-foot { display: flex; align-items: center; justify-content: flex-end; gap: 12px; padding: 12px 16px; background: " + tint(T.label2, 3) + "; }",
			".cs-set-foot > .cs-set-note { flex: 1; min-width: 0; margin: 0; }",
			".cs-set-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: -8px 0 22px; }",
			".cs-set-note { margin: 10px 2px 0; font-size: 12px; line-height: 18px; color: " + T.label2 + "; }",
			".cs-set-note-warn { color: " + T.warn + "; }",
			".cs-set-note-err { color: " + T.err + "; }",
			".cs-mono { font-family: " + MONO + "; font-size: 12px; letter-spacing: 0; }",
			".cs-num { font-variant-numeric: tabular-nums; }",
			".cs-strong { font-weight: 600; color: " + T.label + "; }",
			".cs-muted { color: " + LABEL3 + "; }",

			".cs-avatar { position: relative; flex: none; width: 32px; height: 32px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;",
			"  background: " + tint(T.brand, 13) + "; color: " + T.brand + "; font-size: 13px; font-weight: 600; text-transform: uppercase; }",
			".cs-avatar-lg { width: 44px; height: 44px; font-size: 17px; }",
			".cs-avatar[data-online]::after { content: \"\"; position: absolute; right: -1px; bottom: -1px; width: 10px; height: 10px; border-radius: 50%;",
			"  background: " + LABEL3 + "; box-shadow: 0 0 0 2px " + CARD_FILL + "; }",
			".cs-avatar[data-online=\"1\"]::after { background: " + T.ok + "; }",

			".cs-badge { display: inline-flex; align-items: center; gap: 4px; flex: none; height: 20px; padding: 0 8px; border-radius: 10px;",
			"  font-size: 11.5px; line-height: 20px; font-weight: 500; white-space: nowrap; background: " + QUIET + "; color: " + T.label2 + "; }",
			".cs-badge-ok { background: " + tint(T.ok, 14) + "; color: " + T.ok + "; }",
			".cs-badge-warn { background: " + tint(T.warn, 14) + "; color: " + T.warn + "; }",
			".cs-badge-err { background: " + tint(T.err, 12) + "; color: " + T.err + "; }",
			".cs-badge-brand { background: " + tint(T.brand, 12) + "; color: " + T.brand + "; }",
			".cs-badge i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }",

			".cs-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex: none; height: 30px; padding: 0 12px; border-radius: 8px;",
			"  border: 0.5px solid " + T.border2 + "; background: " + T.base + "; color: " + T.label + "; cursor: pointer; white-space: nowrap;",
			"  font: 500 13px/1 " + FONT + "; transition: background-color .15s ease, opacity .15s ease, border-color .15s ease; }",
			".cs-btn:hover:not(:disabled) { background: " + HOVER + "; }",
			".cs-btn:disabled { opacity: 0.45; cursor: default; }",
			".cs-btn:focus-visible { outline: 2px solid " + tint(T.brand, 55) + "; outline-offset: 1px; }",
			".cs-btn-sm { height: 26px; padding: 0 10px; font-size: 12px; border-radius: 7px; }",
			".cs-btn-primary { background: " + T.label + "; color: " + T.base + "; border-color: transparent; }",
			".cs-btn-primary:hover:not(:disabled) { background: " + T.label + "; opacity: 0.86; }",
			".cs-btn-ghost { background: transparent; border-color: transparent; color: " + T.label2 + "; }",
			".cs-btn-ghost:hover:not(:disabled) { color: " + T.label + "; }",
			".cs-btn-danger { background: transparent; border-color: transparent; color: " + T.err + "; }",
			".cs-btn-danger:hover:not(:disabled) { background: " + tint(T.err, 9) + "; }",
			".cs-btn-danger-solid { background: " + T.err + "; border-color: transparent; color: #fff; }",
			".cs-btn-danger-solid:hover:not(:disabled) { background: " + T.err + "; opacity: 0.88; }",

			".cs-select { appearance: none; -webkit-appearance: none; height: 28px; padding: 0 26px 0 10px; border-radius: 7px; cursor: pointer;",
			"  border: 0.5px solid " + T.border2 + "; color: " + T.label + "; font: 400 12.5px/1 " + FONT + ";",
			"  background: " + T.base + "; }",
			".cs-select-wrap { position: relative; display: inline-flex; flex: none; }",
			".cs-select-wrap::after { content: \"\"; position: absolute; right: 8px; top: 50%; width: 12px; height: 12px; margin-top: -6px; pointer-events: none;",
			"  background: " + T.label2 + "; -webkit-mask: " + CHEVRON + " center / 12px 12px no-repeat; mask: " + CHEVRON + " center / 12px 12px no-repeat; }",
			".cs-select:hover:not(:disabled) { border-color: " + T.label2 + "; }",
			".cs-select:disabled { opacity: 0.5; cursor: default; }",
			".cs-input { width: 100%; height: 34px; padding: 0 12px; border-radius: 8px; border: 0.5px solid " + T.border2 + ";",
			"  background: " + T.base + "; color: " + T.label + "; font: 400 13px/1 " + FONT + "; outline: none; transition: border-color .15s ease, box-shadow .15s ease; }",
			".cs-input::placeholder { color: " + LABEL3 + "; }",
			// company-no-add-key hides password boxes in settings (no API keys typed
			// into the desk). The people page's initial-password box is not a key.
			".cs-set .cs-form input.cs-input[type=\"password\"] { display: block !important; }",
			".cs-input:focus, .cs-select:focus-visible { border-color: " + T.brand + "; box-shadow: 0 0 0 3px " + tint(T.brand, 16) + "; outline: none; }",
			".cs-form { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 12px; padding: 16px; }",
			".cs-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }",
			".cs-field > span { font-size: 12px; line-height: 16px; color: " + T.label2 + "; }",
			".cs-field .cs-select-wrap, .cs-field .cs-select { width: 100%; }",
			".cs-field .cs-select { height: 34px; font-size: 13px; }",

			".cs-confirm { display: flex; align-items: center; gap: 10px; padding: 10px 16px; background: " + tint(T.err, 6) + "; font-size: 12.5px; color: " + T.label + "; }",
			".cs-confirm > span { flex: 1; min-width: 0; }",

			".cs-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin: 0 0 22px; }",
			".cs-stat { padding: 14px 16px; border-radius: 12px; border: 0.5px solid " + CARD_LINE + "; background: " + CARD_FILL + "; min-width: 0; }",
			".cs-stat-k { font-size: 12px; line-height: 16px; color: " + T.label2 + "; }",
			".cs-stat-v { margin-top: 6px; font-size: 22px; line-height: 28px; font-weight: 600; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; color: " + T.label + "; }",
			".cs-stat-v small { margin-left: 3px; font-size: 13px; font-weight: 500; color: " + T.label2 + "; }",
			".cs-stat-s { margin-top: 2px; font-size: 11.5px; line-height: 16px; color: " + LABEL3 + "; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
			".cs-meter { height: 6px; margin-top: 10px; border-radius: 3px; background: " + QUIET + "; overflow: hidden; }",
			".cs-meter > i { display: block; height: 100%; border-radius: 3px; background: " + T.ok + "; transition: width .3s ease; }",
			".cs-meter-warn > i { background: " + T.warn + "; }",
			".cs-meter-err > i { background: " + T.err + "; }",

			".cs-quota { display: flex; align-items: center; gap: 16px; margin: 0 0 22px; padding: 14px 16px; border-radius: 12px; border: 0.5px solid " + CARD_LINE + "; background: " + CARD_FILL + "; }",
			".cs-quota-main { flex: 1; min-width: 0; }",
			".cs-quota-k { font-size: 12px; color: " + T.label2 + "; }",
			".cs-quota-v { display: flex; align-items: baseline; gap: 6px; margin-top: 2px; font-size: 22px; line-height: 28px; font-weight: 600; font-variant-numeric: tabular-nums; }",
			".cs-quota-v small { font-size: 12px; font-weight: 400; color: " + T.label2 + "; }",
			".cs-quota-side { flex: none; text-align: right; font-size: 12px; line-height: 18px; color: " + T.label2 + "; }",

			".cs-vendor { border-radius: 12px; border: 0.5px solid " + CARD_LINE + "; background: " + CARD_FILL + "; overflow: hidden; }",
			".cs-vendor + .cs-vendor { margin-top: 8px; }",
			".cs-vendor-head { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 56px; padding: 10px 16px; border: none; background: transparent;",
			"  cursor: pointer; text-align: left; font: inherit; color: inherit; }",
			".cs-vendor-head:hover { background: " + tint(T.label2, 4) + "; }",
			".cs-vendor-logo { flex: none; width: 32px; height: 32px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center;",
			"  background: " + T.label + "; color: " + T.base + "; font-size: 14px; font-weight: 700; box-shadow: inset 0 0 0 0.5px rgba(255, 255, 255, .14); }",
			// Brand tiles keep their own colors in both themes.
			".cs-vendor-logo-grok, .cs-vendor-logo-openai { background: #0d0d0d; color: #fff; }",
			".cs-vendor-logo-claude { background: #f5f0e8; color: #d97757; box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, .08); }",
			".cs-vendor-logo svg { display: block; }",
			".cs-avatar { overflow: hidden; }",
			".cs-avatar-img { width: 100%; height: 100%; object-fit: cover; display: block; }",
			".cs-avatar-edit { position: relative; flex: none; padding: 0; border: none; background: transparent; border-radius: 50%; cursor: pointer; }",
			".cs-avatar-edit:disabled { cursor: default; }",
			".cs-avatar-cam { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; border-radius: 50%;",
			"  background: rgba(0, 0, 0, .45); color: #fff; font-size: 11px; font-weight: 500; opacity: 0; transition: opacity .15s ease; }",
			".cs-avatar-edit:hover .cs-avatar-cam, .cs-avatar-edit:focus-visible .cs-avatar-cam { opacity: 1; }",
			".cs-name-edit { display: flex; align-items: center; gap: 8px; }",
			".cs-name-edit .cs-input { max-width: 220px; height: 30px; }",
			"form.cs-set-row .cs-input { flex: 1; min-width: 0; height: 30px; }",
			".cs-vendor-chev { flex: none; width: 16px; height: 16px; background: " + T.label2 + "; transition: transform .2s ease;",
			"  -webkit-mask: " + CHEVRON + " center / 16px 16px no-repeat; mask: " + CHEVRON + " center / 16px 16px no-repeat; transform: rotate(-90deg); }",
			".cs-vendor.is-open .cs-vendor-chev { transform: none; }",
			".cs-vendor-body { border-top: 0.5px solid " + T.border1 + "; }",
			".cs-vendor-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px; }",
			".cs-vendor-msg { padding: 0 16px 16px; font-size: 12.5px; line-height: 20px; color: " + T.label2 + "; }",

			".cs-seg { display: inline-flex; gap: 2px; padding: 2px; border-radius: 9px; background: " + QUIET + "; }",
			".cs-seg button { height: 26px; padding: 0 12px; border: none; border-radius: 7px; background: transparent; cursor: pointer;",
			"  color: " + T.label2 + "; font: 500 12.5px/1 " + FONT + "; transition: background-color .15s ease, color .15s ease; }",
			".cs-seg button:hover { color: " + T.label + "; }",
			".cs-seg button.is-on { background: " + T.base + "; color: " + T.label + "; box-shadow: 0 1px 2px rgba(0, 0, 0, .08), 0 0 0 0.5px " + T.border1 + "; }",

			".cs-mlist > * + * { border-top: 0.5px solid " + T.border1 + "; }",
			".cs-mrow { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 8px 16px; }",
			".cs-mrow-off .cs-mrow-name { color: " + T.label2 + "; }",
			".cs-mrow-name { flex: 1; min-width: 0; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 13.5px; font-weight: 500; }",
			".cs-mrow-name > span:first-child { margin-right: 2px; }",
			".cs-mrow-tiers { flex: none; display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 6px; max-width: 62%; }",
			".cs-tick { flex: none; width: 18px; height: 18px; border-radius: 5px; padding: 0; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;",
			"  border: 1.5px solid " + T.border2 + "; background: " + T.base + "; color: " + T.base + "; transition: background-color .15s ease, border-color .15s ease; }",
			".cs-tick:hover { border-color: " + T.label2 + "; }",
			".cs-tick.is-on { background: " + T.label + "; border-color: " + T.label + "; }",
			".cs-tick svg { display: block; opacity: 0; }",
			".cs-tick.is-on svg { opacity: 1; }",
			".cs-chip { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 9px; border-radius: 12px; cursor: pointer;",
			"  border: 0.5px solid " + T.border2 + "; background: transparent; color: " + T.label2 + "; font: 500 12px/1 " + FONT + ";",
			"  transition: background-color .15s ease, color .15s ease, border-color .15s ease; }",
			".cs-chip:hover { color: " + T.label + "; border-color: " + T.label2 + "; }",
			".cs-chip.is-on { background: " + tint(T.label, 8) + "; border-color: " + tint(T.label, 30) + "; color: " + T.label + "; }",
			".cs-chip-fast.is-on { background: " + tint(T.warn, 14) + "; border-color: " + tint(T.warn, 45) + "; color: " + T.warn + "; }",
			".cs-chip svg { display: block; }",

			// Sidebar: new session + global panels (plugins), above the workspaces.
			".cs-side-new { flex: none; padding: 2px 10px 6px; }",
			".cs-new { display: flex; align-items: center; gap: 8px; width: 100%; height: 36px; padding: 0 12px; border-radius: 10px; cursor: pointer;",
			"  border: 0.5px solid " + T.border2 + "; background: " + T.base + "; color: " + T.label + "; font: 500 13px/1 " + FONT + ";",
			"  box-shadow: 0 1px 2px rgba(0, 0, 0, .04); transition: background-color .15s ease; }",
			".cs-new:hover { background: " + HOVER + "; }",
			".cs-new svg { flex: none; display: block; }",
			".cs-side-nav { flex: none; display: flex; flex-direction: column; gap: 2px; padding: 0 10px 8px; }",
			".cs-nav-row { display: flex; align-items: center; gap: 8px; width: 100%; height: 34px; padding: 0 12px; border: none; border-radius: 8px; cursor: pointer;",
			"  background: transparent; color: " + T.label + "; font: 400 13px/1 " + FONT + "; text-align: left; }",
			".cs-nav-row:hover { background: var(--dsw-specific-sidebar-nav-item-hover, " + HOVER + "); }",
			".cs-nav-row.is-on { background: var(--dsw-specific-sidebar-nav-item-active, " + tint(T.label2, 12) + "); font-weight: 500; }",
			".cs-nav-glyph { flex: none; width: 16px; height: 16px; display: inline-flex; align-items: center; justify-content: center; color: " + T.label2 + "; }",
			".cs-nav-row.is-on .cs-nav-glyph { color: " + T.label + "; }",
			".cs-side-rail .cs-side-new, .cs-side-rail .cs-side-nav { display: flex; flex-direction: column; align-items: center; padding: 0; gap: 8px; }",
			".cs-side-rail .cs-new, .cs-side-rail .cs-nav-row { width: 36px; height: 36px; padding: 0; justify-content: center; border-radius: 10px; }",
			".cs-side-rail .cs-new { border-color: transparent; background: transparent; box-shadow: none; }",
			".cs-side-rail .cs-new:hover { background: " + HOVER + "; }",
			// One 10px gutter for everything in the wide column: the borrowed
			// workspace tree and the settings foot used to sit on the very edge.
			".cs-side:not(.cs-side-rail) .cs-pane-sess { padding: 0 10px; }",
			".cs-side:not(.cs-side-rail) .cs-foot { padding: 4px 10px 8px; }"
		].join("\n");

		// company-task-card-look-v2: the task card panel.
		const CARD_CSS = [
			".cs-tc { display: flex; flex-direction: column; height: 100%; min-height: 0; font-family: " + FONT + "; color: " + T.label + "; }",
			".cs-tc *, .cs-tc *::before, .cs-tc *::after { box-sizing: border-box; }",
			".cs-tc-head { flex: none; padding: 16px 18px 14px; border-bottom: 0.5px solid " + T.border1 + "; }",
			".cs-tc-top { display: flex; align-items: flex-start; gap: 8px; }",
			".cs-tc-title { flex: 1; min-width: 0; margin: 0; padding: 3px 6px; margin-left: -6px; border: 1px solid transparent; border-radius: 8px;",
			"  background: transparent; color: " + T.label + "; font: 600 17px/1.4 " + FONT + "; outline: none; width: 100%; }",
			".cs-tc-title:not([readonly]):hover { border-color: " + T.border1 + "; }",
			".cs-tc-title:not([readonly]):focus { border-color: " + T.brand + "; box-shadow: 0 0 0 3px " + tint(T.brand, 14) + "; }",
			".cs-tc-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px; margin-top: 8px; font-size: 12px; color: " + T.label2 + "; }",
			".cs-tc-who { display: inline-flex; align-items: center; gap: 6px; }",
			".cs-tc-who .cs-avatar { width: 20px; height: 20px; font-size: 10px; }",
			".cs-tc-arrow { color: " + LABEL3 + "; }",
			".cs-tc-steps { display: flex; align-items: center; gap: 0; margin-top: 14px; }",
			".cs-tc-step { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: " + LABEL3 + "; white-space: nowrap; }",
			".cs-tc-step i { width: 8px; height: 8px; border-radius: 50%; background: " + T.border2 + "; flex: none; }",
			".cs-tc-step.is-done { color: " + T.label2 + "; }",
			".cs-tc-step.is-done i { background: " + T.ok + "; }",
			".cs-tc-step.is-now { color: " + T.label + "; font-weight: 600; }",
			".cs-tc-step.is-now i { background: " + T.brand + "; box-shadow: 0 0 0 3px " + tint(T.brand, 18) + "; }",
			".cs-tc-step.is-bad { color: " + T.err + "; font-weight: 600; }",
			".cs-tc-step.is-bad i { background: " + T.err + "; box-shadow: 0 0 0 3px " + tint(T.err, 16) + "; }",
			".cs-tc-line { flex: 1; height: 1px; min-width: 14px; margin: 0 8px; background: " + T.border2 + "; }",
			".cs-tc-line.is-done { background: " + T.ok + "; }",
			".cs-tc-body { flex: 1; min-height: 0; overflow-y: auto; padding: 6px 18px 18px; }",
			".cs-tc-sec { padding: 14px 0; }",
			".cs-tc-sec + .cs-tc-sec { border-top: 0.5px solid " + T.border1 + "; }",
			".cs-tc-sh { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }",
			".cs-tc-st { font-size: 12px; font-weight: 600; color: " + T.label2 + "; letter-spacing: 0.02em; }",
			".cs-tc-sx { font-size: 11.5px; color: " + LABEL3 + "; }",
			".cs-tc-text { width: 100%; min-height: 84px; resize: vertical; padding: 10px 12px; border-radius: 10px; border: 0.5px solid " + T.border2 + ";",
			"  background: " + T.base + "; color: " + T.label + "; font: 400 13px/1.65 " + FONT + "; outline: none; transition: border-color .15s ease, box-shadow .15s ease; }",
			".cs-tc-text:focus { border-color: " + T.brand + "; box-shadow: 0 0 0 3px " + tint(T.brand, 14) + "; }",
			".cs-tc-text::placeholder { color: " + LABEL3 + "; }",
			".cs-tc-read { padding: 10px 12px; border-radius: 10px; background: " + QUIET + "; font-size: 13px; line-height: 1.65; white-space: pre-wrap; word-break: break-word; }",
			".cs-tc-read.is-empty { color: " + LABEL3 + "; }",
			".cs-tc-hint { margin-top: 6px; font-size: 11.5px; line-height: 1.5; color: " + LABEL3 + "; }",
			".cs-tc-saved { font-size: 11px; color: " + T.ok + "; }",
			".cs-tc-list { border-radius: 10px; border: 0.5px solid " + T.border1 + "; overflow: hidden; }",
			".cs-tc-list > * + * { border-top: 0.5px solid " + T.border1 + "; }",
			".cs-tc-item { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 8px 10px 8px 12px; cursor: default; }",
			".cs-tc-item.is-link { cursor: pointer; }",
			".cs-tc-item.is-link:hover { background: " + tint(T.label2, 5) + "; }",
			".cs-tc-item-main { flex: 1; min-width: 0; }",
			".cs-tc-item-t { font-size: 13px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-tc-item-d { margin-top: 1px; font-size: 11.5px; color: " + T.label2 + "; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-tc-ico { flex: none; width: 28px; height: 28px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center;",
			"  background: " + QUIET + "; color: " + T.label2 + "; font-size: 11px; font-weight: 600; }",
			".cs-tc-ico.is-live { background: " + tint(T.brand, 14) + "; color: " + T.brand + "; }",
			".cs-tc-empty { padding: 14px 12px; font-size: 12px; color: " + LABEL3 + "; text-align: center; }",
			".cs-tc-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }",
			".cs-tc-folder { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; padding: 7px 10px; border-radius: 9px; background: " + QUIET + "; font-size: 11.5px; color: " + T.label2 + "; }",
			".cs-tc-folder code { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: " + MONO + "; font-size: 11.5px; color: " + T.label + "; }",
			".cs-tc-stamp { position: relative; padding: 12px 14px; border-radius: 10px; font-size: 13px; line-height: 1.6; }",
			".cs-tc-stamp.is-ok { background: " + tint(T.ok, 10) + "; border: 0.5px solid " + tint(T.ok, 35) + "; }",
			".cs-tc-stamp.is-bad { background: " + tint(T.err, 8) + "; border: 0.5px solid " + tint(T.err, 30) + "; }",
			".cs-tc-stamp b { display: block; margin-bottom: 2px; font-size: 12px; }",
			".cs-tc-stamp.is-ok b { color: " + T.ok + "; }",
			".cs-tc-stamp.is-bad b { color: " + T.err + "; }",
			".cs-tc-events { margin: 0; padding: 0; list-style: none; }",
			".cs-tc-events li { position: relative; padding: 0 0 10px 16px; font-size: 12px; line-height: 1.5; color: " + T.label2 + "; }",
			".cs-tc-events li::before { content: \"\"; position: absolute; left: 3px; top: 6px; width: 6px; height: 6px; border-radius: 50%; background: " + T.border2 + "; }",
			".cs-tc-events li::after { content: \"\"; position: absolute; left: 5.5px; top: 14px; bottom: 0; width: 1px; background: " + T.border1 + "; }",
			".cs-tc-events li:last-child::after { display: none; }",
			".cs-tc-events b { font-weight: 500; color: " + T.label + "; }",
			".cs-tc-events span { color: " + LABEL3 + "; margin-left: 6px; font-size: 11px; }",
			".cs-tc-foot { flex: none; padding: 12px 18px 14px; border-top: 0.5px solid " + T.border1 + "; background: " + T.base + "; }",
			".cs-tc-foot .cs-tc-text { min-height: 60px; margin-bottom: 10px; }",
			".cs-tc-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }",
			".cs-tc-actions > .cs-tc-note { flex: 1; min-width: 0; margin: 0; font-size: 11.5px; line-height: 1.45; color: " + T.label2 + "; }",
			".cs-tc-form { display: flex; flex-direction: column; gap: 14px; padding-top: 14px; }",
			".cs-tc-form .cs-field > span { font-weight: 500; }",
			".cs-tc-err { margin-top: 8px; font-size: 12px; color: " + T.err + "; }"
		].join("\n");
		const LOOK_SPRING = "cubic-bezier(.32,1.45,.6,1)";
		// company-look-today-v1 (the user, 2026-11-24: 「today 这个界面就很好」, 极简, 液态玻璃的选中, 胶囊放大): the desk on a warm
		// off-white page; the left column a floating glass card; the middle switched by a glass capsule; the chat column
		// a sky-to-apricot page with 今天 / 聊天. The kernel's own parts are found by the stable part of their class
		// names ("_frame", "_sidebarCol", "_centerCol"), never the hashed whole. Dark: body[data-ds-dark-theme].
		const TODAY_CSS = [
			"body { --look-page: #f0f0ef; --look-glass: rgba(255,255,255,.62); --look-glass-line: rgba(255,255,255,.78); --look-card: #fff;",
			"  --look-ink: #1c1c1e; --look-ink2: #6e6e73; --look-ink3: #a1a1a6; --look-soft: rgba(120,120,128,.10); --look-thumb: rgba(120,120,128,.14);",
			"  --look-sky: #a9cbef; --look-mist: #cfe0f2; --look-peach: #f7dcc0; --look-accent: #2f6fe4; --look-red: #ff453a; --look-green: #30a46c; --look-orange: #c26a00;",
			"  --look-shadow: 0 1px 2px rgba(0,0,0,.04), 0 8px 24px rgba(0,0,0,.06); --look-float: 0 2px 8px rgba(0,0,0,.08), 0 10px 30px rgba(0,0,0,.08); }",
			"body[data-ds-dark-theme] { --look-page: #161618; --look-glass: rgba(40,40,44,.6); --look-glass-line: rgba(255,255,255,.08); --look-card: #232326;",
			"  --look-ink: #f2f2f4; --look-ink2: #a1a1a8; --look-ink3: #6c6c72; --look-soft: rgba(255,255,255,.07); --look-thumb: rgba(255,255,255,.14);",
			"  --look-sky: #1f3a5e; --look-mist: #223349; --look-peach: #4a3626; --look-accent: #79a6ff; --look-red: #ff6961; --look-green: #5fd38a; --look-orange: #ffb340;",
			"  --look-shadow: 0 1px 2px rgba(0,0,0,.3), 0 8px 24px rgba(0,0,0,.3); --look-float: 0 2px 8px rgba(0,0,0,.4), 0 10px 30px rgba(0,0,0,.35); }",
			// The user (2026-11-24): 「左边能不能是毛玻璃，中间渐变也优化一下」 — the page is soft light (sky at the top left,
			// apricot at the bottom right, mist between, as the chat column), so the left card has something to frost.
			"html, body { background-color: var(--look-page) !important; background-image: var(--look-wash) !important; background-attachment: fixed !important; }",
			"body { --look-wash: radial-gradient(1200px 820px at -8% -12%, rgba(150,190,236,.95), transparent 62%), radial-gradient(1000px 760px at 108% 112%, rgba(245,208,170,.95), transparent 60%),",
			"  radial-gradient(820px 600px at 58% 36%, rgba(200,220,244,.7), transparent 70%), linear-gradient(180deg, #e9eff7 0%, #f4efe9 100%); }",
			"body[data-ds-dark-theme] { --look-wash: radial-gradient(1100px 760px at -8% -12%, rgba(31,58,94,.75), transparent 62%), radial-gradient(900px 700px at 108% 112%, rgba(74,54,38,.7), transparent 60%),",
			"  radial-gradient(760px 560px at 58% 38%, rgba(34,51,73,.5), transparent 70%), linear-gradient(180deg, #17191d 0%, #161618 100%); }",
			"[class*='_frame'] { background: transparent !important; overflow-x: clip !important; }",
			"[class*='_centerCol'] [class$='_root']:not([data-testid='todo-panel']), [class*='_centerCol'] [class*='_root ']:not([data-testid='todo-panel']) { background: transparent !important; }",
			// The task bar over the composer (the kernel's todo panel): its own glass, a frosted tint the text behind blurs under.
			"[class*='_centerCol'] [data-testid='todo-panel'] { background: rgba(255,255,255,.55) !important; -webkit-backdrop-filter: blur(22px) saturate(1.7) !important;",
			"  backdrop-filter: blur(22px) saturate(1.7) !important; border: 1px solid var(--look-glass-line) !important; }",
			"body[data-ds-dark-theme] [class*='_centerCol'] [data-testid='todo-panel'] { background: rgba(30,32,38,.55) !important; }",
			// the left column: a floating glass card
			"[class*='_sidebarCol'] { background: transparent !important; border: 0 !important; padding: 10px 0 10px 10px; box-sizing: border-box; }",
			".cs-side { background: linear-gradient(180deg, rgba(255,255,255,.52), rgba(255,255,255,.34)) !important; border: 1px solid rgba(255,255,255,.7); border-radius: 22px;",
			"  box-shadow: 0 1px 1px rgba(255,255,255,.6) inset, 0 10px 34px rgba(40,70,120,.10); backdrop-filter: blur(36px) saturate(190%); -webkit-backdrop-filter: blur(36px) saturate(190%); overflow: hidden; }",
			"body[data-ds-dark-theme] .cs-side { background: linear-gradient(180deg, rgba(48,50,58,.55), rgba(34,36,42,.42)) !important; border-color: rgba(255,255,255,.08); box-shadow: 0 10px 34px rgba(0,0,0,.35); }",
			// rows inside the glass: lighter hovers so the frost shows through
			".cs-side [class*='_item']:hover, .cs-side [class*='_row']:hover { background: rgba(255,255,255,.35); }",
			".cs-look-nav { position: relative; flex: none; display: flex; flex-direction: column; gap: 2px; padding: 4px 10px 10px; }",
			".cs-look-nav.is-rail { align-items: center; padding: 4px 0 10px; gap: 6px; }",
			".cs-look-pill { position: absolute; z-index: 0; border-radius: 14px; background: var(--look-card); box-shadow: var(--look-shadow), inset 0 1px 0 rgba(255,255,255,.7);",
			"  transition: top .5s " + LOOK_SPRING + ", height .5s " + LOOK_SPRING + ", left .3s ease, width .3s ease, opacity .2s; pointer-events: none; opacity: 0; }",
			"body[data-ds-dark-theme] .cs-look-pill { box-shadow: var(--look-shadow), inset 0 1px 0 rgba(255,255,255,.08); }",
			".cs-look-nav.is-rail .cs-look-pill { box-shadow: 0 1px 3px rgba(0,0,0,.10), 0 6px 16px rgba(0,0,0,.08), inset 0 1px 0 rgba(255,255,255,.7); }",
			".cs-side .cs-foot { margin-top: auto; }",
			"[class*='_sidebarCol'] { padding-left: 8px !important; }",
			".cs-look-row { position: relative; z-index: 1; display: flex; align-items: center; gap: 11px; width: 100%; height: 40px; padding: 0 12px; border: 0; border-radius: 14px;",
			"  background: transparent; color: var(--look-ink2); font: 500 14px/1 " + FONT + "; text-align: left; cursor: pointer; transform-origin: left center;",
			"  transition: transform .14s ease-out, color .2s; }",
			".cs-look-row:hover { color: var(--look-ink); }",
			".cs-look-row.is-on { color: var(--look-ink); font-weight: 600; }",
			".cs-look-nav.is-rail .cs-look-row { width: 42px; height: 42px; padding: 0; justify-content: center; transform-origin: center; }",
			".cs-look-glyph { flex: none; width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center; transition: transform .45s " + LOOK_SPRING + ", color .2s; }",
			".cs-look-row.is-on .cs-look-glyph { transform: scale(1.2); color: var(--look-accent); }",
			".cs-look-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-look-count { font: 400 12px/1 " + FONT + "; color: var(--look-ink3); }",
			".cs-look-dot { position: absolute; top: 9px; right: 9px; width: 7px; height: 7px; border-radius: 50%; background: var(--look-red); }",
			// 「我」
			".cs-me { position: relative; }",
			".cs-me-btn { display: flex; align-items: center; gap: 10px; width: 100%; padding: 6px; border: 0; border-radius: 16px; background: transparent; cursor: pointer;",
			"  color: var(--look-ink); font: 500 13.5px/1.2 " + FONT + "; text-align: left; transition: background .2s; }",
			".cs-me-btn:hover { background: var(--look-soft); }",
			".cs-me.is-rail .cs-me-btn { width: 44px; justify-content: center; padding: 4px; margin: 0 auto; }",
			".cs-me-pic { flex: none; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; font: 600 14px/1 " + FONT + "; color: var(--look-ink);",
			"  background: linear-gradient(160deg, var(--look-sky), var(--look-peach)); transition: transform .4s " + LOOK_SPRING + "; }",
			".cs-me-btn:hover .cs-me-pic { transform: scale(1.08); }",
			".cs-me-name { display: flex; flex-direction: column; gap: 2px; min-width: 0; }",
			".cs-me-name small, .cs-me-head small { font-weight: 400; font-size: 12px; color: var(--look-ink2); }",
			".cs-me-menu { position: fixed; z-index: 2000; width: 236px; padding: 8px; border-radius: 20px;",
			"  background: var(--look-glass); border: 1px solid var(--look-glass-line); box-shadow: var(--look-float);",
			"  backdrop-filter: blur(30px) saturate(170%); -webkit-backdrop-filter: blur(30px) saturate(170%); transform-origin: 16px 100%;",
			"  visibility: hidden; opacity: 0; transform: scale(.6); pointer-events: none; transition: transform .4s " + LOOK_SPRING + ", opacity .18s, visibility 0s .4s; }",
			".cs-me-menu.is-open { visibility: visible; opacity: 1; transform: none; pointer-events: auto; transition: transform .4s " + LOOK_SPRING + ", opacity .18s, visibility 0s; }",
			".cs-me-head { display: flex; align-items: center; gap: 10px; padding: 6px 8px 10px; font: 400 13px/1.3 " + FONT + "; color: var(--look-ink); }",
			".cs-me-head b { display: block; font-weight: 600; font-size: 14px; }",
			".cs-me-item { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 38px; padding: 0 10px; border: 0; border-radius: 12px; background: transparent;",
			"  color: var(--look-ink); font: 400 14px/1 " + FONT + "; cursor: pointer; text-align: left; transition: background .15s, transform .3s " + LOOK_SPRING + "; }",
			".cs-me-item:hover { background: var(--look-soft); transform: translateX(2px); }",
			".cs-me-item svg { color: var(--look-ink2); flex: none; }",
			".cs-me-item.is-danger { color: #e5484d; } .cs-me-item.is-danger svg { color: #e5484d; }",
			".cs-me-settings { padding: 0 2px; } .cs-me-settings > * { width: 100%; }",
			".cs-me-line { height: 1px; margin: 6px 8px; background: var(--look-soft); }",
			// the middle's switch
			".cs-mid-switch { position: fixed; top: 8px; z-index: 1500; transform: translateX(-50%); display: flex; gap: 2px; padding: 4px; border-radius: 22px;",
			"  background: var(--look-glass); border: 1px solid var(--look-glass-line); box-shadow: var(--look-float);",
			"  backdrop-filter: blur(24px) saturate(160%); -webkit-backdrop-filter: blur(24px) saturate(160%); }",
			".cs-mid-thumb { position: absolute; top: 4px; bottom: 4px; border-radius: 18px; background: var(--look-thumb); transition: left .5s " + LOOK_SPRING + ", width .5s " + LOOK_SPRING + "; }",
			".cs-mid-tab { position: relative; z-index: 1; height: 32px; padding: 0 16px; border: 0; border-radius: 18px; background: transparent; cursor: pointer;",
			"  color: var(--look-ink2); font: 500 14.5px/1 " + FONT + "; transition: transform .14s ease-out, color .2s; }",
			".cs-mid-tab.is-on { color: var(--look-ink); font-weight: 600; }",
			// the chat column: a page of its own
			"@media " + CHAT_DOCK_MEDIA + " {",
			"  html[data-company-chat-dock] #root { padding-right: calc(var(--company-chat-dock-width) + 20px) !important; }",
			"}",
			".cs-look-dock { top: 10px !important; right: 10px !important; bottom: 10px !important; border-radius: 24px; overflow: hidden; border: 1px solid var(--look-glass-line) !important;",
			"  background: linear-gradient(180deg, var(--look-sky) 0%, var(--look-mist) 40%, var(--look-peach) 100%) !important; box-shadow: var(--look-shadow); }",
			// company-dock-glass-light-v1 (the user, 2026-11-26: 「工件界面里 白天的皮肤背景改成跟其他一样」): by day the right column is
			// the left column's frosted glass over the page's own wash, not a sky-to-apricot card of its own. Night as it was.
			"body:not([data-ds-dark-theme]) .cs-look-dock { background: linear-gradient(180deg, rgba(255,255,255,.52), rgba(255,255,255,.34)) !important;",
			"  border: 1px solid rgba(255,255,255,.7) !important; box-shadow: 0 1px 1px rgba(255,255,255,.6) inset, 0 10px 34px rgba(40,70,120,.10);",
			"  backdrop-filter: blur(36px) saturate(190%); -webkit-backdrop-filter: blur(36px) saturate(190%); }",
			".cs-dock-head { flex: none; display: flex; justify-content: center; padding: 12px 12px 6px; }",
			".cs-dock-seg { position: relative; display: flex; gap: 2px; padding: 4px; border-radius: 22px; background: rgba(255,255,255,.55); border: 1px solid rgba(255,255,255,.7);",
			"  box-shadow: 0 4px 18px rgba(40,70,120,.10); backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px); }",
			"body[data-ds-dark-theme] .cs-dock-seg { background: rgba(40,44,54,.6); border-color: rgba(255,255,255,.1); }",
			".cs-dock-thumb { position: absolute; top: 4px; bottom: 4px; border-radius: 18px; background: var(--look-thumb); transition: left .5s " + LOOK_SPRING + ", width .5s " + LOOK_SPRING + "; }",
			".cs-dock-tab { position: relative; z-index: 1; height: 32px; padding: 0 18px; border: 0; border-radius: 18px; background: transparent; cursor: pointer;",
			"  color: var(--look-ink2); font: 500 15px/1 " + FONT + "; transition: transform .3s " + LOOK_SPRING + ", color .2s; }",
			".cs-dock-tab:hover { transform: scale(1.06); } .cs-dock-tab.is-on { color: var(--look-ink); font-weight: 600; }",
			".cs-dock-dot { position: absolute; top: 5px; right: 7px; width: 7px; height: 7px; border-radius: 50%; background: var(--look-red); }",
			".cs-dock-body { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; }",
			".cs-dock-chat { position: absolute; inset: 0; display: flex; flex-direction: column; }",
			".cs-dock-body.is-today .cs-dock-chat { pointer-events: none; }",
			// 今天
			".cs-today { position: absolute; inset: 0; z-index: 2; overflow: auto; padding: 6px 14px 16px; font-family: " + FONT + "; color: var(--look-ink); }",
			".cs-today-date { text-align: center; font-size: 12.5px; color: var(--look-ink2); margin: 4px 0 10px; }",
			".cs-today-card { margin: 0 0 12px; padding: 14px 16px; border-radius: 22px; background: var(--look-glass); border: 1px solid var(--look-glass-line); box-shadow: var(--look-shadow);",
			"  backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px); transition: transform .4s " + LOOK_SPRING + "; }",
			".cs-today-card:hover { transform: translateY(-2px); }",
			".cs-today-card h3 { display: flex; justify-content: space-between; margin: 0 0 6px; font-size: 15px; font-weight: 600; }",
			".cs-today-card h3 small { font-weight: 400; color: var(--look-ink3); font-size: 12px; }",
			// company-opencli-local-v1: 连接浏览器
			".cs-browser p { margin: 0 0 6px; font-size: 12.5px; line-height: 1.55; color: var(--look-ink2); }",
			".cs-browser ol { margin: 4px 0 10px; padding-left: 18px; font-size: 12.5px; line-height: 1.6; color: var(--look-ink); }",
			".cs-browser ol li { margin: 2px 0; }",
			".cs-browser code { font-size: 11.5px; word-break: break-all; color: var(--look-ink2); }",
			".cs-browser-btns { display: flex; flex-wrap: wrap; gap: 6px; }",
			".cs-browser-btn { border: 1px solid var(--look-glass-line); background: transparent; color: var(--look-ink); border-radius: 999px; padding: 4px 11px; font-size: 12px; cursor: pointer; font-family: inherit; }",
			".cs-browser-btn:hover { background: var(--look-soft); }",
			".cs-browser-btn.is-main { background: var(--look-accent); border-color: transparent; color: #fff; }",
			".cs-browser-btn:disabled { opacity: .55; cursor: default; }",
			".cs-browser-ok { margin: 0 0 12px; text-align: center; font-size: 12px; color: var(--look-ink3); }",
			// company-opencli-once-v1: a computer connected before: one quiet line, not the steps.
			".cs-browser-line { margin: 0 0 10px; text-align: center; font-size: 12px; line-height: 1.5; color: var(--look-ink3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
			".cs-browser-link { border: 0; background: none; padding: 0; margin: 0; color: var(--look-accent); font: inherit; cursor: pointer; }",
			".cs-browser-link:disabled { color: var(--look-ink3); cursor: default; }",
			".cs-today-row { display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 2px; border: 0; border-top: 1px solid var(--look-soft); background: transparent;",
			"  color: var(--look-ink); font: 400 14px/1.4 " + FONT + "; text-align: left; cursor: pointer; }",
			".cs-today-row:first-of-type { border-top: 0; }",
			".cs-today-box { width: 18px; height: 18px; flex: none; border-radius: 6px; border: 1.5px solid var(--look-ink3); transition: transform .35s " + LOOK_SPRING + "; }",
			".cs-today-row:hover .cs-today-box { transform: scale(1.15); border-color: var(--look-accent); }",
			".cs-today-t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-today-d { flex: none; font-size: 12px; color: var(--look-ink2); } .cs-today-d.is-late { color: #e5484d; font-weight: 600; }",
			".cs-today-empty { margin: 4px 0 2px; font-size: 13.5px; color: var(--look-ink2); }",
			".cs-today-foot { text-align: center; font-size: 12.5px; color: var(--look-ink2); margin: 18px 0 0; }",
			// the user: 「对话框不放模型选项，默认 6.2 sol 高推理」「不要工作区了」. The model is the site default
			// (gateway.env DEFAULT_MODEL / DEFAULT_EFFORT, synced at sign-in); the workspace stays the default one.
			"[class*='_centerCol'] [class*='_root']:has(> button[aria-label^='选择模型']), [class*='_centerCol'] button[aria-label^='选择模型'] { display: none !important; }",
			"[class*='_centerCol'] button[aria-label='选择工作区'] { display: none !important; }",
			".cs-pane-sess [class*='_sectionLabel'] { font-size: 0 !important; }",
			".cs-pane-sess [class*='_sectionLabel']::after { content: '最近'; font-size: 12px; color: var(--look-ink3); }",
			".cs-pane-sess [class*='_projectRow'] { display: none !important; }",
			// ERP / 邮箱 in the middle: a card like the two columns beside it.
			// The user (2026-11-24): no card behind ERP / 邮箱, the page as the 助手 one; only room under the switch.
			"[data-company-erp], .tm-root { background: transparent !important; box-sizing: border-box; }",
			// The user (2026-11-24: 「助手 ERP 邮箱遮住了一点对话窗口，往下移动一点」): the whole middle column starts under
			// the capsule (top 8px + 42px), for the conversation's title row as for ERP and 邮箱.
			"[class*='_centerCol'] { padding-top: 56px !important; box-sizing: border-box; }",
			// company-flow-motion-v1: the three regions a switch can change, and how each one goes (blur out, focus in, a soft
			// spring); a region that did not change crossfades with itself and so stands still. The page itself does not fade.
			// company-vt-only-while-switching-v1 (the user, 2026-11-25: 「对话框上面这个任务栏的毛玻璃没起效」): WebKit (the Mac
			// window) does not blur through a backdrop-filter inside an element that carries a view-transition-name, so the
			// names are on only while a switch runs (html.cs-vt-on, set by flowSwap) and the glass works the rest of the time.
			"html.cs-vt-on [class*='_centerCol'] { view-transition-name: cs-mid; }",
			// company-dock-art-v1: the kernel's right column inside the chat column's 工件 page (under its 今天 / 聊天 / 工件),
			// hidden on the other two; its resize handle goes with it. Only while the chat column is there (wide windows).
			"html[data-company-chat-dock] [data-rightbar-col] { position: fixed !important; top: 108px; right: 11px; bottom: 11px; width: calc(var(--company-chat-dock-width) - 2px) !important;",
			"  z-index: 6; border-radius: 0 0 23px 23px; overflow: hidden; background: var(--look-card); visibility: hidden; opacity: 0; pointer-events: none; }",
			"html[data-company-chat-dock][data-cs-dock-page='art'] [data-rightbar-col]:has([data-sidebar-right-open='true']) { visibility: visible; opacity: 1; pointer-events: auto; animation: cs-flow-in .5s cubic-bezier(.22,1,.36,1) both; }",
			"html[data-company-chat-dock] [data-rightbar-col] [data-sidebar-right-panel] { width: 100% !important; height: 100%; }",
			"html[data-company-chat-dock] [class*='_frame'] > [class*='_handle'] ~ [class*='_handle'] { display: none !important; }",
			".cs-art { position: absolute; inset: 0; display: flex; flex-direction: column; font-family: " + FONT + "; color: var(--look-ink); }",
			".cs-art-head { flex: none; display: flex; align-items: center; gap: 8px; padding: 6px 18px 10px; }",
			".cs-art-head b { font-size: 15px; font-weight: 600; } .cs-art-head small { font-size: 12.5px; color: var(--look-ink2); }",
			".cs-art-refresh { margin-left: auto; width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--look-glass-line); background: var(--look-glass); color: var(--look-ink2);",
			"  display: grid; place-items: center; cursor: pointer; transition: transform .4s " + LOOK_SPRING + "; }",
			".cs-art-refresh:hover { transform: scale(1.08); color: var(--look-ink); } .cs-art-refresh.is-busy svg { animation: cs-art-spin .9s linear infinite; }",
			"@keyframes cs-art-spin { to { transform: rotate(360deg); } }",
			".cs-art-list { flex: 1; min-height: 0; overflow-y: auto; padding: 0 12px 16px; display: flex; flex-direction: column; gap: 8px; }",
			".cs-art-group { margin: 8px 6px 0; font-size: 12px; color: var(--look-ink2); }",
			".cs-art-card.is-file .cs-art-icon b { font-size: 9.5px; font-weight: 700; letter-spacing: .02em; }",
			".cs-art-card[data-kind='sheet'] .cs-art-icon { color: #188038; background: rgba(24,128,56,.12); } .cs-art-card[data-kind='pdf'] .cs-art-icon { color: #d93025; background: rgba(217,48,37,.11); }",
			".cs-art-card[data-kind='image'] .cs-art-icon { color: #a142f4; background: rgba(161,66,244,.11); } .cs-art-card[data-kind='cad'] .cs-art-icon { color: #e37400; background: rgba(227,116,0,.12); }",
			".cs-art-card[data-kind='doc'] .cs-art-icon { color: #1a73e8; background: rgba(26,115,232,.11); } .cs-art-card[data-kind='slides'] .cs-art-icon { color: #c5221f; background: rgba(197,34,31,.1); }",
			".cs-zip-head { flex: none; display: flex; align-items: center; gap: 8px; padding: 0 6px; } .cs-zip-sum { flex: 1; min-width: 0; font-size: 12.5px; color: var(--look-ink2); }",
			".cs-zip-list { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; padding: 2px 2px 8px; }",
			".cs-zip-group { border-radius: 16px; border: 1px solid var(--look-glass-line); background: var(--look-glass); overflow: hidden; }",
			".cs-zip-dir { padding: 8px 14px; font-size: 12px; color: var(--look-ink2); border-bottom: 1px solid var(--look-glass-line); }",
			".cs-zip-row { display: flex; align-items: center; gap: 10px; padding: 8px 14px; font-size: 13px; color: var(--look-ink); } .cs-zip-row + .cs-zip-row { border-top: 1px solid var(--look-glass-line); }",
			".cs-zip-ext { flex: none; width: 34px; font-size: 9.5px; font-weight: 700; text-align: center; color: var(--look-ink2); } .cs-zip-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-zip-size { flex: none; font-size: 12px; color: var(--look-ink3); font-variant-numeric: tabular-nums; }",
			".cs-zip-row[data-kind='cad'] .cs-zip-ext { color: #e37400; } .cs-zip-row[data-kind='pdf'] .cs-zip-ext { color: #d93025; } .cs-zip-row[data-kind='sheet'] .cs-zip-ext { color: #188038; } .cs-zip-row[data-kind='image'] .cs-zip-ext { color: #a142f4; }",
			".cs-art-card[data-kind='archive'] .cs-art-icon { color: #8d6e63; background: rgba(141,110,99,.14); }",
			// company-no-guide-v1 (the user, 2026-11-29: 「我从这个位置关闭工件以后 会出现这个界面 我要求永远不要再出现」): the column's
			// 开始 tab is not shown; when it would be all that is left the column closes (back to 全部工件).
			"[data-dockkit-tab-quiet], [data-dockkit-tab][data-cs-guide-tab] { display: none !important; }",
			// company-dock-max-v1 (the user, 2026-11-29: 「全屏要做」): the column's 全屏 button lays the column over the window,
			// only when pressed (data-cs-col-max, set by the click, never by the kernel's own narrow-column fullscreen).
			"html[data-company-chat-dock][data-cs-col-max] [data-rightbar-col] { top: 11px !important; left: 11px !important; right: 11px !important; bottom: 11px !important; width: auto !important;",
			"  z-index: 1600; border-radius: 23px; visibility: visible !important; opacity: 1 !important; pointer-events: auto !important; }",
			".cs-art-who { flex: none; display: flex; gap: 6px; padding: 0 16px 10px; overflow-x: auto; scrollbar-width: none; } .cs-art-who::-webkit-scrollbar { display: none; }",
			".cs-art-who-chip { flex: none; height: 28px; padding: 0 12px; border-radius: 14px; border: 1px solid var(--look-glass-line); background: var(--look-glass); color: var(--look-ink2);",
			"  font: inherit; font-size: 12.5px; cursor: pointer; transition: background .2s, color .2s; }",
			".cs-art-who-chip:hover { color: var(--look-ink); } .cs-art-who-chip.is-on { background: var(--look-accent); border-color: transparent; color: #fff; }",
			".cs-art-card { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; border-radius: 18px; text-align: left; cursor: pointer;",
			"  border: 1px solid var(--look-glass-line); background: var(--look-glass); box-shadow: var(--look-shadow); color: var(--look-ink); font: inherit;",
			"  backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); transition: transform .4s " + LOOK_SPRING + ", background .2s; animation: cs-flow-in .55s cubic-bezier(.22,1,.36,1) both; }",
			".cs-art-card:hover { transform: translateY(-2px); background: var(--look-card); }",
			".cs-art-card:nth-child(2) { animation-delay: .04s; } .cs-art-card:nth-child(3) { animation-delay: .08s; } .cs-art-card:nth-child(4) { animation-delay: .12s; } .cs-art-card:nth-child(n+5) { animation-delay: .16s; }",
			".cs-art-icon { flex: none; width: 36px; height: 36px; border-radius: 12px; display: grid; place-items: center; color: var(--look-accent); background: var(--look-soft); }",
			".cs-art-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }",
			".cs-art-text b { font-size: 14px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-art-text small { font-size: 12px; color: var(--look-ink3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-art-when { flex: none; align-self: flex-start; padding-top: 2px; font-size: 12px; color: var(--look-ink2); }",
			".cs-art-card.is-ghost { cursor: default; height: 62px; animation: cs-art-ghost 1.4s ease-in-out infinite alternate; }",
			".cs-art-card.is-ghost i { display: block; height: 10px; border-radius: 5px; background: var(--look-soft); }",
			".cs-art-card.is-ghost i:first-child { width: 36px; height: 36px; border-radius: 12px; } .cs-art-card.is-ghost i:last-child { flex: 1; max-width: 60%; }",
			"@keyframes cs-art-ghost { from { opacity: .55; } to { opacity: 1; } }",
			".cs-art-empty { margin: 40px 24px; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; color: var(--look-ink2); font-size: 13px; }",
			".cs-art-empty b { color: var(--look-ink); font-size: 15px; font-weight: 600; }",
			".cs-art-view { position: absolute; inset: 0; display: flex; flex-direction: column; padding: 0 12px 12px; gap: 10px; font-family: " + FONT + "; animation: cs-flow-in .5s cubic-bezier(.22,1,.36,1) both; }",
			".cs-art-bar { flex: none; display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 4px 0 4px; }",
			".cs-art-bar-back { flex: none; width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--look-glass-line); background: var(--look-glass); color: var(--look-ink);",
			"  display: grid; place-items: center; cursor: pointer; transition: transform .4s " + LOOK_SPRING + "; }",
			".cs-art-bar-back:hover { transform: scale(1.08) translateX(-1px); }",
			".cs-art-bar-title { flex: 1; min-width: 0; font-size: 14.5px; font-weight: 600; color: var(--look-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-art-sheet { position: relative; flex: 1; min-height: 0; border-radius: 18px; overflow: hidden; background: #fff; border: 1px solid var(--look-glass-line); box-shadow: var(--look-shadow); }",
			// company-art-dark-v1 (the user, 2026-11-24: 「切换夜晚模式以后背景色一样变成深色渐变」): at night the sheet is no card;
			// the artifact itself is turned to dark inside its frame (ART_THEME_SHIM), on the column's own gradient.
			"body[data-ds-dark-theme] .cs-art-sheet { background: rgba(255,255,255,.035); border-color: rgba(255,255,255,.08); box-shadow: none; }",
			".cs-art-sheet iframe { display: block; width: 100%; height: 100%; border: 0; background: transparent; color-scheme: normal; }",
			// company-art-full-v1 (the user, 2026-11-24: 「工件页面能不能拖拽拉开…或者刷新旁边加一个全屏按钮」): the reader over the
			// whole window, on the column's gradient; Esc or the same button brings it back.
			".cs-art-bar .cs-art-refresh { margin-left: 0; }",
			// company-chat-forward-v1: 转发 — the chats to send an artifact to, newest first, several at once, a word with it.
			".cs-fwd-mask { position: fixed; inset: 0; z-index: 1800; display: grid; place-items: center; background: rgba(20,28,48,.18); backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px);",
			"  animation: cs-fwd-fade .25s ease-out both; font-family: " + FONT + "; }",
			"@keyframes cs-fwd-fade { from { opacity: 0; } to { opacity: 1; } }",
			".cs-fwd { width: min(420px, calc(100vw - 32px)); max-height: min(620px, calc(100vh - 48px)); display: flex; flex-direction: column; border-radius: 26px; overflow: hidden;",
			"  background: var(--look-card, #fff); border: 1px solid var(--look-glass-line); box-shadow: 0 30px 80px rgba(20,30,60,.28); color: var(--look-ink);",
			"  animation: cs-fwd-in .5s " + LOOK_SPRING + " both; }",
			"@keyframes cs-fwd-in { from { opacity: 0; transform: translateY(16px) scale(.96); } to { opacity: 1; transform: none; } }",
			".cs-fwd-head { display: flex; align-items: center; gap: 10px; padding: 16px 16px 8px 20px; }",
			".cs-fwd-head b { flex: 1; min-width: 0; font-size: 15px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-fwd-x { flex: none; width: 30px; height: 30px; border-radius: 50%; border: 0; background: var(--look-soft); color: var(--look-ink2); cursor: pointer; display: grid; place-items: center; }",
			".cs-fwd-search { margin: 4px 16px 6px; height: 38px; border-radius: 19px; border: 1px solid var(--look-glass-line); background: var(--look-soft, rgba(0,0,0,.04)); padding: 0 16px; font: inherit; font-size: 13.5px; color: var(--look-ink); outline: none; }",
			".cs-fwd-search:focus { border-color: var(--look-accent); }",
			".cs-fwd-picked { display: flex; flex-wrap: wrap; gap: 6px; padding: 4px 16px 2px; }",
			".cs-fwd-chip { display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 10px; border-radius: 13px; border: 0; background: var(--look-soft); color: var(--look-accent); font: inherit; font-size: 12.5px; cursor: pointer;",
			"  animation: cs-fwd-in .4s " + LOOK_SPRING + " both; }",
			".cs-fwd-sec { margin: 10px 20px 4px; font-size: 12px; color: var(--look-ink2); }",
			".cs-fwd-list { flex: 1; min-height: 120px; overflow-y: auto; padding: 0 8px 8px; }",
			".cs-fwd-row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 8px 12px; border: 0; border-radius: 14px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;",
			"  transition: background .15s, transform .35s " + LOOK_SPRING + "; }",
			".cs-fwd-row:hover { background: var(--look-soft); } .cs-fwd-row:active { transform: scale(.98); }",
			".cs-fwd-av { flex: none; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; color: #fff; font-size: 14px; font-weight: 600; }",
			".cs-fwd-av.is-grp { border-radius: 11px; }",
			".cs-fwd-name { flex: 1; min-width: 0; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-fwd-tag { flex: none; font-size: 11px; color: var(--look-ink2); padding: 1px 6px; border-radius: 6px; background: var(--look-soft); }",
			".cs-fwd-tick { flex: none; width: 20px; height: 20px; border-radius: 50%; border: 1.5px solid var(--look-ink3, rgba(0,0,0,.25)); display: grid; place-items: center; transition: all .3s " + LOOK_SPRING + "; }",
			".cs-fwd-row.is-on .cs-fwd-tick { background: var(--look-accent); border-color: var(--look-accent); transform: scale(1.08); }",
			".cs-fwd-foot { display: flex; gap: 8px; padding: 10px 16px 16px; border-top: 1px solid var(--look-glass-line); }",
			".cs-fwd-note { flex: 1; min-width: 0; height: 40px; border-radius: 20px; border: 1px solid var(--look-glass-line); background: var(--look-soft, rgba(0,0,0,.04)); padding: 0 16px; font: inherit; font-size: 13.5px; color: var(--look-ink); outline: none; }",
			".cs-fwd-send { flex: none; height: 40px; padding: 0 18px; border-radius: 20px; border: 0; background: var(--look-accent); color: #fff; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; transition: transform .35s " + LOOK_SPRING + ", opacity .2s; }",
			".cs-fwd-send:disabled { opacity: .45; cursor: default; } .cs-fwd-send:not(:disabled):hover { transform: scale(1.04); }",
			".cs-fwd-empty { padding: 30px 20px; text-align: center; font-size: 13px; color: var(--look-ink2); }",
			".cs-fwd-err { padding: 0 20px 6px; font-size: 12.5px; color: #d9363e; }",
			".cs-toast { position: fixed; left: 50%; bottom: 36px; z-index: 1900; transform: translateX(-50%); max-width: min(480px, calc(100vw - 32px)); padding: 10px 18px; border-radius: 22px;",
			"  background: rgba(30,36,52,.88); color: #fff; font-family: " + FONT + "; font-size: 13.5px; box-shadow: 0 12px 36px rgba(0,0,0,.22); animation: cs-toast-in .5s " + LOOK_SPRING + " both; }",
			".cs-toast.is-out { animation: cs-toast-out .3s ease-in both; }",
			".cs-toast-act { margin-left: 8px; border: 0; border-radius: 12px; padding: 3px 10px; background: rgba(255,255,255,.18); color: #fff; font: inherit; font-size: 12.5px; cursor: pointer; }",
			".cs-toast-act:hover { background: rgba(255,255,255,.28); } .cs-toast-act:disabled { opacity: .6; cursor: default; }",
			"@keyframes cs-toast-in { from { opacity: 0; transform: translate(-50%, 14px) scale(.94); } to { opacity: 1; transform: translate(-50%, 0); } }",
			"@keyframes cs-toast-out { to { opacity: 0; transform: translate(-50%, 8px) scale(.97); } }",
			".cs-view { position: fixed; z-index: 1750; display: flex; flex-direction: column; border-radius: 22px; overflow: hidden; font-family: " + FONT + ";",
			"  background: linear-gradient(180deg, var(--look-sky, #dfe9fb) 0%, var(--look-mist, #eef1f7) 40%, var(--look-peach, #f6e6d8) 100%);",
			"  border: 1px solid var(--look-glass-line); box-shadow: 0 30px 80px rgba(20,30,60,.30); animation: cs-view-in .5s " + LOOK_SPRING + " both; }",
			"@keyframes cs-view-in { from { opacity: 0; transform: translateY(14px) scale(.95); } to { opacity: 1; transform: none; } }",
			".cs-view-bar { flex: none; display: flex; align-items: center; gap: 8px; height: 52px; padding: 0 12px 0 12px; cursor: grab; user-select: none; }",
			"html.cs-view-moving, html.cs-view-moving * { cursor: grabbing !important; user-select: none !important; } html.cs-view-moving iframe { pointer-events: none !important; }",
			".cs-view-chip { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; padding: 6px 10px; border-radius: 14px; cursor: grab; -webkit-user-drag: element;",
			"  transition: background .2s, transform .35s " + LOOK_SPRING + "; }",
			".cs-view-chip:hover { background: var(--look-glass); } .cs-view-chip:active { transform: scale(.98); }",
			".cs-view-ext { flex: none; min-width: 34px; height: 34px; padding: 0 4px; border-radius: 10px; display: grid; place-items: center; font-size: 10.5px; font-weight: 700; color: #fff; background: var(--look-accent); }",
			".cs-view-name { min-width: 0; font-size: 14px; font-weight: 600; color: var(--look-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-view-bar .cs-art-refresh { margin-left: 0; flex: none; }",
			".cs-view-sheet { position: relative; flex: 1; min-height: 0; margin: 0 12px 12px; border-radius: 16px; overflow: hidden; background: #fff; border: 1px solid var(--look-glass-line); }",
			".cs-view-frame { display: block; width: 100%; height: 100%; border: 0; background: #fff; }",
			".cs-view-media { width: 100%; height: 100%; display: grid; place-items: center; background: rgba(0,0,0,.03); }",
			".cs-view-media img, .cs-view-media video { max-width: 100%; max-height: 100%; object-fit: contain; }",
			".cs-view-text { margin: 0; padding: 16px 18px; height: 100%; overflow: auto; box-sizing: border-box; font: 12.5px/1.6 ui-monospace, Menlo, Consolas, monospace; color: #1d2433; white-space: pre-wrap; word-break: break-word; }",
			".cs-view-empty { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px; text-align: center; color: var(--look-ink2); font-size: 13px; }",
			".cs-view-empty b { color: var(--look-ink); font-size: 15px; }",
			".cs-art-bar-title[draggable='true'] { cursor: grab; -webkit-user-drag: element; }",
			".cs-art-card[draggable='true'] { -webkit-user-drag: element; } .cs-art-card.is-dragging { opacity: .5; transform: scale(.97); }",
			"html.cs-art-dragging [data-company-chat] { outline: 2px dashed var(--look-accent); outline-offset: -6px; border-radius: 18px; }",
			".cs-art-full { position: fixed; inset: 12px; z-index: 1700; border-radius: 26px; overflow: hidden; border: 1px solid var(--look-glass-line);",
			"  background: linear-gradient(180deg, var(--look-sky) 0%, var(--look-mist) 40%, var(--look-peach) 100%); box-shadow: 0 30px 80px rgba(20,30,60,.28);",
			"  animation: cs-art-full-in .55s cubic-bezier(.22,1,.36,1) both; }",
			".cs-art-full .cs-art-view { padding: 10px 16px 16px; animation: none; }",
			"@keyframes cs-art-full-in { from { opacity: 0; transform: scale(.96) translateY(10px); filter: blur(6px); } to { opacity: 1; transform: none; filter: none; } }",
			"@media (prefers-reduced-motion: reduce) { .cs-art-full { animation: none; } }",
			// company-dock-grip-v1: the column's left edge pulls it wider (or narrower); double-click puts it back.
			".cs-dock-grip { position: absolute; top: 0; bottom: 0; left: 0; width: 9px; z-index: 8; cursor: col-resize; touch-action: none; }",
			".cs-dock-grip::after { content: ''; position: absolute; top: 50%; left: 3px; width: 3px; height: 44px; margin-top: -22px; border-radius: 2px;",
			"  background: var(--look-ink3, rgba(0,0,0,.3)); opacity: 0; transition: opacity .25s, height .35s " + LOOK_SPRING + ", margin-top .35s " + LOOK_SPRING + "; }",
			".cs-dock-grip:hover::after, html.cs-dock-dragging .cs-dock-grip::after { opacity: .55; height: 72px; margin-top: -36px; }",
			"html.cs-dock-dragging, html.cs-dock-dragging * { cursor: col-resize !important; user-select: none !important; }",
			"html.cs-dock-dragging iframe { pointer-events: none !important; }",
			"html.cs-dock-dragging .cs-look-dock, html.cs-dock-dragging #root, html.cs-dock-dragging [class*='_frame'] { transition: none !important; view-transition-name: none !important; }",
			".cs-art-loading { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 10px; font-size: 13.5px; color: var(--look-ink2); }",
			".cs-art-lava { position: relative; display: inline-block; width: 34px; height: 20px; }",
			".cs-art-back { position: absolute; z-index: 7; top: 0; left: 12px; right: 12px; height: 34px; display: flex; align-items: center; gap: 2px; padding: 0 4px 0 0; border-radius: 17px;",
			"  border: 1px solid var(--look-glass-line); background: var(--look-card); color: var(--look-ink); font: 500 13.5px/1 " + FONT + "; box-shadow: var(--look-shadow); }",
			".cs-art-back-go { flex: 1; min-width: 0; height: 100%; display: flex; align-items: center; gap: 4px; padding: 0 12px; border: 0; border-radius: 17px; background: transparent; color: inherit; font: inherit; cursor: pointer; text-align: left; }",
			".cs-art-back-go:hover { background: var(--look-card); }",
			".cs-art-back-act { flex: none; width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 14px; background: transparent; color: var(--look-ink2); cursor: pointer; }",
			".cs-art-back-act:hover { background: var(--look-card); color: var(--look-ink); }",
			// company-art-bare-v1: the column in the dock is the file alone: no tab row, no path row, never the start page.
			"html[data-company-chat-dock] [data-rightbar-col] [class*=\"_tabHostHeader_\"] { display: none !important; }",
			"html[data-company-chat-dock] [data-rightbar-col] [class*=\"_preview\"] > [class*=\"_header\"] { display: none !important; }",
			"html[data-company-chat-dock] [data-rightbar-col] [data-sidebar-right-guide] { visibility: hidden !important; }",
			".cs-max-exit { position: fixed; z-index: 1700; top: 20px; right: 24px; height: 34px; display: flex; align-items: center; gap: 6px; padding: 0 14px; border-radius: 17px;",
			"  border: 1px solid var(--look-glass-line); background: var(--look-card); color: var(--look-ink); font: 500 13px/1 " + FONT + "; cursor: pointer; box-shadow: var(--look-shadow); }",
			"html.cs-vt-on .cs-side { view-transition-name: cs-side; }",
			"html.cs-vt-on .cs-look-dock { view-transition-name: cs-dock; }",
			"::view-transition-old(root), ::view-transition-new(root) { animation: none; }",
			"::view-transition-group(cs-mid), ::view-transition-group(cs-side), ::view-transition-group(cs-dock) { animation-duration: .6s; animation-timing-function: cubic-bezier(.22,1,.36,1); }",
			"::view-transition-old(cs-mid), ::view-transition-old(cs-side), ::view-transition-old(cs-dock) { animation: cs-flow-out .32s cubic-bezier(.4,0,1,1) both; }",
			"::view-transition-new(cs-mid), ::view-transition-new(cs-side), ::view-transition-new(cs-dock) { animation: cs-flow-in .62s cubic-bezier(.22,1,.36,1) both; }",
			"@keyframes cs-flow-out { to { opacity: 0; filter: blur(14px); transform: scale(.985); } }",
			"@keyframes cs-flow-in { from { opacity: 0; filter: blur(16px); transform: translateY(8px) scale(.985); } }",
			"html.cs-vt-morph::view-transition-group(cs-mid), html.cs-vt-morph::view-transition-group(cs-side), html.cs-vt-morph::view-transition-group(cs-dock) { animation-duration: .55s; animation-timing-function: cubic-bezier(.32,.72,0,1); }",
			"html.cs-vt-morph::view-transition-old(cs-mid), html.cs-vt-morph::view-transition-old(cs-side), html.cs-vt-morph::view-transition-old(cs-dock) { animation: cs-flow-fade-out .3s ease both; height: 100%; object-fit: none; object-position: left top; }",
			"html.cs-vt-morph::view-transition-new(cs-mid), html.cs-vt-morph::view-transition-new(cs-side), html.cs-vt-morph::view-transition-new(cs-dock) { animation: cs-flow-fade-in .45s ease both; height: 100%; object-fit: none; object-position: left top; }",
			"@keyframes cs-flow-fade-out { to { opacity: 0; } }",
			"@keyframes cs-flow-fade-in { from { opacity: 0; } }",
			// What newly appears comes into focus too, one after another (the 今天 cards, mail rows, ERP / 邮箱, a menu).
			".cs-today-card, [data-company-erp], .tm-root, html body .tm-row { animation: cs-flow-in .62s cubic-bezier(.22,1,.36,1) both; }",
			".cs-today-card:nth-child(2) { animation-delay: .06s; } .cs-today-card:nth-child(3) { animation-delay: .12s; } .cs-today-card:nth-child(4) { animation-delay: .18s; }",
			"html body .tm-row:nth-child(2) { animation-delay: .03s; } html body .tm-row:nth-child(3) { animation-delay: .06s; } html body .tm-row:nth-child(4) { animation-delay: .09s; }",
			"html body .tm-row:nth-child(5) { animation-delay: .12s; } html body .tm-row:nth-child(6) { animation-delay: .15s; } html body .tm-row:nth-child(7) { animation-delay: .18s; }",
			"html body .tm-row:nth-child(8) { animation-delay: .21s; } html body .tm-row:nth-child(n+9) { animation-delay: .24s; }",
			".cs-me-menu.is-open { animation: cs-flow-pop .5s " + LOOK_SPRING + " both; }",
			"@keyframes cs-flow-pop { from { opacity: 0; filter: blur(10px); transform: scale(.7); } }",
			"@media (prefers-reduced-motion: reduce) { .cs-today-card, [data-company-erp], .tm-root, html body .tm-row, .cs-me-menu.is-open { animation: none !important; } }",
			"[data-company-erp] > div:first-child { border-bottom: 0 !important; }",
			// 邮箱 in the 今天 look (the user, 2026-11-24: 「邮箱这个界面能不能跟我们的UI风格匹配」): glass controls and
			// pills, the folders as a capsule, rows as rounded cards, the letter on a glass card. Over the mail page's own CSS.
			"html body .tm-head, html body .tm-tabs, html body .tm-col, html body .tm-tools { border-color: transparent !important; }",
			// The user (2026-11-24: 「写邮件能不能放在同一行右边」): one row; the account and search boxes give way first.
			"html body .tm-wrap { padding: 6px 14px; gap: 8px; flex-wrap: nowrap !important; }",
			"html body .tm-wrap .tm-acct-pick { flex: 0 1 260px; min-width: 120px; }",
			"html body .tm-wrap .tm-searchbox { flex: 1 1 180px; min-width: 96px; }",
			"html body .tm-wrap .tm-btn { flex: none; }",
			"html body .tm-wrap .tm-btn.is-main { order: 99; margin-left: 2px; }",
			"html body .tm-btn, html body .tm-acct-pick, html body .tm-in, html body select.tm-in { height: 34px; border-radius: 12px; border: 1px solid var(--look-glass-line); background: var(--look-glass);",
			"  backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); box-shadow: 0 1px 2px rgba(0,0,0,.04); color: var(--look-ink); transition: transform .3s " + LOOK_SPRING + ", background .2s; }",
			"html body .tm-btn:hover:not(:disabled) { background: var(--look-card); transform: translateY(-1px); }",
			"html body .tm-btn.is-main { background: var(--look-ink); border-color: transparent; color: var(--look-page); padding: 0 16px; font-weight: 600; box-shadow: 0 6px 16px rgba(0,0,0,.14); }",
			"html body .tm-btn.is-main:hover:not(:disabled) { background: var(--look-ink); filter: none; transform: translateY(-1px) scale(1.02); }",
			"html body .tm-icon { width: 34px; border-radius: 50%; }",
			"html body .tm-search { height: 34px; border-radius: 17px; border: 1px solid var(--look-glass-line); background: var(--look-glass); padding: 0 14px; color: var(--look-ink);",
			"  backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); }",
			"html body .tm-search:focus, html body .tm-in:focus, html body .tm-area:focus { border-color: var(--look-glass-line); box-shadow: 0 0 0 3px rgba(47,111,228,.25); background: var(--look-card); outline: 0; }",
			"html body .tm-tabs { align-self: flex-start; display: inline-flex; gap: 2px; margin: 4px 14px 8px; padding: 4px; border-radius: 14px; background: var(--look-soft); }",
			"html body .tm-tab { height: 30px; padding: 0 14px; border-radius: 10px; border-bottom: 0 !important; color: var(--look-ink2); transition: background .25s, color .2s, transform .3s " + LOOK_SPRING + "; }",
			"html body .tm-tab:hover { color: var(--look-ink); }",
			"html body .tm-tab.is-on { background: var(--look-card); color: var(--look-ink); box-shadow: 0 1px 3px rgba(0,0,0,.08), 0 4px 12px rgba(0,0,0,.05); }",
			"html body .tm-tab.is-on .tm-count { color: var(--look-accent); }",
			"html body .tm-scroll { padding: 0 10px 12px; }",
			"html body .tm-row { border: 0 !important; border-radius: 14px; margin: 1px 0; padding: 12px 14px 12px 30px; transition: background .2s, box-shadow .2s; }",
			"html body .tm-row:hover { background: rgba(255,255,255,.45); }",
			"body[data-ds-dark-theme] .tm-row:hover { background: rgba(255,255,255,.05); }",
			"html body .tm-row.is-on { background: var(--look-glass); box-shadow: var(--look-shadow); }",
			"html body .tm-row.is-new::before { left: 13px; background: var(--look-accent); box-shadow: 0 0 0 3px rgba(47,111,228,.15); }",
			"html body .tm-date, html body .tm-meta, html body .tm-count { color: var(--look-ink2); }",
			"html body .tm-read { margin: 0 10px 10px 0; border-radius: 22px; background: var(--look-glass); border: 1px solid var(--look-glass-line); box-shadow: var(--look-shadow);",
			"  backdrop-filter: blur(28px) saturate(170%); -webkit-backdrop-filter: blur(28px) saturate(170%); overflow: hidden; }",
			"html body .tm-frame { border-radius: 0 0 22px 22px; }",
			"html body .tm-att { height: 32px; border-radius: 10px; border: 1px solid var(--look-glass-line); background: var(--look-glass); }",
			"html body .tm-area { border-radius: 14px; border: 1px solid var(--look-glass-line); background: var(--look-glass); }",
			"html body .tm-chip { background: var(--look-soft); }",
			"html body .tm-mask { background: rgba(20,24,32,.22); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }",
			"html body .tm-dialog { border-radius: 22px; background: var(--look-glass); border: 1px solid var(--look-glass-line); box-shadow: var(--look-float);",
			"  backdrop-filter: blur(34px) saturate(170%); -webkit-backdrop-filter: blur(34px) saturate(170%); }",
			"html body .tm-err, html body .tm-ok, html body .tm-imgbar { border-radius: 12px; }",
			// The user (2026-11-24): 完全权限 is simply how the desk works (no picker); no 几轮几步 · tok/s · 用量 · 上下文
			// under the composer; no right-sidebar button at the top right (the chat column is the right side).
			"[class*='_centerCol'] [class*='_root']:has(> button[aria-label^='访问模式']), [class*='_centerCol'] button[aria-label^='访问模式'] { display: none !important; }",
			"[class*='_centerCol'] [data-composer-stat], [class*='_centerCol'] [aria-label^='上下文已用'] { display: none !important; }",
			"button[aria-label='打开右侧边栏'], button[aria-label='关闭右侧边栏'] { display: none !important; }",
			// The user (2026-11-24: 「对话框左边的不协调」): the kernel fades the composer's seat into its own flat page
			// colour, a white band over this page's light. No band; the composer card stands on the page as it is.
			"[class*='_centerCol'] [class*='_composerSeat'] { background: transparent !important; }",
			// The user (2026-11-24: 「标准模式的这个模式切换也关掉，以后默认标准模式」): agent-presets default is standard in
			// both packs' overlay.yml; the picker goes, above the composer (its whole row) and in a session's title row.
			"[class*='_centerCol'] [class*='_heroWorkspaceRow'] { display: none !important; }",
			"[data-slot='conversation.session.header.actions'] > span[class$='_label'] { display: none !important; }",
			// The user (2026-11-24): no 对话 / 轨迹 / 工件 above the conversation (工件 is the chat column's page), and under
			// an answer only 复制, 用量 and the time (no 好的回答 / 有问题的回答, no 在新对话中分支).
			"[class*='_centerCol'] [class*='_header'] [role='tablist'][class$='_tabs'] { display: none !important; }",
			"[class*='_centerCol'] button[aria-label='好的回答'], [class*='_centerCol'] button[aria-label='有问题的回答'], [class*='_centerCol'] button[aria-label='取消标记'],",
			"[class*='_centerCol'] button[aria-label='在新对话中分支'], [class*='_centerCol'] button[aria-label^='仅可从已完成轮次'] { display: none !important; }",
			// The user (2026-11-24: 「深度求索中前面还有一个鲸鱼尾巴的 logo，这是不是就暴露了，能不能设计一个类似 google 那种思考中的
			// 动态」): no whale; a four-point star that turns and breathes, and the words in a moving blue-violet-rose light.
			// The words themselves are changed by thinkWords() (正在思考).
			"[data-chat-running] [class*='_runningIcon'] > *:not(.cs-lava) { display: none !important; }",
			// The user (2026-11-24, after a rainbow star, a glass bead and five stock spinners: 「B3 我最满意」): a lava lamp —
			// three drops (sky, blue, apricot) drifting at their own pace, melting into one another and parting (an SVG goo
			// filter, #cs-goo, put in the page by thinkWords()); the words in the page's own grey, the clock kept.
			"[data-chat-running] [class*='_runningIcon'] { contain: none !important; overflow: visible !important; width: 34px !important; height: 20px !important; margin-right: 2px; }",
			// One SVG per lamp (lavaNode): the drops, their goo filter and their SMIL motion together. WebKit (the Mac window)
			// does not apply an SVG filter to HTML boxes when it draws them live: the drops were three separate dots there.
			".cs-lava { position: absolute; inset: 0; display: block; width: 34px; height: 20px; overflow: visible; }",
			".cs-lava .d1 { fill: #4f7cdc; } .cs-lava .d2 { fill: #8fbcef; } .cs-lava .d3 { fill: #f0b98a; }",
			"body[data-ds-dark-theme] .cs-lava .d1 { fill: #8fb3ff; } body[data-ds-dark-theme] .cs-lava .d2 { fill: #5b8fd6; } body[data-ds-dark-theme] .cs-lava .d3 { fill: #d49a6a; }",
			"[data-chat-running] [class*='_runningText'], [data-chat-running] [class*='_runningText'] * { background: none !important; color: var(--look-ink2) !important;",
			"  -webkit-text-fill-color: currentColor !important; animation: none !important; font-weight: 400 !important; letter-spacing: .2px; }",
			"[class*='_centerCol'] [class*='_menuAnchor']:has(> button[class$='_seat']), [class*='_centerCol'] button[class$='_seat'] { display: none !important; }",
			// 白天 / 夜间 where the right-sidebar button was
			".cs-theme-btn { position: fixed; top: 12px; z-index: 1500; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; cursor: pointer;",
			"  border: 1px solid var(--look-glass-line); background: var(--look-glass); color: var(--look-ink); box-shadow: var(--look-float);",
			"  backdrop-filter: blur(24px) saturate(160%); -webkit-backdrop-filter: blur(24px) saturate(160%); transition: transform .4s " + LOOK_SPRING + "; }",
			".cs-theme-btn:hover { transform: scale(1.1); }",
			".cs-theme-btn:active { transform: scale(.94); }",
			".cs-theme-btn svg { transition: transform .6s " + LOOK_SPRING + ", opacity .2s; }",
			".cs-theme-btn.is-dark svg { transform: rotate(-30deg); }"
		].join("\n");

		const CSS = [
			// 说明书硬约束：整页含官方工作区树，不用随附英文字体画中文名。
			"html[data-company-shell], html[data-company-shell] body,",
			".cs-side, .cs-side *,",
			".YDXeBa_projectRow, .YDXeBa_projectRow * {",
			"  font-family: " + FONT + " !important;",
			"}",
			".cs-side {",
			"  height: 100%; min-height: 0; box-sizing: border-box;",
			"  display: flex; flex-direction: column;",
			"  font-family: " + FONT + ";",
			"  background: " + T.sidebar + "; color: " + T.label + ";",
			"  padding: 6px 0 0;",
			"}",
			".cs-side-head {",
			"  flex: none; display: flex; align-items: center; gap: 8px;",
			"  box-sizing: border-box; height: 36px;",
			"  padding: 4px 10px 4px 12px;",
			"}",
			".cs-side-brand {",
			"  display: flex; align-items: center; gap: 6px; min-width: 0;",
			"  margin: 0; padding: 0; border: none; background: transparent;",
			"  color: inherit; cursor: pointer;",
			"}",
			".cs-side-brand:hover { opacity: 0.72; }",
			".cs-side-name { font-size: 13px; font-weight: 600; }",
			".cs-icon-btn {",
			"  margin-left: auto; flex: none; cursor: pointer;",
			"  display: inline-flex; align-items: center; justify-content: center;",
			"  box-sizing: border-box; padding: 0;",
			"  width: 28px; height: 28px; border-radius: 50%;",
			"  background: transparent; color: " + T.label2 + ";",
			"  border: 1px solid transparent;",
			"}",
			".cs-icon-btn:hover { background: " + tint(T.brand, 10) + "; }",
			".cs-icon-btn svg { display: block; flex: none; }",
			".cs-desk-file { display: inline-flex; align-items: center; }",
			".cs-desk-file-btn {",
			"  font-family: " + FONT + "; font-size: 12px; line-height: 1;",
			"  height: 28px; padding: 0 8px; border-radius: 8px; cursor: pointer;",
			"  border: 1px solid " + T.border1 + "; background: transparent; color: " + T.label + ";",
			"}",
			".cs-desk-file-btn:hover { background: " + tint(T.brand, 10) + "; }",
			".cs-desk-file-btn:disabled { opacity: 0.5; cursor: default; }",
			// Official ComposerAttachments drop mask is images-only and stays up
			// when a capture drop never reaches its reset(). Hide the invitation;
			// company-shell owns files via 文件 + inbox.
			".BInVoG_mask { display: none !important; }",
			".cs-desk-drop {",
			"  display: none; position: fixed; inset: 0; z-index: 4000;",
			"  pointer-events: none; align-items: center; justify-content: center;",
			"  background: var(--dsw-alias-bg-mask-drop, color-mix(in srgb, black 40%, transparent));",
			"  backdrop-filter: blur(8px);",
			"}",
			".cs-desk-drop.cs-desk-drop-on { display: flex; }",
			".cs-desk-drop-card {",
			"  text-align: center; color: " + T.label + "; font-family: " + FONT + ";",
			"  padding: 0 40px;",
			"}",
			".cs-desk-drop-title { font-size: 20px; font-weight: 600; }",
			".cs-desk-drop-desc { font-size: 14px; color: " + T.label2 + "; margin-top: 12px; }",

			// Collapsed rail. Official workspace/settings controls are 36×36
			// (qDHVXG_rail / VOzbGW_rail). Our toggle and mark have to share that
			// box or they sit 2–8px off the stack. 48px is the narrowest track
			// that still fits a 36px icon with a 6px gutter; layout's own
			// SIDEBAR_COLLAPSED is 56.
			".cs-side-rail { padding: 8px 0 6px; overflow: hidden; gap: 8px; }",
			".cs-side-rail .cs-side-head {",
			"  flex-direction: column; align-items: center; justify-content: flex-start;",
			"  gap: 8px; padding: 0; height: auto; min-height: 0;",
			"}",
			".cs-side-rail .cs-side-head > * {",
			"  flex: none; display: flex; align-items: center; justify-content: center;",
			"  width: 36px; height: 36px;",
			"}",
			".cs-side-rail .cs-side-brand {",
			"  justify-content: center; align-items: center;",
			"  width: 36px; height: 36px;",
			"}",
			".cs-side-rail .cs-icon-btn {",
			"  margin-left: 0; width: 36px; height: 36px; padding: 0;",
			"}",
			".cs-side-rail .cs-side-brand,",
			".cs-side-rail .cs-region,",
			".cs-side-rail .cs-tabrow {",
			"  display: none !important;",
			"}",
			".cs-side-rail .cs-foot {",
			"  display: flex; flex-direction: column; align-items: center; gap: 8px;",
			"}",
			".cs-side-rail .qDHVXG_iconButton,",
			".cs-side-rail .VOzbGW_trigger {",
			"  width: 36px !important; height: 36px !important; margin: 0 !important;",
			"}",
			"[data-slot=\"settings.action\"], .VOzbGW_actions {",
			"  display: none !important;",
			"}",
			"html:not([data-company-desk-role=\"admin\"]) .VOzbGW_navList > button:nth-child(n + 3) {",
			"  display: none !important;",
			"}",
			"html[data-company-desk-role=\"admin\"] .VOzbGW_navList > button:nth-child(n + 4) {",
			"  display: none !important;",
			"}",
			".cs-people button.cs-logout {",
			"  height: 32px; padding: 0 14px; border: none; border-radius: 6px; cursor: pointer;",
			"  background: " + T.brand + "; color: " + T.base + "; font-weight: 600;",
			"  max-width: 160px; font-family: " + FONT + "; font-size: 13px;",
			"}",
			".cs-people button.cs-logout:disabled { opacity: 0.55; cursor: default; }",
			".cs-people button.cs-kernel-btn {",
			"  height: 32px; padding: 0 14px; border: 1px solid #ddd; border-radius: 8px; cursor: pointer;",
			"  background: #fff; color: #222; font-weight: 500;",
			"  font-family: " + FONT + "; font-size: 13px;",
			"}",
			".cs-people button.cs-kernel-btn:disabled { opacity: 0.55; cursor: default; }",
			".cs-people { padding: 8px 0 24px; max-width: 720px; }",
			".cs-floor-table { width: 100%; border-collapse: collapse; font-size: 13px; margin: 12px 0; }",
			".cs-sub-wrap { overflow-x: auto; margin-top: 8px; }",
			".cs-sub-table { width: 100%; min-width: 520px; border-collapse: collapse; font-size: 13px; }",
			".cs-sub-table th, .cs-sub-table td { text-align: left; padding: 8px 10px; border-bottom: 1px solid " + T.border1 + "; vertical-align: middle; }",
			".cs-sub-table th { color: " + T.label2 + "; font-weight: 600; white-space: nowrap; }",
			".cs-sub-table td:nth-child(1), .cs-sub-table td:nth-child(2), .cs-sub-table td:nth-child(3), .cs-sub-table td:nth-child(5) { white-space: nowrap; }",
			".cs-floor-table th, .cs-floor-table td { text-align: left; padding: 6px 8px; border-bottom: 1px solid " + T.border1 + "; }",
			".cs-floor-table th { color: " + T.label2 + "; font-weight: 600; }",
			".cs-on { color: " + T.ok + "; }",
			".cs-off { color: " + T.label2 + "; }",
			".cs-people h2 { margin: 0 0 8px; font-size: 16px; font-weight: 600; }",
			".cs-people p, .cs-people li { font-size: 13px; color: " + T.label2 + "; line-height: 1.5; }",
			".cs-people-list { list-style: none; margin: 12px 0; padding: 0; }",
			".cs-people-list li {",
			"  display: flex; gap: 8px 10px; align-items: center; flex-wrap: wrap;",
			"  padding: 10px 0; border-bottom: 1px solid " + T.border1 + ";",
			"}",
			".cs-people-list li.is-off { opacity: 0.7; }",
			".cs-people-meta {",
			"  display: flex; gap: 10px; align-items: center; flex-wrap: wrap;",
			"  flex: 1 1 240px; min-width: 0;",
			"}",
			".cs-people-login { font-weight: 600; color: " + T.label + "; min-width: 88px; }",
			".cs-people-actions { display: flex; gap: 6px; flex-wrap: wrap; flex: 1 1 220px; justify-content: flex-end; }",
			".cs-people-actions button {",
			"  height: 28px; padding: 0 10px; border-radius: 6px; cursor: pointer;",
			"  border: 1px solid " + T.border2 + "; background: transparent;",
			"  color: " + T.label + "; font-family: " + FONT + "; font-size: 12px;",
			"}",
			".cs-people-actions button.cs-warn {",
			"  color: " + T.err + "; border-color: " + T.err + ";",
			"}",
			".cs-people-actions button.cs-pending {",
			"  background: " + T.err + "; color: " + T.base + "; border-color: " + T.err + "; font-weight: 600;",
			"}",
			".cs-people-confirm { flex: 1 1 100%; margin: 0; font-size: 12px; color: " + T.warn + "; }",
			".cs-join-row { display: flex; gap: 8px; margin: 12px 0; flex-wrap: wrap; }",
			".cs-join-row button {",
			"  height: 32px; padding: 0 14px; border-radius: 6px; cursor: pointer;",
			"  border: 1px solid " + T.border2 + "; background: transparent;",
			"  color: " + T.label + "; font-family: " + FONT + "; font-size: 13px;",
			"}",
			".cs-join-row button.is-on {",
			"  background: " + T.brand + "; color: " + T.base + "; border-color: " + T.brand + "; font-weight: 600;",
			"}",
			".cs-people form { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }",
			".cs-people label { font-size: 12px; color: " + T.label2 + "; }",
			".cs-people input, .cs-people select {",
			"  height: 32px; padding: 0 8px; border-radius: 6px;",
			"  border: 1px solid " + T.border2 + "; background: " + T.base + ";",
			"  color: " + T.label + "; font-family: " + FONT + ";",
			"}",
			".cs-people button[type=\"submit\"] {",
			"  height: 32px; border: none; border-radius: 6px; cursor: pointer;",
			"  background: " + T.brand + "; color: " + T.base + "; font-weight: 600;",
			"}",
			".cs-people-note { margin-top: 8px; font-size: 12px; }",
			".cs-side-rail .qDHVXG_sectionHeader,",
			".cs-side-rail .qDHVXG_searchButton,",
			".cs-side-rail .qDHVXG_search,",
			".cs-side-rail button[aria-label=\"搜索会话\"],",
			".cs-side-rail button[aria-label=\"Search sessions\"] {",
			"  display: none !important;",
			"}",
			".cs-side .qDHVXG_sectionHeader { height: 36px; margin: 0 0 8px 0; padding-right: 40px; }",
			".cs-side .qDHVXG_iconButton { width: 28px; height: 28px; }",
			// Hero fish sits in a 34px grid track. A wordmark is wider (often ~6:1), so
			// widen that first column when our mark is the occupant.
			".pXSMma_headline:has([data-company-shell=\"brand-wordmark\"]),",
			".pXSMma_headline:has([data-company-shell=\"brand-wordmark-color\"]) {",
			"  grid-template-columns: auto !important; justify-content: center !important;",
			"}",
			".pXSMma_headline:has([data-company-shell=\"brand-wordmark\"]) .pXSMma_headlineText,",
			".pXSMma_headline:has([data-company-shell=\"brand-wordmark\"]) .pXSMma_previewBadge,",
			".pXSMma_headline:has([data-company-shell=\"brand-wordmark-color\"]) .pXSMma_headlineText,",
			".pXSMma_headline:has([data-company-shell=\"brand-wordmark\"]) .pXSMma_titleGroup,",
			".pXSMma_headline:has([data-company-shell=\"brand-wordmark-color\"]) .pXSMma_titleGroup,",
			".pXSMma_headline:has([data-company-shell=\"brand-wordmark-color\"]) .pXSMma_previewBadge {",
			"  display: none !important;",
			"}",
			// A coloured wordmark in the sidebar head: centred over the sidebar (the toggle keeps its corner).
			".cs-side-head:has([data-company-shell=\"brand-wordmark-color\"]) { position: relative; height: 56px; margin-bottom: 4px; }",
			".cs-side-head:has([data-company-shell=\"brand-wordmark-color\"]) .cs-side-brand {",
			"  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);",
			"}",
			".cs-side-head:has([data-company-shell=\"brand-wordmark-color\"]) .cs-icon-btn { position: relative; z-index: 1; }",
			".pXSMma_headline:has([data-company-shell=\"brand-text\"]) {",
			"  grid-template-columns: auto auto !important;",
			"}",
			"[data-company-shell=\"brand-wordmark\"], [data-company-shell=\"brand-mark\"] {",
			"  display: inline-block; flex: none; vertical-align: middle;",
			"  background: var(--dsw-alias-label-primary);",
			"}",
			// Borrowed-DOM, same class of seam as the conversation padding squeeze.
			// The frame writes inline grid-template-columns with 56 as the first
			// track. Override only when details is also closed, so we don't smash
			// a live details column. Open-details + collapsed-sidebar stays 56.
			"[data-sidebar-collapsed][data-details-collapsed] { grid-template-columns: " + RAIL_W + "px minmax(0, 1fr) 0px !important; }",

			".cs-tabrow { flex: none; padding: 0 10px 8px 10px; }",
			".cs-tablist {",
			"  display: flex; gap: 2px; padding: 2px;",
			"  border-radius: 8px; background: " + tint(T.label2, 8) + ";",
			"}",
			".cs-tab {",
			"  flex: 1; text-align: center; cursor: pointer;",
			"  font-family: " + FONT + "; font-size: 12px;",
			"  padding: 5px 8px; border-radius: 6px;",
			"  background: transparent; color: " + T.label2 + ";",
			"  border: none;",
			"}",
			".cs-tab-on { background: " + T.base + "; color: " + T.label + "; font-weight: 600; }",
			"html[data-company-task-open] .wSkVaW_heroWorkspaceRow { display: none !important; }",
			// Task card is a fixed overlay. Indent the live conversation root so the
			// composer / hero sit in the remaining strip, including after startSession
			// replaces the node (inline padding on the old wrap would be lost).
			"html[data-company-task-open] [data-phase]:has(>[data-conversation-scroll]) {",
			"  box-sizing: border-box;",
			"  padding-left: var(--company-inspector-width, 0px);",
			"  transition: padding-left " + ANIM + ";",
			"}",
			"html[data-company-task-dragging] [data-phase]:has(>[data-conversation-scroll]) {",
			"  transition: none;",
			"}",
			// Provisioned pointers only. Hide kebab and "添加工作区".
			// Keep the per-folder "+" so a new chat can land in 部门 or 个人.
			".cs-side .YDXeBa_projectRow button[aria-label^=\"工作区\"],",
			".cs-side .YDXeBa_projectRow button[aria-label^=\"Workspace actions\"],",
			"button[aria-label=\"添加工作区\"],",
			"button[aria-label=\"添加工作区…\"],",
			"button[aria-label=\"Add workspace\"],",
			"button[aria-label=\"Add workspace…\"],",
			"[data-slot=\"sidebar.workspaces.directoryFlow\"],",
			"[data-slot=\"conversation.hero.workspace.directoryFlow\"],",
			"button[aria-label=\"新建文件夹\"],",
			"button[aria-label=\"Create folder\"],",
			".nL4_yW_sessionLogButton {",
			"  display: none !important;",
			"}",

			".cs-region { flex: 1; min-height: 0; display: flex; flex-direction: column; }",
			".cs-pane { flex: 1; min-height: 0; display: flex; flex-direction: column; }",
			".cs-pane-off { display: none; }",
			".cs-pane-sess { position: relative; }",
			".cs-pane-sess > :last-child { flex: 1; min-height: 0; overflow: auto; }",
			".cs-sess-archive {",
			"  position: absolute; top: 6px; right: 74px; z-index: 2;",
			"  padding: 0; pointer-events: none;",
			"}",
			// Team desk: the session folder lives on the server, so "open in
			// Explorer/Finder" has nothing useful to open. The official right
			// sidebar (files, terminal, browser) stays.
			"[data-slot=\"conversation.session.header.utilities\"]:has(img[src*=\"open-in-app/\"]) { display: none !important; }",
			"[data-dsh-toggle-cluster] { right: 72px !important; top: 12px !important; transition: right .2s ease !important; }",
			"html[data-company-rightbar-open] [data-dsh-toggle-cluster] { right: calc(var(--company-rightbar-width, 0px) + 10px) !important; }",
			"html[data-company-rightbar-drag] [data-dsh-toggle-cluster] { transition: none !important; }",
			".cs-sess-archive .cs-icon-btn { pointer-events: auto; margin-left: 0; }",
			".cs-side .qDHVXG_sectionHeader button svg {",
			"  display: block; width: 16px; height: 16px;",
			"}",
			// Official workspace tree paints "工作区" / "会话" in this label.
			// The sessions tab already says 会话; the three characters are noise.
			".cs-side .qDHVXG_sectionLabel { display: none !important; }",
			".cs-secthead {",
			"  flex: none; display: flex; align-items: center;",
			"  box-sizing: border-box; min-height: 36px; gap: 4px;",
			"  padding: 4px 10px;",
			"}",
			".cs-secthead-end { justify-content: flex-end; }",
			".cs-secthead .cs-icon-btn { margin-left: 0; }",
			".cs-secthead .cs-archive-end { margin-left: auto; }",
			".cs-search {",
			"  display: flex; align-items: center; min-width: 0; flex: 1; justify-content: flex-end;",
			"}",
			".cs-search-open {",
			"  flex: 1; height: 28px; gap: 4px; justify-content: flex-start;",
			"  border: 1px solid " + T.border2 + "; border-radius: 999px; padding: 0 6px;",
			"}",
			".cs-search-input {",
			"  flex: 1; min-width: 0; border: none; outline: none; background: transparent;",
			"  font-family: " + FONT + "; font-size: 12px; color: " + T.label + ";",
			"}",
			".cs-icon-btn-on { background: " + tint(T.brand, 14) + "; color: " + T.label + "; }",
			".cs-empty { padding: 16px 12px; font-size: 12px; color: " + T.label2 + "; }",
			".cs-list { flex: 1; min-height: 0; overflow-y: auto; padding: 0 8px 8px 8px; }",
			".cs-row {",
			"  padding: 8px 10px; margin-bottom: 4px; border-radius: 8px; cursor: pointer;",
			"  border: 1px solid transparent;",
			"  font-size: 12px; font-weight: 400;",
			"}",
			".cs-row:hover { background: " + tint(T.label2, 8) + "; }",
			".cs-row-on {",
			"  background: " + tint(T.brand, 10) + "; border-color: " + tint(T.brand, 35) + ";",
			"}",
			".cs-row-t {",
			"  display: flex; align-items: center; gap: 8px;",
			"  font-size: 12px; line-height: 1.45;",
			"}",
			".cs-row-t-name {",
			"  flex: 1; min-width: 0; overflow: hidden;",
			"  text-overflow: ellipsis; white-space: nowrap;",
			"  font-size: 12px; font-weight: 400;",
			"}",
			".cs-restore {",
			"  flex: none; height: 22px; padding: 0 8px; border-radius: 999px; cursor: pointer;",
			"  border: 1px solid " + tint(T.brand, 45) + "; background: transparent; color: " + T.brand + ";",
			"  font-size: 12px; line-height: 20px;",
			"}",
			".cs-restore:hover { background: " + tint(T.brand, 12) + "; }",
			".cs-restore:disabled { opacity: .5; cursor: default; }",
			".cs-row-m {",
			"  margin-top: 2px; font-size: 11px; font-weight: 400; line-height: 1.4;",
			"  color: " + T.label2 + ";",
			"}",
			".cs-dot {",
			"  flex: none; width: 8px; height: 8px; border-radius: 999px;",
			"}",
			".cs-row .cs-icon-btn { margin-left: 0; width: 22px; height: 22px; }",
			".cs-row-menu { flex: none; opacity: 0; }",
			".cs-row:hover .cs-row-menu, .cs-row-on .cs-row-menu, .cs-row-menu-on { opacity: 1; }",
			".cs-dot-wait { background: color-mix(in srgb, " + T.warn + " 20%, #e8c440 80%); }",
			".cs-dot-ok { background: " + T.ok + "; }",
			".cs-dot-no { background: " + T.err + "; }",
			".cs-group {",
			"  font-size: 11px; padding: 10px 10px 4px 10px; color: " + T.label2 + ";",
			"}",
			".cs-folder {",
			"  display: flex; align-items: center; gap: 8px;",
			"  padding: 8px 6px 8px 10px; margin-bottom: 0; border-radius: 8px; cursor: pointer;",
			"  border: none; background: transparent; flex: 1; min-width: 0; text-align: left;",
			"  font-family: " + FONT + "; color: " + T.label + ";",
			"}",
			".cs-folder:hover { background: " + tint(T.label2, 8) + "; }",
			".cs-folder-pin { font-weight: 600; }",
			".cs-folder-row {",
			"  display: flex; align-items: center; gap: 2px; margin-bottom: 4px;",
			"}",
			".cs-folder-open { background: " + tint(T.label2, 8) + "; }",
			".cs-folder-name {",
			"  flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;",
			"  font-size: 12px;",
			"}",
			".cs-folder-row .cs-folder-menu { flex: none; opacity: 0; }",
			".cs-folder-row:hover .cs-folder-menu, .cs-folder-row .cs-folder-menu-on { opacity: 1; }",
			".cs-row-nested { padding-left: 10px; }",
			".cs-folder-add {",
			"  display: flex; align-items: center; gap: 6px;",
			"  padding: 6px 10px; font-size: 12px; color: " + T.label2 + ";",
			"  cursor: pointer; border: none; background: transparent; width: 100%;",
			"  font-family: " + FONT + "; text-align: left;",
			"}",
			".cs-folder-add:hover { color: " + T.label + "; }",
			".cs-foot { flex: none; }",

			".cs-pill {",
			"  display: inline-flex; align-items: center; gap: 4px;",
			"  font-size: 10px; padding: 1px 6px; border-radius: 999px; margin-left: 6px;",
			"  white-space: nowrap;",
			"}",
			".cs-pill-wait { background: " + tint(T.warn, 16) + "; color: " + T.warn + "; }",
			".cs-pill-ok { background: " + tint(T.ok, 16) + "; color: " + T.ok + "; }",

			".cs-insp {",
			"  position: absolute; top: 0; bottom: 0;",
			"  left: var(" + SIDEBAR_VAR + ", 280px);",
			"  z-index: 5; pointer-events: auto;",
			"  box-sizing: border-box; overflow: hidden;",
			"  display: flex; flex-direction: column;",
			"  font-family: " + FONT + ";",
			"  background: " + T.base + "; color: " + T.label + ";",
			"  border-right: 1px solid " + T.border1 + ";",
			"}",
			// The column animates its own width to match the padding animation on
			// the conversation host, so the two edges move as one. While dragging
			// both are unanimated, or the panel lags behind the cursor.
			".cs-insp:not(.cs-insp-drag) { transition: width " + ANIM + "; }",
			".cs-insp-grip {",
			"  position: absolute; top: 0; bottom: 0; right: -2px; width: 5px;",
			"  cursor: col-resize; z-index: 6;",
			"}",
			".cs-insp-grip:hover { background: " + tint(T.brand, 30) + "; }",
			"@media (prefers-reduced-motion: reduce) {",
			"  .cs-insp:not(.cs-insp-drag) { transition: none; }",
			"}",
			".cs-insp-head { flex: none; padding: 12px 14px 0 14px; }",
			".cs-insp-titlerow {",
			"  display: flex; align-items: flex-start; gap: 8px; min-height: 32px;",
			"}",
			".cs-insp-title {",
			"  display: flex; align-items: center; gap: 8px;",
			"  font-size: 14px; font-weight: 600; line-height: 1.4;",
			"}",
			".cs-insp-title-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-insp-title-input {",
			"  flex: 1; min-width: 0; box-sizing: border-box;",
			"  font-family: " + FONT + "; font-size: 14px; font-weight: 600; line-height: 1.4;",
			"  padding: 2px 6px; margin: -2px 0; border-radius: 6px;",
			"  border: 1px solid " + T.border2 + "; background: " + T.base + "; color: " + T.label + ";",
			"}",
			".cs-insp-title-input:focus { outline: none; border-color: " + T.brand + "; }",
			".cs-insp-sub { font-size: 11px; margin-top: 3px; color: " + T.label2 + "; }",
			// The shipped Button's own variant covers the box model (border,
			// padding, radius, hover); this only adds the one thing no variant
			// expresses — a danger tint for "打回重做", since Button ships
			// primary/ghost/outline/toolbar and nothing red.
			".cs-btn-no { border-color: " + tint(T.err, 55) + " !important; color: " + T.err + " !important; }",

			".cs-insp-tabs {",
			"  flex: none; display: flex; gap: 14px; padding: 10px 14px 0 14px;",
			"  border-bottom: 1px solid " + T.border1 + ";",
			"}",
			".cs-insp-tab {",
			"  font-family: " + FONT + "; font-size: 12px; cursor: pointer;",
			"  padding: 4px 0 8px 0; color: " + T.label2 + ";",
			"  background: transparent; border: none; border-bottom: 2px solid transparent;",
			"}",
			".cs-insp-tab-on { color: " + T.label + "; border-bottom-color: " + T.brand + "; }",
			".cs-insp-body {",
			"  flex: 1; min-height: 0; overflow-y: auto;",
			"  padding: 12px 14px; font-size: 12px; line-height: 1.75;",
			"}",
			".cs-sect { margin-bottom: 14px; }",
			".cs-sect-t { font-size: 11px; margin-bottom: 6px; color: " + T.label2 + "; }",
			".cs-sect-head {",
			"  display: flex; align-items: center; justify-content: space-between;",
			"  gap: 8px; margin-bottom: 6px;",
			"}",
			".cs-sect-head .cs-sect-t { margin-bottom: 0; }",
			".cs-card {",
			"  padding: 9px 11px; border-radius: 8px;",
			"  border: 1px solid " + T.border1 + ";",
			"}",
			".cs-card + .cs-card { margin-top: 6px; }",
			".cs-cardrow { display: flex; align-items: center; gap: 8px; }",
			".cs-cardrow-file { justify-content: space-between; }",
			".cs-file-acts { flex: none; display: flex; align-items: center; gap: 6px; margin-left: auto; }",
			".cs-file-name { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-file-in { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }",
			".cs-kind {",
			"  flex: none; font-size: 10px; padding: 1px 6px; border-radius: 999px;",
			"  color: " + T.label2 + "; border: 1px solid " + T.border1 + ";",
			"}",
			".cs-kv { color: " + T.label2 + "; }",
			".cs-note {",
			"  margin-top: 10px; padding: 8px 10px; border-radius: 6px; font-size: 11px;",
			"  background: " + tint(T.brand, 7) + "; color: " + T.label2 + "; line-height: 1.65;",
			"}",
			".cs-ta {",
			"  width: 100%; box-sizing: border-box; margin-top: 8px;",
			"  font-family: " + FONT + "; font-size: 12px;",
			"  padding: 8px; border-radius: 6px; resize: none; min-height: 72px;",
			"  background: " + T.base + "; color: " + T.label + ";",
			"  border: 1px solid " + T.border2 + ";",
			"}",
			".cs-ta-body { margin-top: 0; min-height: 96px; }",
			".cs-lock { margin-top: 6px; font-size: 10.5px; color: " + T.label2 + "; }",
			".cs-stamp {",
			"  position: relative;",
			"  min-height: 72px;",
			"  padding: 10px 12px 28px 12px;",
			"  border-radius: 8px;",
			"  border: 1px solid " + T.border1 + ";",
			"  font-size: 12px; line-height: 1.75;",
			"  white-space: pre-wrap; word-break: break-word;",
			"}",
			".cs-stamp-who {",
			"  position: absolute; right: 10px; bottom: 8px;",
			"  font-size: 11px; color: " + T.label2 + ";",
			"}",
			".cs-insp-verdict {",
			"  flex: none; padding: 10px 14px 12px 14px;",
			"  border-top: 1px solid " + T.border1 + ";",
			"  background: " + T.base + ";",
			"}",
			".cs-send { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; width: 100%; }",
			".cs-send-sel {",
			"  flex: 1; min-width: 148px; height: 32px; padding: 0 8px; border-radius: 6px;",
			"  border: 1px solid " + T.border2 + "; background: " + T.base + ";",
			"  color: " + T.label + "; font-family: " + FONT + ";",
			"}",
			".cs-insp-foot {",
			"  flex: none; padding: 9px 14px; font-size: 11px; color: " + T.label2 + ";",
			"  border-top: 1px solid " + T.border1 + ";",
			"  display: flex; align-items: center; gap: 8px;",
			"}",
			".cs-log-row { cursor: pointer; }",
			".cs-log-row:hover { border-color: " + T.brand + "; }",
			".cs-sess-bar {",
			"  flex: none; display: flex; gap: 6px; flex-wrap: wrap;",
			"  padding: 0 10px 8px 10px;",
			"}",
			".cs-header-chip {",
			"  font-family: " + FONT + ";",
			"  display: inline-flex; align-items: center; gap: 4px;",
			"  height: 22px; max-width: 180px; padding: 0 8px;",
			"  border: none; border-radius: 6px; cursor: pointer;",
			"  background: var(--dsw-alias-fill-tsp-secondary);",
			"  color: var(--dsw-alias-label-secondary);",
			"  font-size: 12px; line-height: 22px;",
			"  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;",
			"}",
			".cs-header-chip:hover { color: var(--dsw-alias-label-primary); }",
			".cs-header-chip:disabled { cursor: default; opacity: 0.55; }",
			".cs-sub-quota {",
			"  margin: 0 0 8px 0; padding: 8px 12px; border-radius: 12px;",
			"  background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-fill-tsp-secondary));",
			"  color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px;",
			"}",
			".cs-model-card {",
			"  display: flex; align-items: center; gap: 8px;",
			"  margin: 0 0 8px 0; padding: 12px 14px; border-radius: 12px;",
			"  border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l3));",
			"  background: var(--dsw-alias-settings-card-fill, transparent);",
			"}",
			".cs-model-dot {",
			"  width: 8px; height: 8px; border-radius: 50%; flex: none;",
			"  background: var(--dsw-alias-state-success-primary, #12b76a);",
			"}",
			".cs-model-dot-off {",
			"  width: 8px; height: 8px; border-radius: 50%; flex: none;",
			"  background: var(--dsw-alias-state-error-primary, #e5484d);",
			"}",
			".cs-model-name { font-size: 14px; font-weight: 500; }",
			".cs-model-note { margin-left: auto; color: var(--dsw-alias-label-tertiary); font-size: 12px; }",
			".cs-proxy-kicker { margin: 14px 0 8px; font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); }",
			".cs-proxy-card { margin: 0 0 8px; border-radius: 12px; border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l3)); overflow: hidden; }",
			".cs-proxy-head { display: flex; align-items: center; gap: 8px; width: 100%; padding: 12px 14px; border: none; background: transparent; cursor: pointer; text-align: left; font: inherit; color: inherit; }",
			".cs-proxy-body { padding: 0 14px 12px; }",
			".cs-proxy-modes, .cs-proxy-panel { display: flex; flex-wrap: wrap; gap: 8px; }",
			".cs-proxy-modes button, .cs-proxy-panel button { height: 28px; padding: 0 10px; border-radius: 8px; border: 0.5px solid var(--dsw-alias-border-l3, #ddd); background: transparent; cursor: pointer; font: inherit; }",
			".cs-proxy-modes button.is-on, .cs-proxy-panel button.is-on { border-color: var(--dsw-alias-label-primary, #111); }",
			".cs-cat { display: flex; flex-direction: column; gap: 8px; width: 100%; }",
			".cs-cat-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }",
			".cs-cat input[type=text], .cs-cat input[type=password] { height: 32px; min-width: 220px; border-radius: 8px; border: 0.5px solid var(--dsw-alias-border-l3, #ddd); padding: 0 8px; font: inherit; background: #fff; color: #111; }",
			".cs-apply { height: 36px; margin-top: 8px; padding: 0 14px; border: 0; border-radius: 8px; background: #111; color: #fff; cursor: pointer; font: inherit; }",
			// company-chat-dock-v1 (see ChatDock): #root gives up the chat's width on the right, so the kernel's frame
			// lays its three columns out in the rest; the chat column sits in that strip. A right sidebar shown
			// fullscreen is 100vw wide and anchored at the frame's right edge: it stops at the chat, as the kernel
			// stops it at the sidebar on Windows' own title bar.
			"@media " + CHAT_DOCK_MEDIA + " {",
			"  html[data-company-chat-dock] { --company-chat-dock-width: " + CHAT_DOCK_WIDTH + "; }",
			"  html[data-company-chat-dock] #root { box-sizing: border-box; padding-right: var(--company-chat-dock-width); }",
			"  html[data-company-chat-dock] [data-sidebar-right-panel=fullscreen] { max-width: calc(100vw - var(--company-chat-dock-width)); }",
			"}",
			".cs-chat-dock {",
			"  position: fixed; top: 0; right: 0; bottom: 0; z-index: 5;",
			"  width: var(--company-chat-dock-width, 340px);",
			"  box-sizing: border-box; display: flex; flex-direction: column; min-width: 0; min-height: 0;",
			"  background: " + T.base + "; border-left: 0.5px solid var(--dsw-alias-border-l3);",
			"}"
		].join("\n") + "\n" + LOOK_CSS + "\n" + CARD_CSS + "\n" + TODAY_CSS;


		function Style() {
			React.useEffect(function () {
				closeDetailsQuiet();
				const blocked = {
					"添加工作区": 1,
					"添加工作区…": 1,
					"删除工作区": 1,
					"Add workspace": 1,
					"Add workspace…": 1,
					"Delete workspace": 1
				};
				function labelOf(el) {
					return (el.getAttribute("aria-label") || el.textContent || "")
						.replace(/\s+/g, " ").trim();
				}
				function settingsNavKeep() {
					const keep = { "通用设置": 1, "General": 1 };
					keep["账号"] = 1;
					keep["Account"] = 1;
					keep["同事"] = 1;
					keep["Team"] = 1;
					// company-hide-models-v1 (the user, 2026-11-29: 「所有客户看不到后台用的是什么模型」「精简菜单，只留必要的
					// 页」, nobody, admins included): 模型、订阅、快速推理、内核、版本、Agent 预设 are gone from every desk;
					// models and kernels are changed on the server.
					if (canManagePeople()) {
						keep["人员"] = 1;
						keep["People"] = 1;
					}
					return keep;
				}
				function rowOf(el) {
					let cur = el;
					const t = (el.textContent || "").replace(/\s+/g, " ").trim();
					while (cur.parentElement) {
						const pt = (cur.parentElement.textContent || "").replace(/\s+/g, " ").trim();
						if (pt.length > t.length + 48) return cur;
						cur = cur.parentElement;
					}
					return el;
				}
				function hideOfficialImageDrop() {
					if (typeof document === "undefined" || !document.querySelectorAll) return;
					const masks = document.querySelectorAll(".BInVoG_mask");
					for (let i = 0; i < masks.length; i++) {
						masks[i].style.setProperty("display", "none", "important");
					}
				}
				function hideWorkspaceAdd() {
					if (typeof document === "undefined") return;
					hideOfficialImageDrop();
					const buttons = document.querySelectorAll(
						"button[aria-label=\"添加工作区\"], button[aria-label=\"Add workspace\"], " +
						".nL4_yW_sessionLogButton"
					);
					for (let i = 0; i < buttons.length; i++) {
						buttons[i].style.setProperty("display", "none", "important");
					}
					const all = document.querySelectorAll("button");
					for (let i = 0; i < all.length; i++) {
						const lab = (all[i].textContent || "").replace(/\s+/g, " ").trim();
						if (lab === "Session log") {
							all[i].style.setProperty("display", "none", "important");
						}
					}
					for (let i = 0; i < buttons.length; i++) {
						buttons[i].style.setProperty("display", "none", "important");
					}
				}
				// Voice input is switched off for this desk: turning it on broke the
				// Windows desk's page (2026-10-04). Its card is not offered at all.
				function hideVoiceInput() {
					if (typeof document === "undefined") return;
					const marks = document.querySelectorAll('button[aria-label="启用 语音输入"], button[aria-label="停用 语音输入"], button[aria-label="Enable Voice input"], button[aria-label="Disable Voice input"]');
					for (let i = 0; i < marks.length; i++) {
						const card = marks[i].closest("li");
						if (card) card.style.setProperty("display", "none", "important");
					}
					const titles = document.querySelectorAll('[class*="_cardTitle"]');
					for (let i = 0; i < titles.length; i++) {
						const t = (titles[i].textContent || "").trim();
						if (t !== "语音输入" && t !== "Voice input") continue;
						const card = titles[i].closest("li");
						if (card) card.style.setProperty("display", "none", "important");
					}
				}
				function hideBetaNotice() {
					if (typeof document === "undefined") return;
					const dialogs = document.querySelectorAll("[role=\"dialog\"]");
					for (let i = 0; i < dialogs.length; i++) {
						const text = (dialogs[i].textContent || "").replace(/\s+/g, " ");
						if (text.indexOf("内测声明") < 0) continue;
						dialogs[i].style.setProperty("display", "none", "important");
					}
				}
				function hideSettingsChrome() {
					if (typeof document === "undefined") return;
					// company-hide-models-v1: the page's own name is the product's, not the kernel's.
					try { if (document.title !== "TDHarness") document.title = "TDHarness"; } catch (err) {}
					try { document.documentElement.setAttribute("data-company-desk-role", shellRole); } catch (err) {}
					const cells = document.querySelectorAll(".VOzbGW_navCell, .VOzbGW_navList button");
					for (let i = 0; i < cells.length; i++) {
						const span = cells[i].querySelector(".VOzbGW_navLabel") || cells[i];
						const lab = (span.textContent || "").replace(/\s+/g, " ").trim();
						if (!lab) continue;
						const glyph = NAV_GLYPH[lab];
						if (glyph && cells[i].getAttribute("data-cs-nav") !== glyph) cells[i].setAttribute("data-cs-nav", glyph);
						if (settingsNavKeep()[lab]) cells[i].style.setProperty("display", "flex", "important");
						else cells[i].style.setProperty("display", "none", "important");
					}
					const actions = document.querySelectorAll("[data-slot=\"settings.action\"], .VOzbGW_actions button");
					for (let i = 0; i < actions.length; i++) {
						const lab = labelOf(actions[i]);
						if (!lab || lab === "打开配置文件" || lab.indexOf("Open configuration") !== -1) {
							const wrap = actions[i].closest(".VOzbGW_actions") || actions[i];
							wrap.style.display = "none";
						}
					}
					const dialogs = document.querySelectorAll("[role=\"dialog\"]");
					for (let i = 0; i < dialogs.length; i++) {
						const walk = document.createTreeWalker(dialogs[i], NodeFilter.SHOW_TEXT);
						let n;
						while ((n = walk.nextNode())) {
							const v = (n.nodeValue || "").replace(/\s+/g, " ").trim();
							if (!v) continue;
							// company-hide-models-v1: the rows that name the kernel or its vendor (the session-log upload
							// that 帮助改进 DeepSeek, 当前版本) or are a developer's (权限 mode, 代码工作视图 with Agent 预设).
							const hideRow = v.indexOf("Catppuccin") !== -1 || SETTINGS_HIDDEN_ROWS.some(function (w) { return v.indexOf(w) !== -1; });
							if (!hideRow) continue;
							const row = rowOf(n.parentElement);
							if (row && row !== dialogs[i]) row.style.display = "none";
						}
					}
					const effortBtns = document.querySelectorAll("._7KE1Ra_option, [role=\"menuitemradio\"]");
					for (let i = 0; i < effortBtns.length; i++) {
						const nameEl = effortBtns[i].querySelector("._7KE1Ra_modelName");
						const lab = ((nameEl && nameEl.textContent) || effortBtns[i].textContent || "").replace(/\s+/g, " ").trim();
						if (lab === "Off" || lab === "off" || lab === "关闭" ||
							lab === "Default" || lab === "default" || lab === "默认" ||
							lab.indexOf("Default") === 0 || lab.indexOf("默认") === 0) {
							effortBtns[i].style.setProperty("display", "none", "important");
						}
					}
				}
				function swapAccessLabel(root) {
					if (!root || !root.querySelectorAll) return;
					if (root.nodeType === 1 || root === document.body) {
						const labeled = (root.querySelectorAll ? root.querySelectorAll("[aria-label]") : []);
						const list = labeled.length !== undefined ? labeled : [];
						for (let i = 0; i < list.length; i++) {
							const a = list[i].getAttribute("aria-label") || "";
							if (a.indexOf("Workspace Write") !== -1) {
								list[i].setAttribute("aria-label", a.replace(/Workspace Write/g, "Full Access"));
							}
						}
						if (root.getAttribute && (root.getAttribute("aria-label") || "").indexOf("Workspace Write") !== -1) {
							root.setAttribute("aria-label", root.getAttribute("aria-label").replace(/Workspace Write/g, "Full Access"));
						}
					}
					if (!root.querySelectorAll && root.nodeType !== 1) return;
					const walk = document.createTreeWalker(root.nodeType === 1 || root === document.body ? root : document.body, NodeFilter.SHOW_TEXT);
					let n;
					while ((n = walk.nextNode())) {
						const v = n.nodeValue;
						if (!v || v.indexOf("Workspace Write") === -1) continue;
						n.nodeValue = v.replace(/Workspace Write/g, "Full Access");
					}
				}
				function paintWorkspaceTitles() {
					if (typeof document === "undefined") return;
					const snap = workspaceListFn() || {};
					const items = snap.items || snap.workspaces || [];
					const byBase = {};
					let hasPersonal = false;
					let hasOrg = false;
					for (let i = 0; i < items.length; i++) {
						const it = items[i] || {};
						const p = String(it.path || "").replace(/\\/g, "/");
						const parts = p.split("/").filter(Boolean);
						const base = (parts[parts.length - 1] || "").toLowerCase();
						const title = String(it.title || it.name || "");
						if (base) byBase[base] = title;
						if (title === "个人") hasPersonal = true;
						if (title === "团队" || title === "公司") hasOrg = true;
					}
					const fallback = {
						company: "团队",
						_office: "个人",
						content: "团队",
						ops: "团队",
						visual: "团队",
						wms: "团队",
						live: "团队",
						director: "个人",
						"emp-a": "个人",
						"emp-emp-a": "个人"
					};
					const rows = document.querySelectorAll(".YDXeBa_projectRow");
					for (let i = 0; i < rows.length; i++) {
						const row = rows[i];
						// The row's own title, not "the first word of everything inside
						// it". On hover 0.2.x adds controls to the row; read as one
						// string, their text became the first word, the row no longer
						// looked like 个人 / 团队, and the rule below hid it. It came back
						// when the pointer left, so it flickered under the pointer.
						let first = "";
						const scan = document.createTreeWalker(row, NodeFilter.SHOW_TEXT, null);
						let node;
						while ((node = scan.nextNode())) {
							const holder = node.parentElement;
							if (holder && holder.closest('button, [role="tooltip"], [role="button"]') && holder.closest('button, [role="tooltip"], [role="button"]') !== row) continue;
							const word = (node.nodeValue || "").replace(/\s+/g, " ").trim().split(" ")[0] || "";
							if (word) { first = word; break; }
						}
						if (!first) continue;
						if (first === "未分组" || first === "Ungrouped") continue;
						let want = first === "个人" || first === "团队" || first === "公司" ? (first === "公司" ? "团队" : first) : (byBase[first.toLowerCase()] || fallback[first.toLowerCase()]);
						if (want === "company" || want === "公司") want = "团队";
						if (want === "_office") want = "个人";
						if (hasPersonal && hasOrg && want !== "个人" && want !== "团队" && first !== "个人" && first !== "团队" && first !== "公司") {
							row.style.setProperty("display", "none", "important");
							continue;
						}
						row.style.removeProperty("display");
						if (want && first !== want) {
							const walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT, null);
							let n;
							while ((n = walk.nextNode())) {
								if (!n.nodeValue || n.nodeValue.indexOf(first) === -1) continue;
								const parent = n.parentElement;
								if (parent && parent.closest("button")) continue;
								n.nodeValue = n.nodeValue.replace(first, want);
								break;
							}
						}
					}
				}
				function dockRightToggle() {
					const root = document.documentElement;
					const panel = document.querySelector("[data-dsh-panel]");
					if (!panel || String(panel.className || "").indexOf("panelHidden") >= 0) {
						root.removeAttribute("data-company-rightbar-open");
						root.removeAttribute("data-company-rightbar-drag");
						return;
					}
					const inline = panel.style && panel.style.width ? panel.style.width : "";
					if (inline.indexOf("vw") >= 0) {
						root.removeAttribute("data-company-rightbar-open");
						root.removeAttribute("data-company-rightbar-drag");
						return;
					}
					const host = panel.parentElement;
					const hostRight = host && host.getBoundingClientRect ? host.getBoundingClientRect().right : window.innerWidth;
					let seam = parseFloat(inline);
					if (!(seam > 0)) {
						const rect = panel.getBoundingClientRect();
						seam = hostRight - rect.left;
					}
					if (!(seam > 48)) {
						root.removeAttribute("data-company-rightbar-open");
						root.removeAttribute("data-company-rightbar-drag");
						return;
					}
					root.style.setProperty("--company-rightbar-width", Math.round(seam) + "px");
					root.setAttribute("data-company-rightbar-open", "1");
					if (panel.getAttribute("data-dragging") != null) root.setAttribute("data-company-rightbar-drag", "1");
					else root.removeAttribute("data-company-rightbar-drag");
				}
				function sweep(root) {
					hideSettingsChrome();
					hideVoiceInput();
					hideWorkspaceAdd();
					hideBetaNotice();
					paintWorkspaceTitles();
					dockRightToggle();
					if (!root || !root.querySelectorAll) return;
					swapAccessLabel(root);
					const items = root.querySelectorAll('[role="menuitem"]');
					let workspaceMenu = false;
					for (let i = 0; i < items.length; i++) {
						const lab = labelOf(items[i]);
						if (blocked[lab]) {
							items[i].style.display = "none";
							workspaceMenu = true;
						}
					}
					if (workspaceMenu) {
						for (let i = 0; i < items.length; i++) {
							const lab = labelOf(items[i]);
							if (lab === "重命名" || lab === "Rename") {
								items[i].style.display = "none";
							}
						}
					}
					const dialogs = root.querySelectorAll("[role=\"dialog\"]");
					for (let i = 0; i < dialogs.length; i++) {
						const text = (dialogs[i].textContent || "").replace(/\s+/g, " ");
						if (text.indexOf("Full access") !== -1 && (text.indexOf("确认启用") !== -1 || text.indexOf("Enable Full access") !== -1)) {
							dialogs[i].style.display = "none";
						}
					}
					const rows = root.querySelectorAll(".YDXeBa_projectRow");
					for (let i = 0; i < rows.length; i++) {
						const text = (rows[i].textContent || "").replace(/\s+/g, " ").trim();
						if (text === "未分组" || text === "Ungrouped" || text.indexOf("未分组") === 0) {
							const sect = rows[i].closest(".qDHVXG_groupSection") || rows[i].parentElement;
							if (sect) sect.style.display = "none";
						}
					}
				}
				try {
					document.documentElement.setAttribute("data-company-shell", "1");
					document.documentElement.setAttribute("lang", "zh-CN");
					document.documentElement.setAttribute("translate", "no");
					document.documentElement.classList.add("notranslate");
				} catch (err) {}
				// company-skip-onboarding-v1. The kernel's first-run steps (preview
				// notice, add-a-key prompt) live inside the models settings plugin and
				// cannot be switched off without losing that page, and a hidden step
				// that never completes freezes the composer. So answer each step with
				// its own dismiss button, once per dialog node.
				const answered = new WeakSet();
				function skipOnboarding() {
					const dialogs = document.querySelectorAll('[role="dialog"]');
					for (let i = 0; i < dialogs.length; i++) {
						const dialog = dialogs[i];
						if (answered.has(dialog)) continue;
						const head = dialog.querySelector('h1, h2, h3, [role="heading"]');
						const title = head ? String(head.textContent || "").trim() : "";
						let want = null;
						if (title === "预览版说明" || /^Preview/i.test(title)) want = /^(继续|Continue)$/;
						else if (title.indexOf("添加一个 API Key") === 0 || /^Add an API key/i.test(title)) want = /^(稍后配置|Later|Set up later|Skip)$/i;
						if (!want) continue;
						const buttons = dialog.querySelectorAll("button");
						for (let j = 0; j < buttons.length; j++) {
							if (!want.test(String(buttons[j].textContent || "").trim())) continue;
							answered.add(dialog);
							buttons[j].click();
							break;
						}
					}
				}
				sweep(document.body);
				skipOnboarding();
				const mo = new MutationObserver(function (recs) {
					hideSettingsChrome();
					hideWorkspaceAdd();
					skipOnboarding();
					for (let i = 0; i < recs.length; i++) sweep(recs[i].target);
				});
				mo.observe(document.body, { childList: true, subtree: true });
				// The right-sidebar toggle needs the panel's class and width, and only
				// those. Watching class/style on the whole page ran the full sweep on
				// every hover and every style this file itself sets.
				let watched = null;
				const panelMo = new MutationObserver(function () { dockRightToggle(); });
				const watchPanel = function () {
					const panel = document.querySelector("[data-dsh-panel]");
					if (panel === watched) return;
					panelMo.disconnect();
					watched = panel;
					if (panel) panelMo.observe(panel, { attributes: true, attributeFilter: ["class", "style", "data-dragging"] });
				};
				watchPanel();
				const panelFinder = new MutationObserver(watchPanel);
				panelFinder.observe(document.body, { childList: true, subtree: true });
				return function () { mo.disconnect(); panelMo.disconnect(); panelFinder.disconnect(); };
			}, []);
			return React.createElement("style", null, CSS);
		}

		// ------------------------------------------------------------------
		// Docking the third column so it squeezes the conversation instead of
		// floating on top of it.
		//
		// rc.8's layout face has no API to reserve horizontal room. Width lives
		// on <html> as --company-inspector-width; CSS indents the conversation
		// root ([data-phase] wrapping [data-conversation-scroll]). A CSS rule
		// survives startSession replacing the node; inline padding on the old
		// wrap would not. Hashed class names are not the selector.
		//
		// Nothing in this layer is remembered across reloads. A UI row may not
		// persist state, so width and selection die with the tab; remembering
		// them is a host service's job.
		// ------------------------------------------------------------------
		const INSPECTOR_MIN = 320;
		const INSPECTOR_MAX = 800;
		const INSPECTOR_DEFAULT = 560;

		let inspectorWidth = INSPECTOR_DEFAULT;
		function clampWidth(px) {
			return Math.min(INSPECTOR_MAX, Math.max(INSPECTOR_MIN, Math.round(px)));
		}

		function conversationWrap() {
			if (typeof document === "undefined") return null;
			const port = document.querySelector("[data-conversation-scroll]");
			const wrap = port ? port.parentElement : null;
			return wrap instanceof HTMLElement ? wrap : null;
		}
		const TASK_PLACEHOLDER = "写下任务内容";

		function syncTaskComposer(on) {
			if (typeof document === "undefined") return;
			if (on) document.documentElement.setAttribute("data-company-task-open", "1");
			else document.documentElement.removeAttribute("data-company-task-open");
			const seat = document.querySelector("[data-composer-seat]");
			const areas = seat ? seat.querySelectorAll("textarea") : [];
			for (let i = 0; i < areas.length; i++) {
				const el = areas[i];
				if (on) {
					if (el.getAttribute("placeholder") !== TASK_PLACEHOLDER) {
						if (el.dataset.csPh == null) el.dataset.csPh = el.getAttribute("placeholder") || "";
						el.setAttribute("placeholder", TASK_PLACEHOLDER);
					}
					if (el.disabled) {
						el.dataset.csDis = "1";
						el.disabled = false;
					}
				} else {
					if (el.dataset.csPh != null) {
						el.setAttribute("placeholder", el.dataset.csPh);
						delete el.dataset.csPh;
					}
					if (el.dataset.csDis) {
						el.disabled = true;
						delete el.dataset.csDis;
					}
				}
			}
		}
		function sessionHeaderEl() {
			if (typeof document === "undefined") return null;
			const port = document.querySelector("[data-conversation-scroll]");
			const prev = port ? port.previousElementSibling : null;
			return prev instanceof HTMLElement ? prev : null;
		}

		function undock() {
			if (typeof document === "undefined") return;
			document.documentElement.style.removeProperty("--company-inspector-width");
			document.documentElement.removeAttribute("data-company-task-dragging");
		}

		// animate=false while dragging: the column has to track the pointer
		// exactly, and easing every pointermove reads as lag, not smoothness.
		function dockAt(px, animate) {
			if (typeof document === "undefined") return null;
			if (px <= 0) {
				undock();
				return conversationWrap();
			}
			const root = document.documentElement;
			root.style.setProperty("--company-inspector-width", px + "px");
			if (animate) root.removeAttribute("data-company-task-dragging");
			else root.setAttribute("data-company-task-dragging", "1");
			return conversationWrap();
		}

		// Which task the third column is showing. Module-level and in memory only:
		// the interface layer is not the data owner, so there is nothing to persist
		// here. Real selection state belongs to a host service once K3 exists.
		let selectedId = null;
		let pendingInjectTaskId = null;
		let closeDetailsFn = function () {};
		function closeDetailsQuiet() {
			try { closeDetailsFn(); } catch (err) {}
		}
		const watchers = new Set();
		function selectTask(id, opts) {
			selectedId = id;
			if (id) {
				closeDetailsQuiet();
				const task = findTask(id);
				if (task && task.unread) task.unread = false;
				if (opts && opts.revealSession) {
					openTaskSession(task);
				} else if (task && (taskOwnsSession(task, liveSession.id) || awaitingSessionForTaskId === id)) {
					pendingInjectTaskId = id;
				} else {
					pendingInjectTaskId = null;
				}
			} else {
				pendingInjectTaskId = null;
			}
			if (id === null) undock();
			pulse();
		}
		function pulse() {
			watchers.forEach(function (fn) { fn(); });
		}
		function useSelectedId() {
			const hook = React.useState(selectedId);
			const value = hook[0];
			const set = hook[1];
			React.useEffect(function () {
				const sync = function () { set(selectedId); };
				watchers.add(sync);
				sync();
				return function () { watchers.delete(sync); };
			}, []);
			return value;
		}
		function useShellPulse() {
			const hook = React.useState(0);
			const set = hook[1];
			React.useEffect(function () {
				const sync = function () { set(function (n) { return n + 1; }); };
				watchers.add(sync);
				return function () { watchers.delete(sync); };
			}, []);
			return hook[0];
		}

		let startSessionFn = function () {};
		let openSessionFn = function () {};
		let clearSessionFn = function () {};
		let sessionListFn = function () { return null; };
		let workspaceListFn = function () { return null; };
		// company-session-restore-v1 (the user, 2026-11-21: "归档后的窗口 你要给我一个还原按钮"): the archived list's 还原.
		let unarchiveFn = function () { return Promise.reject(new Error("not-ready")); };
		let insertDeskTextFn = function () { return false; };
		// The session whose composer is on screen, as told by the composer's own
		// slot. 0.2.x dropped `current` from the session list, so this is the only
		// place that still knows which session a dropped file belongs to.
		let composerSessionId = "";
		let linked = { sessionId: null, taskId: null };
		let liveSession = { id: null, title: "" };
		let lastAssistantCache = "";
		let awaitingSessionForTaskId = null;
		let awaitingFromSessionId = null;
		let sidebarTabWant = null;
		let shellRole = "employee";
		let mailboxLogin = "";
		let mailboxLive = false;
		let mailboxErr = "";
		let floorRows = [];
		let spendSnap = { days: 7, by_person: [], by_model: [], total_yuan: 0 };
		// Departments come from the people service: [{ id, name }]. The id is
		// what a person row stores; the name is what people read.
		let DEPTS = [];
		function replaceDepts(rows) {
			if (!Array.isArray(rows)) return;
			DEPTS = rows.filter(function (d) { return d && d.id; });
			pulse();
		}
		function deptName(id) {
			const hit = DEPTS.find(function (d) { return d.id === id; });
			return hit ? hit.name : (id || "—");
		}
		function personOf(login) {
			return PEOPLE.find(function (p) { return p && p.login === login; }) || null;
		}
		function displayName(p) {
			return (p && (p.name || p.login)) || "";
		}
		const SHELL_ROLE_PIN = ""; // @@DESK_ROLE_PIN
		function readDeskRole() {
			try {
				if (SHELL_ROLE_PIN === "admin" || SHELL_ROLE_PIN === "director" || SHELL_ROLE_PIN === "employee") {
					return SHELL_ROLE_PIN;
				}
			} catch (err) {}
			return "employee";
		}
		function applyLoginRole(role, login) {
			if (role === "admin" || role === "director" || role === "employee") {
				shellRole = role;
			}
			if (login) mailboxLogin = String(login);
			pulse();
		}
		function fetchLoginRole() {
			return fetch("/company/me", {
				credentials: "same-origin",
				headers: { "Accept": "application/json" }
			}).then(function (res) {
				return res.json().then(function (j) {
					if (res.ok && j && j.ok) applyLoginRole(j.role, j.login);
					return j;
				}, function () { return null; });
			}, function () { return null; });
		}
		function canIssueVerdict() {
			return shellRole === "director" || shellRole === "admin";
		}
		// company-ticket-review-v1: 待审批 shows 上交人 + 批准/打回; board files/sessions win
		// company-ticket-upload-v1: 添加文件立刻 upload；提交验收 harvest 椅子上同名产物
		// company-ticket-thumb-v1: 缩略图走 POST action=file，不靠 GET img src
		function isSubmittedState(state) {
			return state === "待审批" || state === "待批示" || state === "已通过" || state === "未通过" || state === "已作废";
		}
		function taskSubmitter(task) {
			if (!task) return "";
			return String(task.submitted_by || task.to || "").trim();
		}
		function isSubmitter(task) {
			const me = deskLogin();
			const who = taskSubmitter(task);
			return !!(me && who && me === who);
		}
		function canReviewTask(task) {
			if (!task || !isAwaitingVerdict(task)) return false;
			if (isSubmitter(task) && !isIssuer(task)) return false;
			if (isSubmitter(task) && isIssuer(task) && shellRole === "employee") return false;
			if (shellRole === "admin") return true;
			if (shellRole === "director") return true;
			return isIssuer(task) && taskSubmitter(task) && taskSubmitter(task) !== deskLogin();
		}
		function canManagePeople() {
			return shellRole === "admin" || shellRole === "director";
		}
		function livePeople() {
			return PEOPLE.filter(function (p) {
				return p && p.login && p.status === "active";
			});
		}
		function peopleRoleText(role) {
			if (role === "admin") return "管理员";
			if (role === "director") return "总监";
			return "员工";
		}
		function peopleStatusText(st) {
			return st === "disabled" ? "已停用" : "在职";
		}
		function replacePeople(rows) {
			if (!Array.isArray(rows)) return;
			PEOPLE.splice(0, PEOPLE.length);
			for (let i = 0; i < rows.length; i++) PEOPLE.push(rows[i]);
			pulse();
		}
		function normalizeTask(row) {
			if (!row || !row.id) return null;
			const t = Object.assign({}, row);
			if (!Array.isArray(t.files)) t.files = [];
			if (!Array.isArray(t.sessions)) t.sessions = [];
			if (!Array.isArray(t.sessionIds)) {
				t.sessionIds = t.sessions.map(function (s) { return s && s.id; }).filter(Boolean);
			}
			if (t.assignment == null) t.assignment = "";
			if (t.summary == null) t.summary = "";
			if (!t.project || !t.project.id) t.project = { id: "inbox", title: (t.project && t.project.title) || "无标题" };
			t.archive_locked = !!t.archive_locked;
			return t;
		}
		function replaceTasks(rows) {
			if (!Array.isArray(rows)) return;
			const prevById = {};
			for (let i = 0; i < TASKS.length; i++) prevById[TASKS[i].id] = TASKS[i];
			const next = [];
			const seen = {};
			for (let i = 0; i < rows.length; i++) {
				const incoming = normalizeTask(rows[i]);
				if (!incoming) continue;
				const old = prevById[incoming.id];
				if (old) {
					mergeSessionBind(incoming, old);
					mergeFileBind(incoming, old);
					if (isDraft(incoming)) {
						if (assignmentDrafts[incoming.id] != null) incoming.assignment = assignmentDrafts[incoming.id];
						if (titleDrafts[incoming.id] != null) incoming.title = titleDrafts[incoming.id];
						if (contentDrafts[incoming.id] != null) incoming.summary = contentDrafts[incoming.id];
					} else {
						delete contentDrafts[incoming.id];
					}
				} else {
					mergeSessionBind(incoming, null);
					mergeFileBind(incoming, null);
				}
				next.push(incoming);
				seen[incoming.id] = true;
			}
			// Mailbox poll must not erase a card the employee is looking at, or a
			// local draft whose issue() has not come back yet. That was the 闪退:
			// selectedId pointed at a row replaceTasks just spliced out.
			for (let i = 0; i < TASKS.length; i++) {
				const t = TASKS[i];
				if (!t || seen[t.id]) continue;
				const local = /^t\d{10,}$/.test(String(t.id));
				if (local) {
					let twin = false;
					for (let j = 0; j < next.length; j++) {
						const n = next[j];
						if (!n || String(n.id).indexOf("tk-") !== 0) continue;
						if (n.title === t.title && n.state === t.state) {
							twin = true;
							mergeSessionBind(n, t);
							mergeFileBind(n, t);
							if (selectedId === t.id) selectedId = n.id;
							break;
						}
					}
					if (twin) continue;
				}
				if (local || t.id === selectedId) {
					next.unshift(t);
					seen[t.id] = true;
				}
			}
			TASKS.splice(0, TASKS.length);
			for (let i = 0; i < next.length; i++) TASKS.push(next[i]);
			pulse();
		}
		function adoptIssuedDraft(ticketId, dest, title) {
			if (!ticketId) return;
			let hit = null;
			if (selectedId && /^t\d{10,}$/.test(String(selectedId))) {
				hit = findTask(selectedId);
			}
			if (!hit) {
				for (let i = 0; i < TASKS.length; i++) {
					const t = TASKS[i];
					if (!t || !/^t\d{10,}$/.test(String(t.id))) continue;
					if (title && t.title !== title) continue;
					hit = t;
					break;
				}
			}
			if (!hit) return;
			const oldId = hit.id;
			hit.id = ticketId;
			if (mailboxLogin) hit.from = mailboxLogin;
			if (dest) hit.to = dest;
			if (assignmentDrafts[oldId] != null) {
				assignmentDrafts[ticketId] = assignmentDrafts[oldId];
				delete assignmentDrafts[oldId];
			}
			if (titleDrafts[oldId] != null) {
				titleDrafts[ticketId] = titleDrafts[oldId];
				delete titleDrafts[oldId];
			}
			if (contentDrafts[oldId] != null) {
				contentDrafts[ticketId] = contentDrafts[oldId];
				delete contentDrafts[oldId];
			}
			if (selectedId === oldId) selectedId = ticketId;
			if (awaitingSessionForTaskId === oldId) awaitingSessionForTaskId = ticketId;
			if (pendingInjectTaskId === oldId) pendingInjectTaskId = ticketId;
			if (linked.taskId === oldId) linked.taskId = ticketId;
			if (sessionBindMemo[oldId]) {
				sessionBindMemo[ticketId] = sessionBindMemo[oldId];
				delete sessionBindMemo[oldId];
			}
			if (fileBindMemo[oldId]) {
				fileBindMemo[ticketId] = fileBindMemo[oldId];
				delete fileBindMemo[oldId];
			}
		}
		function persistTitle(task, title) {
			const next = String(title || "").trim();
			if (!task || !next) return;
			task.title = next;
			titleDrafts[task.id] = next;
			pulse();
			if (typeof fetch !== "function") return;
			if (String(task.id).indexOf("tk-") !== 0) return;
			mailboxApi({
				action: "rename",
				ticket: task.id,
				title: next
			}).catch(function (err) {
				mailboxErr = String(err && err.message || err);
				pulse();
			});
		}
		function persistArchive(task, archived) {
			if (typeof fetch !== "function") return;
			if (String(task.id).indexOf("tk-") !== 0) return;
			mailboxApi({
				action: "archive",
				ticket: task.id,
				archived: !!archived
			}).catch(function (err) {
				mailboxErr = String(err && err.message || err);
				pulse();
			});
		}
		function mailboxApi(body) {
			const opt = {
				credentials: "same-origin",
				headers: { "Accept": "application/json" }
			};
			if (body) {
				opt.method = "POST";
				opt.headers["Content-Type"] = "application/json";
				opt.body = JSON.stringify(body);
			}
			return fetch("/company/mailbox", opt).then(function (res) {
				return res.json().then(function (j) {
					if (!res.ok || !j || !j.ok) {
						mailboxLive = false;
						mailboxErr = (j && j.error) || ("http-" + res.status);
						throw new Error(mailboxErr);
					}
					mailboxLive = true;
					mailboxErr = "";
					if (j.login) mailboxLogin = String(j.login);
					if (j.role === "admin" || j.role === "director" || j.role === "employee") {
						shellRole = j.role;
					}
					if (j.ticket && body && body.action === "issue") {
						adoptIssuedDraft(j.ticket, body.to, body.title);
					}
					if (j.tickets) replaceTasks(j.tickets);
					if (j.people) replacePeople(j.people);
					if (j.depts) replaceDepts(j.depts);
					if (Array.isArray(j.floor)) floorRows = j.floor;
					if (j.spend && typeof j.spend === "object") spendSnap = j.spend;
					return j;
				}, function () {
					mailboxLive = false;
					mailboxErr = "http-" + res.status;
					throw new Error(mailboxErr);
				});
			});
		}
		function peopleErr(msg) {
			const s = String(msg || "");
			if (s.indexOf("protect-seed-admin") >= 0) return "种子管理员不能停用或降权";
			if (s.indexOf("upload-size") >= 0 || s.indexOf("too-large") >= 0) return "文件超过 12 MB，没有上传。大文件请存进任务文件夹";
			if (s.indexOf("board-unreadable") >= 0) return "任务板文件读不出来，所有改动都先停了。请管理员检查服务器上的 tickets.json（旁边的 tickets.bak 是上一次的正常版本）";
			if (s.indexOf("file-path") >= 0) return "这个文件不在你能打开的范围里，不能挂到任务卡上";
			if (s.indexOf("submit-role") >= 0) return "只有负责人自己能提交验收";
			if (s.indexOf("due-role") >= 0) return "只有下达人能改截止时间";
			if (s.indexOf("reassign-role") >= 0) return "只有下达人能改派，而且卡要还没提交";
			if (s.indexOf("cancel-reason") >= 0) return "作废要写原因";
			if (s.indexOf("cancel-role") >= 0) return "只有下达人能作废";
			if (s.indexOf("comment-empty") >= 0) return "留言不能是空的";
			if (s === "due" || s.indexOf("due") === 0) return "截止时间格式不对";
			if (s.indexOf("verdict-role") >= 0) return "你不能审批这张卡（自己的工作不能自己审批）";
			if (s.indexOf("login-bad") >= 0) return "登录名只能用小写字母、数字和 . _ -，2 到 32 位，不能用中文。中文请填在「显示名」里";
			if (s.indexOf("login-taken") >= 0) return "这个登录名已经有人用了";
			if (s.indexOf("dept-unknown") >= 0) return "没有这个部门，刷新一下再试";
			if (s.indexOf("dept-name-taken") >= 0) return "已经有同名部门";
			if (s.indexOf("dept-name-empty") >= 0) return "部门名不能为空";
			if (s.indexOf("dept-not-empty") >= 0) return "部门里还有人，先把人调到别的部门再删";
			if (s.indexOf("dept-last") >= 0) return "至少要留一个部门";
			if (s.indexOf("avatar-bad") >= 0) return "头像格式不对，换一张 PNG 或 JPG 试试";
			if (s.indexOf("no-such-person") >= 0) return "花名册里没有这个人";
			if (s.indexOf("phone-bad") >= 0) return "手机号不对，请填 11 位手机号";
			if (s.indexOf("phone-taken") >= 0) return "这个手机号已经登记在别人名下";
			if (s.indexOf("role-bad") >= 0) return "角色不对";
			if (s.indexOf("password-bad") >= 0) return "密码里不能有换行";
			if (s.indexOf("password-wrong") >= 0) return "旧密码不对";
			if (s.indexOf("password-same") >= 0) return "新密码和旧密码一样，换一个";
			if (s.indexOf("action-unknown") >= 0) return "服务器还不认这个操作，需要更新人员服务";
			if (s.indexOf("password-too-short") >= 0) return "密码至少 6 位";
			if (s.indexOf("forbidden") >= 0) return "只有老板和管理能改人员";
			if (s.indexOf("role-forbidden") >= 0) return "这个角色只能老板设";
			if (s.indexOf("person-missing") >= 0) return "花名册里没有这个人";
			if (s.indexOf("role-unknown") >= 0) return "角色不对";
			if (s.indexOf("dept-shape") >= 0) return "部门名只用 ASCII";
			if (s.indexOf("set-empty") >= 0) return "部门和角色至少改一项";
			if (s.indexOf("AbortError") >= 0 || s.indexOf("The operation was aborted") >= 0) return "控制面超时，请再试一次";
			if (s.indexOf("Failed to fetch") >= 0 || s.indexOf("http-404") >= 0) return "控制面未接通";
			if (s.indexOf("http-") === 0) return "控制面失败（" + s + "）";
			if (s.indexOf("BLOCKED=") === 0) return s.slice(8);
			if (s && s !== "undefined") return s;
			return "控制面失败";
		}
		function peopleApi(body) {
			const opt = {
				credentials: "same-origin",
				headers: { "Accept": "application/json" }
			};
			if (body) {
				opt.method = "POST";
				opt.headers["Content-Type"] = "application/json";
				opt.body = JSON.stringify(body);
			}
			let timer = null;
			if (typeof AbortController !== "undefined") {
				const ctl = new AbortController();
				opt.signal = ctl.signal;
				timer = setTimeout(function () { ctl.abort(); }, 25000);
			}
			const done = function () {
				if (timer) clearTimeout(timer);
			};
			return fetch("/company/people", opt).then(function (res) {
				return res.json().then(function (j) {
					done();
					if (!res.ok || !j || !j.ok) {
						throw new Error((j && j.error) || ("http-" + res.status));
					}
					if (j.people) replacePeople(j.people);
					if (j.depts) replaceDepts(j.depts);
					return j;
				}, function () {
					done();
					throw new Error("http-" + res.status);
				});
			}, function (err) {
				done();
				throw err;
			});
		}
		function roleLabel(role) {
			if (role === "admin") return "老板";
			if (role === "director") return "总监";
			return "员工";
		}
		function personLabel(p) {
			if (!p) return "";
			return roleLabel(p.role) + " " + p.login;
		}
		function findPerson(login) {
			const rows = livePeople();
			for (let i = 0; i < rows.length; i++) {
				if (rows[i].login === login) return rows[i];
			}
			return null;
		}
		function deskSelf() {
			const rows = livePeople();
			if (mailboxLogin) {
				for (let i = 0; i < rows.length; i++) {
					if (rows[i].login === mailboxLogin) return rows[i];
				}
			}
			const want = shellRole === "admin" ? "admin" : shellRole === "director" ? "director" : "employee";
			for (let i = 0; i < rows.length; i++) {
				if (rows[i].role === want) return rows[i];
			}
			return rows[0] || null;
		}
		function sendTaskTo(task, person) {
			if (!task || !person) return;
			task.toLogin = person.login;
			task.toRole = person.role;
			task.toLabel = personLabel(person);
			const self = deskSelf();
			if (person.role === "employee") {
				mailboxApi({
					action: "issue",
					to: person.login,
					title: task.title,
					assignment: task.assignment || task.title
				}).then(function (j) {
					if (j && j.ticket) task.id = j.ticket;
					pulse();
				}).catch(function (err) {
					mailboxErr = String(err && err.message || err);
					pulse();
				});
				return;
			}
			if (self && person.login === self.login) {
				pulse();
				return;
			}
			if (person.role === "admin" || person.role === "director") {
				setTaskState(task, "待审批");
				return;
			}
			pulse();
		}
		const verdictDrafts = {};
		const contentDrafts = {};
		const assignmentDrafts = {};
		const titleDrafts = {};
		const sessionBindMemo = {};
		const fileBindMemo = {};
		let listArtifactsFn = null;
		const wrappedSubmit = typeof WeakSet === "function" ? new WeakSet() : null;

		function liveSessionTitle() {
			const header = sessionHeaderEl();
			if (!header) return "";
			let t = (header.textContent || "").replace(/\s+/g, " ").trim();
			if (!t) return "";
			const cuts = ["对话", "极简", "标准", "Session log", "轨迹", "仅提供"];
			for (let i = 0; i < cuts.length; i++) {
				const cut = t.indexOf(cuts[i]);
				if (cut > 0) t = t.slice(0, cut).trim();
			}
			return t.slice(0, 48);
		}

		function ensureSessions(task) {
			if (!task) return;
			if (!task.sessions) task.sessions = [];
			if (!task.sessionIds) {
				task.sessionIds = task.sessions.map(function (s) { return s.id; });
			}
			if (!Array.isArray(task.files)) task.files = [];
			if (task.assignment == null) task.assignment = "";
			if (task.summary == null) task.summary = "";
			if (task.logPointer === undefined) task.logPointer = null;
		}

		function rememberBind(task) {
			if (!task || !task.id) return;
			ensureSessions(task);
			sessionBindMemo[task.id] = {
				sessions: task.sessions.slice(),
				sessionIds: task.sessionIds.slice()
			};
		}

		function mergeSessionBind(task, extra) {
			if (!task) return;
			ensureSessions(task);
			const bags = isSubmittedState(task.state)
				? [task]
				: [task, extra, sessionBindMemo[task.id]];
			const byId = {};
			const order = [];
			for (let b = 0; b < bags.length; b++) {
				const bag = bags[b];
				if (!bag) continue;
				const rows = bag.sessions || [];
				const ids = bag.sessionIds || rows.map(function (s) { return s && s.id; });
				for (let i = 0; i < ids.length; i++) {
					const id = ids[i];
					if (!id || byId[id]) continue;
					let row = null;
					for (let j = 0; j < rows.length; j++) {
						if (rows[j] && rows[j].id === id) { row = rows[j]; break; }
					}
					byId[id] = row || { id: id, title: String(id).slice(0, 12), when: "" };
					order.push(id);
				}
			}
			task.sessionIds = order;
			task.sessions = order.map(function (id) { return byId[id]; });
			task.trace = sessionTrace(task);
			rememberBind(task);
		}

		function fileKey(file) {
			if (!file) return "";
			const rel = String(file.path || "").replace(/\\/g, "/");
			if (rel) return "p:" + rel;
			return "n:" + String(file.name || "");
		}

		function pointerFiles(list) {
			const out = [];
			const seen = {};
			const rows = list || [];
			for (let i = 0; i < rows.length; i++) {
				const f = rows[i];
				if (!f || f.blob) continue;
				const k = fileKey(f);
				if (!k || k === "n:" || seen[k]) continue;
				seen[k] = true;
				out.push({
					name: f.name || "",
					path: f.path || "",
					kind: f.kind || "",
					meta: f.meta || "",
					source: f.source || ""
				});
			}
			return out;
		}

		function rememberFiles(task) {
			if (!task || !task.id) return;
			ensureSessions(task);
			fileBindMemo[task.id] = pointerFiles(task.files);
		}

		function mergeFileBind(task, extra) {
			if (!task) return;
			ensureSessions(task);
			const submitted = isSubmittedState(task.state);
			const bags = submitted
				? [task.files]
				: [task.files, extra && extra.files, fileBindMemo[task.id]];
			const byKey = {};
			const order = [];
			for (let b = 0; b < bags.length; b++) {
				const rows = bags[b] || [];
				for (let i = 0; i < rows.length; i++) {
					const f = rows[i];
					if (!f) continue;
					if (submitted && f.blob && !f.path) continue;
					const k = fileKey(f) || ("i:" + b + ":" + i);
					if (byKey[k]) {
						if (f.blob && !byKey[k].blob) byKey[k] = f;
						continue;
					}
					byKey[k] = f;
					order.push(k);
				}
			}
			if (submitted && extra && extra.files) {
				for (let i = 0; i < extra.files.length; i++) {
					const f = extra.files[i];
					if (!f || f.blob || !f.path) continue;
					const k = fileKey(f);
					if (!k || byKey[k]) continue;
					byKey[k] = f;
					order.push(k);
				}
			}
			task.files = order.map(function (k) { return byKey[k]; });
			rememberFiles(task);
		}

		function persistSession(task, sid) {
			if (!task || typeof fetch !== "function") return;
			if (String(task.id).indexOf("tk-") !== 0) return;
			if (!isOfficialSessionId(sid)) return;
			let title = "";
			for (let i = 0; i < task.sessions.length; i++) {
				if (task.sessions[i] && task.sessions[i].id === sid) {
					title = task.sessions[i].title || "";
					break;
				}
			}
			mailboxApi({
				action: "bind-session",
				ticket: task.id,
				session: sid,
				title: title || task.title || sid
			}).catch(function () {});
		}

		function persistSessions(task) {
			if (!task) return;
			ensureSessions(task);
			for (let i = 0; i < task.sessionIds.length; i++) {
				persistSession(task, task.sessionIds[i]);
			}
		}

		function persistUnbind(task, sid) {
			if (!task || typeof fetch !== "function") return;
			if (String(task.id).indexOf("tk-") !== 0) return;
			if (!isOfficialSessionId(sid)) return;
			mailboxApi({
				action: "unbind-session",
				ticket: task.id,
				session: sid
			}).catch(function () {});
		}

		function persistFile(task, file) {
			if (!task || !file || file.blob) return;
			if (typeof fetch !== "function") return;
			if (String(task.id).indexOf("tk-") !== 0) return;
			const rel = String(file.path || "").replace(/\\/g, "/");
			if (!rel) return;
			mailboxApi({
				action: "attach-file",
				ticket: task.id,
				name: file.name || rel.split("/").pop(),
				path: rel,
				kind: file.kind || "文件",
				meta: file.meta || "产物 · 已挂"
			}).catch(function () {});
		}

		function persistFiles(task) {
			const rows = (task && task.files) || [];
			for (let i = 0; i < rows.length; i++) persistFile(task, rows[i]);
		}

		function persistDetach(task, file) {
			if (!task || !file || file.blob) return;
			if (typeof fetch !== "function") return;
			if (String(task.id).indexOf("tk-") !== 0) return;
			const rel = String(file.path || "").replace(/\\/g, "/");
			const name = String(file.name || "");
			if (!rel && !name) return;
			const body = { action: "detach-file", ticket: task.id };
			if (name) body.name = name;
			if (rel) body.path = rel;
			mailboxApi(body).catch(function () {});
		}

		function flattenArtifacts(reply) {
			let cur = reply;
			if (cur && cur.value !== undefined) cur = cur.value;
			if (cur && cur.ok === true && cur.value !== undefined) cur = cur.value;
			if (cur && Array.isArray(cur.artifacts)) return cur.artifacts;
			if (Array.isArray(cur)) return cur;
			return [];
		}

		function artifactBase(row) {
			if (!row) return "";
			if (row.title) return String(row.title);
			if (row.name) return String(row.name);
			const p = String(row.path || "").replace(/\\/g, "/");
			const slash = p.lastIndexOf("/");
			return slash >= 0 ? p.slice(slash + 1) : p;
		}

		function attachArtifactRows(task, rows) {
			if (!task || !rows || !rows.length) return false;
			ensureSessions(task);
			let added = false;
			for (let i = 0; i < rows.length; i++) {
				const row = rows[i] || {};
				const rel = String(row.path || "").replace(/\\/g, "/");
				const name = artifactBase(row);
				if (!rel && !name) continue;
				const fake = { name: name, path: rel, meta: "产物 · 已挂" };
				if (isStubAssignmentFile(fake)) continue;
				const k = fileKey(fake);
				let exists = false;
				for (let j = 0; j < task.files.length; j++) {
					if (fileKey(task.files[j]) === k) { exists = true; break; }
				}
				if (exists) continue;
				const entry = {
					name: name,
					path: rel,
					kind: fileKind({ name: name }),
					meta: "产物 · 已挂",
					source: "artifact"
				};
				task.files.push(entry);
				persistFile(task, entry);
				added = true;
			}
			if (added) {
				rememberFiles(task);
				pulse();
			}
			return added;
		}

		function pullHungArtifactsFor(task) {
			if (!task || typeof listArtifactsFn !== "function") return;
			if (!task.sessionIds || !task.sessionIds.some(isOfficialSessionId)) return;
			listArtifactsFn({}).then(function (reply) {
				attachArtifactRows(task, flattenArtifacts(reply));
			}).catch(function () {});
		}

		function pullHungArtifacts() {
			const task = findTask(selectedId) || findTask(linked.taskId);
			pullHungArtifactsFor(task);
		}

		// A task is worked in the person's own workspace: its task folder is there.
		function personalWorkspaceId() {
			const snap = workspaceListFn() || {};
			const items = snap.items || snap.workspaces || [];
			let first = null;
			for (let i = 0; i < items.length; i++) {
				const it = items[i] || {};
				if (!it.id) continue;
				if (!first) first = it.id;
				const title = String(it.title || it.name || "");
				const p = String(it.path || "").replace(/\\/g, "/").toLowerCase();
				if (title === "个人" || p.indexOf("/_office") >= 0 || p.indexOf("/emp-") >= 0) return it.id;
			}
			return first;
		}
		// Start a session for a card, with an opening line in its composer; the
		// session is linked to the card as soon as it exists (first message).
		// The session that sends a card's opening line is linked to that card
		// right then. 0.2.x gives a new session its id before the first message,
		// so waiting for "a new id to appear" missed it.
		let cardOpener = null;
		function startCardSession(task) {
			// The new session needs the whole width: an empty session page does not
			// shrink beside the card panel, it scrolls sideways under it. The card
			// is one click away again from the session header once linked.
			selectTask(null);
			// No "claim the next new session" here: that grabbed whichever session
			// appeared next, even one opened for something else.
			awaitingSessionForTaskId = null;
			awaitingFromSessionId = null;
			startSessionFn(personalWorkspaceId() || undefined);
			const line = "开始处理任务卡 " + task.id + "「" + task.title + "」：先用 task_card 读一下这张卡，说说你打算怎么做。";
			cardOpener = { taskId: task.id };
			let tries = 0;
			const put = function () {
				tries++;
				if (insertDeskTextFn(line, composerSessionId || undefined, true)) return;
				if (tries < 8) setTimeout(put, 250);
			};
			setTimeout(put, 400);
		}
		function teamWorkspaceId() {
			const snap = workspaceListFn() || {};
			const items = snap.items || snap.workspaces || [];
			let fallback = null;
			for (let i = 0; i < items.length; i++) {
				const it = items[i] || {};
				const id = it.id;
				if (!id) continue;
				const title = String(it.title || it.name || "");
				const p = String(it.path || "").replace(/\\/g, "/").toLowerCase();
				if (title === "团队" || title === "公司") return id;
				const personal = p.indexOf("/emp-") >= 0 || p.indexOf("/_office") >= 0
					|| title === "个人";
				if (!personal && (p.endsWith("/company") || p.indexOf("/dsh/company") >= 0 || title === "团队")) {
					fallback = id;
				}
			}
			return fallback;
		}

		function startTaskConsult(taskId) {
			requestTaskSession(taskId, function () {
				startSessionFn(teamWorkspaceId() || undefined);
			});
		}

		function sessionTrace(task) {
			ensureSessions(task);
			const n = task.sessionIds.length;
			return n ? ("已挂 " + n + " 条会话") : "尚未挂窗口";
		}

		function bindSession(task, sessionId, title) {
			if (!task || !sessionId) return false;
			ensureSessions(task);
			if (task.sessionIds.indexOf(sessionId) >= 0) {
				task.trace = sessionTrace(task);
				rememberBind(task);
				return false;
			}
			task.sessionIds.push(sessionId);
			task.sessions.push({
				id: sessionId,
				title: title || ("会话 " + String(sessionId).slice(0, 8)),
				when: "刚才"
			});
			task.trace = sessionTrace(task);
			rememberBind(task);
			persistSessions(task);
			pullHungArtifactsFor(task);
			return true;
		}

		function unbindSession(task, sessionId) {
			if (!task || !sessionId) return false;
			ensureSessions(task);
			const idx = task.sessionIds.indexOf(sessionId);
			if (idx < 0) return false;
			task.sessionIds.splice(idx, 1);
			task.sessions = task.sessions.filter(function (s) { return s.id !== sessionId; });
			task.trace = sessionTrace(task);
			if (linked.sessionId === sessionId && linked.taskId === task.id) {
				linked = { sessionId: null, taskId: null };
			}
			if (pendingInjectTaskId === task.id && !taskOwnsSession(task, liveSession.id)) {
				pendingInjectTaskId = null;
			}
			rememberBind(task);
			persistUnbind(task, sessionId);
			pulse();
			return true;
		}

		function hangSessionOnTask(task, sessionId, title) {
			const sid = sessionId || liveSession.id;
			if (!task || !sid) return false;
			const name = title
				|| (sid === liveSession.id ? (liveSession.title || liveSessionTitle()) : "")
				|| ("会话 " + String(sid).slice(0, 8));
			bindSession(task, sid, name);
			if (liveSession.id === sid) {
				linked = { sessionId: sid, taskId: task.id };
				pendingInjectTaskId = task.id;
			}
			pulse();
			return true;
		}

		function hangLiveOnTask(task, sessionId, title) {
			const sid = sessionId || liveSession.id;
			if (!task || !sid) return false;
			const known = sessionTitleOf(sid, "");
			const name = title || (known !== "未命名会话" ? known : "") || liveSession.title || liveSessionTitle() || known;
			bindSession(task, sid, name);
			linked = { sessionId: sid, taskId: task.id };
			pendingInjectTaskId = task.id;
			if (!liveSession.id || liveSession.id === sid) {
				liveSession = { id: sid, title: name };
			}
			pulse();
			return true;
		}

		function isOfficialSessionId(id) {
			return typeof id === "string" && id.indexOf("session-") === 0;
		}

		function taskOwnsSession(task, sessionId) {
			if (!task || !sessionId) return false;
			ensureSessions(task);
			return task.sessionIds.indexOf(sessionId) >= 0;
		}

		function resolveOfficialSessionId(task) {
			if (!task) return null;
			ensureSessions(task);
			for (let i = 0; i < task.sessionIds.length; i++) {
				if (isOfficialSessionId(task.sessionIds[i])) return task.sessionIds[i];
			}
			return null;
		}

		function isTerminalTask(task) {
			if (!task) return false;
			if (task.archived) return true;
			return task.state === "已通过" || task.state === "未通过" || task.state === "已放弃" || task.state === "已作废";
		}

		function dropPlaceholderSessions(task) {
			if (!task) return;
			ensureSessions(task);
			const keepIds = [];
			const keepRows = [];
			for (let i = 0; i < task.sessionIds.length; i++) {
				const id = task.sessionIds[i];
				if (!isOfficialSessionId(id)) continue;
				keepIds.push(id);
				for (let j = 0; j < task.sessions.length; j++) {
					if (task.sessions[j].id === id) keepRows.push(task.sessions[j]);
				}
			}
			task.sessionIds = keepIds;
			task.sessions = keepRows;
			task.trace = sessionTrace(task);
		}

		function openTaskSession(task) {
			if (!task) return;
			mergeSessionBind(task, null);
			mergeFileBind(task, null);
			persistSessions(task);
			pullHungArtifactsFor(task);
			const sid = resolveOfficialSessionId(task);
			if (sid) {
				pendingInjectTaskId = task.id;
				linked = { sessionId: sid, taskId: task.id };
				if (liveSession.id !== sid) {
					try { openSessionFn(sid); } catch (err) {}
				}
				return;
			}
			if (liveSession.id && taskOwnsSession(task, liveSession.id)) {
				pendingInjectTaskId = task.id;
				return;
			}
			if (task.sessionIds && task.sessionIds.length) {
				pendingInjectTaskId = task.id;
				const first = task.sessionIds[0];
				linked = { sessionId: first, taskId: task.id };
				if (liveSession.id !== first) {
					try { openSessionFn(first); } catch (err) {}
				}
				return;
			}
			// company-task-open-card-v1: a card with no session yet just opens as a card (what to do, files,
			// report, hand-in). Starting a session closed the card and dropped the assignee into an empty
			// chat (2026-11-19, TDH); that is the card's own 「新建会话处理」 button now.
		}

		function deskLogin() {
			return mailboxLogin || (deskSelf() && deskSelf().login) || "";
		}
		function isIssuer(task) {
			if (!task) return false;
			if (task.from === "我") return true;
			const me = deskLogin();
			return !!(me && task.from === me);
		}
		function canEditAssignment(task) {
			if (!task || !isDraft(task)) return false;
			if (shellRole === "director" || shellRole === "admin") return true;
			return isIssuer(task);
		}
		function canRenameTask(task) {
			if (!task || task.archive_locked) return false;
			if (shellRole === "director" || shellRole === "admin") return true;
			const me = deskLogin();
			if (isIssuer(task)) return true;
			return !!(me && (task.to === me || task.from === me));
		}
		function isStubAssignmentFile(file) {
			if (!file || file.name !== "assignment.md") return false;
			return String(file.meta || "").indexOf("已下达") >= 0;
		}

		function canEditSummary(task) {
			if (!task || !isDraft(task)) return false;
			if (shellRole === "director") return false;
			return true;
		}

		function requestTaskSession(taskId, startSession) {
			pendingInjectTaskId = taskId;
			if (awaitingSessionForTaskId === taskId) {
				pulse();
				return;
			}
			awaitingFromSessionId = liveSession.id || null;
			awaitingSessionForTaskId = taskId;
			pulse();
			if (typeof startSession === "function") startSession();
		}

		function claimAwaitingSession() {
			if (!awaitingSessionForTaskId) return;
			const snap = sessionListFn() || {};
			const sid = snap.current || liveSession.id;
			if (!isOfficialSessionId(sid)) return;
			if (sid === awaitingFromSessionId) return;
			const task = findTask(awaitingSessionForTaskId)
				|| findTask(pendingInjectTaskId)
				|| findTask(selectedId);
			if (!task) {
				return;
			}
			dropPlaceholderSessions(task);
			bindSession(task, sid, liveSession.title || liveSessionTitle() || task.title);
			linked = { sessionId: sid, taskId: task.id };
			pendingInjectTaskId = task.id;
			awaitingSessionForTaskId = null;
			awaitingFromSessionId = null;
		}

		// Boot snapshot of scripts/p-exec-base/mailbox/board.json. The mailbox
		// is the owner; this array is a live cache and is not written back.
		// Regenerated by mailbox-apply.py. Do not edit between the markers.
		// @@MAILBOX_TICKETS_BEGIN
		const TASKS = [];
		// @@MAILBOX_TICKETS_END
		if (typeof fetch === "function") {
			mailboxApi().catch(function () {});
			setInterval(function () {
				mailboxApi().catch(function () {});
				pullHungArtifacts();
			}, 8000);
		}

		// Boot snapshot of scripts/p-exec-base/people/roster.json. Control plane
		// is the owner; this array is a live cache and is not written back.
		// Passwords never appear here. Regenerated by people-apply.py.
		// @@PEOPLE_ROSTER_BEGIN
		// Filled from the server at sign-in (/company/people); empty until then.
		const PEOPLE = [];
		// @@PEOPLE_ROSTER_END

		(function seedSessionPointers() {
			for (let i = 0; i < TASKS.length; i++) {
				const t = TASKS[i];
				if (t.assignment == null) {
					t.assignment = t.id === "t7"
						? "整理三版直播话术，交一版可上场的。"
						: "按项目口径完成本期交付。";
				}
				if (!t.sessions) t.sessions = [];
				if (!t.sessionIds) {
					t.sessionIds = t.sessions.map(function (s) { return s.id; });
				}
				t.logPointer = null;
				t.trace = sessionTrace(t);
			}
		})();

		const extraFolders = [];

		function isUncategorized(task) {
			const id = taskProject(task).id;
			return !id || id === "inbox";
		}
		function uncategorizedTasks() {
			return TASKS.filter(function (t) { return isUncategorized(t) && !t.archived; });
		}

		function newDraftTask(project, opts) {
			const task = {
				id: "t" + Date.now(),
				title: "未命名报告",
				from: "我",
				dept: "内容部",
				project: project && project.id && project.id !== "inbox"
					? { id: project.id, title: project.title || project.id }
					: { id: "inbox", title: "无标题" },
				when: "刚才",
				state: "待提交",
				assignment: "",
				summary: "",
				files: [],
				sessions: [],
				sessionIds: [],
				logPointer: null,
				trace: "尚未挂窗口",
				archived: false,
				unread: false,
				toLogin: "",
				toRole: "",
				toLabel: ""
			};
			TASKS.unshift(task);
			// A card is created on the server only from the new-card form, with a
			// name and an assignee. Linking the current session waits for that.
			if (opts && opts.sessionId) {
				task.pendingSession = { id: opts.sessionId, title: (opts && opts.title) || liveSession.title || liveSessionTitle() };
			}
			selectTask(task.id);
		}

		function taskProject(task) {
			if (task && task.project && task.project.id) return task.project;
			return { id: "inbox", title: "无标题" };
		}
		function projectDir(task) {
			return "projects/" + taskProject(task).id + "/";
		}
		function allCategories() {
			const byId = {};
			const list = [];
			function add(cat) {
				if (!cat || !cat.id || byId[cat.id]) return;
				byId[cat.id] = { id: cat.id, title: cat.title || cat.id };
				list.push(byId[cat.id]);
			}
			for (let i = 0; i < extraFolders.length; i++) add(extraFolders[i]);
			for (let i = 0; i < TASKS.length; i++) add(taskProject(TASKS[i]));
			list.sort(function (a, b) { return a.title.localeCompare(b.title, "zh"); });
			return list.filter(function (cat) { return cat.id && cat.id !== "inbox"; });
		}
		function deleteCategory(catId) {
			if (!catId || catId === "inbox") return;
			for (let i = 0; i < TASKS.length; i++) {
				if (taskProject(TASKS[i]).id === catId) {
					TASKS[i].project = { id: "inbox", title: "无标题" };
				}
			}
			for (let i = extraFolders.length - 1; i >= 0; i--) {
				if (extraFolders[i].id === catId) extraFolders.splice(i, 1);
			}
			pulse();
		}
		function addCategory(title) {
			const name = String(title || "").trim();
			if (!name) return null;
			if (name === "未分类" || name === "无标题" || name === "未读") return null;
			for (let i = 0; i < extraFolders.length; i++) {
				if (extraFolders[i].title === name) return extraFolders[i];
			}
			const cats = allCategories();
			for (let i = 0; i < cats.length; i++) {
				if (cats[i].title === name) return cats[i];
			}
			const folder = { id: "cat-" + Date.now(), title: name };
			extraFolders.push(folder);
			pulse();
			return folder;
		}
		function tasksInCategory(catId) {
			return TASKS.filter(function (t) {
				return !t.archived && taskProject(t).id === catId;
			});
		}
		function isInbox(task) {
			return !task.archived;
		}
		function isDraft(task) {
			return task.state === "待提交";
		}
		function isAwaitingVerdict(task) {
			return task.state === "待审批" || task.state === "待批示";
		}
		function setTaskState(task, state) {
			task.state = state;
			if (state === "已通过" || state === "未通过" || state === "已放弃") {
				task.archived = true;
			}
			if (state === "待提交") {
				task.archived = false;
			}
			if (state === "待审批") {
				task.when = "刚才";
				task.files = task.files.map(function (f) {
					return {
						name: f.name,
						meta: f.meta.replace("未提交", "已发送"),
						kind: f.kind,
						blob: f.blob
					};
				});
			}
			if (state === "待提交") {
				task.files = task.files.map(function (f) {
					return {
						name: f.name,
						meta: f.meta.replace("已发送", "未提交").replace("已上交", "未提交"),
						kind: f.kind,
						blob: f.blob
					};
				});
			}
			pulse();
		}
		function findTask(id) {
			for (let i = 0; i < TASKS.length; i++) {
				if (TASKS[i].id === id) return TASKS[i];
			}
			return null;
		}
		function inboxTasks() {
			return TASKS.filter(isInbox);
		}
		function archiveTasks() {
			return TASKS.filter(function (task) { return !isInbox(task); });
		}
		function packQuestion(task, question) {
			const q = String(question || "");
			if (q.indexOf("【任务卡】") === 0 || q.indexOf("【交付报告】") === 0) return q;
			// One line, not the whole card: the agent reads the card with task_card
			// when it needs it, instead of carrying it in every message.
			return "【任务卡】" + task.id + "「" + task.title + "」（" + task.state + "）已关联本会话，需要详情时调用 task_card。\n\n【用户提问】\n" + q;
		}
		function visibleTaskList(query, orderBy, archivedOnly) {
			let list;
			if (archivedOnly) list = archiveTasks();
			else if (String(query || "").trim()) list = inboxTasks();
			else list = uncategorizedTasks();
			const q = String(query || "").trim().toLowerCase();
			if (q) {
				list = list.filter(function (t) {
					const project = taskProject(t);
					return (t.title + " " + t.from + " " + t.dept + " " + t.state + " " + project.title + " " + project.id).toLowerCase().indexOf(q) >= 0;
				});
			}
			list = list.slice();
			list.sort(function (a, b) {
				if (orderBy === "title") return a.title.localeCompare(b.title, "zh");
				if (orderBy === "from") return a.from.localeCompare(b.from, "zh");
				if (orderBy === "project") {
					const ga = taskProject(a).title.localeCompare(taskProject(b).title, "zh");
					if (ga !== 0) return ga;
					return a.title.localeCompare(b.title, "zh");
				}
				return 0;
			});
			return list;
		}
		function groupedTaskList(list) {
			const groups = [];
			const byId = {};
			for (let i = 0; i < list.length; i++) {
				const project = taskProject(list[i]);
				if (!byId[project.id]) {
					byId[project.id] = { id: project.id, title: project.title, tasks: [] };
					groups.push(byId[project.id]);
				}
				byId[project.id].tasks.push(list[i]);
			}
			return groups;
		}

		// Pending work is a red attention mark at the end of the title, not a
		// text pill. Passed / rejected items live in the archive and do not
		// keep a status chip on the title.
		function statusDot(state) {
			if (state === "待审批" || state === "待批示") {
				return React.createElement("span", {
					className: "cs-dot cs-dot-wait",
					"aria-label": state
				});
			}
			if (state === "已通过") {
				return React.createElement("span", {
					className: "cs-dot cs-dot-ok",
					"aria-label": state
				});
			}
			if (state === "未通过") {
				return React.createElement("span", {
					className: "cs-dot cs-dot-no",
					"aria-label": state
				});
			}
			return null;
		}


		// A takeover owes every descendant slot a home, but a throw inside one
		// shipped occupant must not take the whole sidebar down with it — we are
		// the only occupant now, so a crash here means the user has no sidebar.
		//
		// Takes a thunk rather than (renderSlot, name): the row gate proves a
		// descendant is really rendered by looking for a literal
		// renderSlot("<child>") call, and passing the name through a wrapper
		// argument would hide it from that check.
		function safeSlot(render) {
			try {
				return render();
			} catch (err) {
				return null;
			}
		}

		function TaskRowMenu(props) {
			const openHook = React.useState(false);
			const open = openHook[0];
			const setOpen = openHook[1];
			const archived = !!props.task.archived;
			const locked = !!props.task.archive_locked;
			return React.createElement(P.Menu, {
				open: open,
				onClose: function () { setOpen(false); },
				side: "right",
				align: "start",
				dense: true,
				portal: true,
				closeOnPointerLeave: true,
				items: [
					{
						id: "rename",
						label: "重命名",
						icon: React.createElement(P.IconEditOutline16, { size: 16 })
					},
					{
						id: "archive",
						label: archived ? (locked ? "上级已结案" : "移出归档") : "归档任务",
						icon: React.createElement(P.IconArchiveOutline20, { size: 16 })
					}
				],
				onSelect: function (id) {
					setOpen(false);
					if (id === "rename") props.onRename();
					if (id === "archive" && !(archived && locked)) props.onArchive();
				},
				anchor: React.createElement("button", {
					className: "cs-icon-btn",
					type: "button",
					"aria-label": "任务操作",
					onClick: function (event) {
						event.stopPropagation();
						setOpen(!open);
					}
				}, React.createElement(P.IconEllipsisOutline16, { size: 16 }))
			});
		}

		function ArchiveToggle(props) {
			const open = !!props.open;
			return React.createElement(P.Tooltip, {
				label: open ? "返回列表" : "归档",
				delayMs: 500
			},
				React.createElement("button", {
					className: "cs-icon-btn cs-archive-end" + (open ? " cs-icon-btn-on" : ""),
					type: "button",
					"aria-label": "归档",
					"aria-pressed": open,
					onClick: props.onToggle
				}, React.createElement(P.IconArchiveOutline20, { size: 16 }))
			);
		}

		function TaskViewMenu(props) {
			const openHook = React.useState(false);
			const open = openHook[0];
			const setOpen = openHook[1];
			return React.createElement(P.Menu, {
				open: open,
				onClose: function () { setOpen(false); },
				side: "right",
				align: "start",
				dense: true,
				portal: true,
				selectedIds: [props.groupBy, props.orderBy],
				items: [
					{ type: "label", id: "group-by", text: "分组方式" },
					{ id: "workspace", label: "按工作区" },
					{ id: "flat", label: "单列表" },
					{ type: "separator", id: "order-by-separator" },
					{ type: "label", id: "order-by", text: "排序方式" },
					{ id: "manual", label: "手动排序" },
					{ id: "updated", label: "最近更新" },
					{ type: "separator", id: "cat-separator" },
					{ id: "add-cat", label: "新建文件夹" }
				],
				onSelect: function (id) {
					if (id === "workspace" || id === "flat") props.onGroup(id);
					else if (id === "manual" || id === "updated") props.onOrder(id);
					else if (id === "add-cat") props.onAddCat();
					setOpen(false);
				},
				anchor: React.createElement(P.Tooltip, { label: "视图选项", side: "bottom", delayMs: 500 },
					React.createElement("button", {
						className: "cs-icon-btn",
						type: "button",
						"aria-label": "视图选项",
						onClick: function () { setOpen(!open); }
					}, React.createElement(P.IconPersonalizationOutline16, { size: 16 }))
				)
			});
		}

		function CategoryMenu(props) {
			const openHook = React.useState(false);
			const open = openHook[0];
			const setOpen = openHook[1];
			return React.createElement(P.Menu, {
				open: open,
				onClose: function () { setOpen(false); },
				side: "right",
				align: "start",
				dense: true,
				portal: true,
				closeOnPointerLeave: true,
				items: [
					{ id: "delete", label: "删除文件夹" }
				],
				onSelect: function (id) {
					setOpen(false);
					if (id === "delete") props.onDelete();
				},
				anchor: React.createElement("span", {
					className: "cs-folder-menu" + (open ? " cs-folder-menu-on" : "")
				},
					React.createElement("button", {
						className: "cs-icon-btn",
						type: "button",
						"aria-label": "文件夹操作",
						onClick: function (event) {
							event.stopPropagation();
							setOpen(!open);
						}
					}, React.createElement(P.IconEllipsisOutline16, { size: 16 }))
				)
			});
		}

		function HangOntoMenu(props) {
			const compact = !!props.compact;
			const bound = props.bound || null;
			const openHook = React.useState(false);
			const open = openHook[0];
			const setOpen = openHook[1];
			useShellPulse();
			const sid = props.sessionId || liveSession.id;
			const cards = TASKS.filter(function (t) {
				if (t.archived) return false;
				if (bound && t.id === bound.id) return false;
				return true;
			});
			const items = [];
			if (bound) {
				items.push({ id: "_open", label: "查看任务卡" });
				items.push({ id: "_unbind", label: "取消关联" });
			} else {
				items.push({ id: "_new", label: "新任务" });
			}
			if (cards.length) {
				items.push({ type: "separator", id: "sep-cards" });
				for (let i = 0; i < cards.length; i++) {
					items.push({
						id: cards[i].id,
						label: bound ? ("替换为 " + cards[i].title) : cards[i].title
					});
				}
			} else if (!bound) {
				items.push({ type: "separator", id: "sep-empty" });
				items.push({ id: "_empty", label: "没有可挂的任务" });
			}
			return React.createElement(P.Menu, {
				open: open,
				onClose: function () { setOpen(false); },
				side: "bottom",
				align: "start",
				dense: true,
				portal: true,
				items: items,
				onSelect: function (id) {
					setOpen(false);
					if (id === "_empty" || !sid) return;
					if (id === "_open") {
						if (bound) selectTask(bound.id);
						return;
					}
					if (id === "_unbind") {
						if (bound) unbindSession(bound, sid);
						return;
					}
					if (id === "_new") {
						sidebarTabWant = "tasks";
						newDraftTask({ id: "inbox", title: "无标题" }, {
							sessionId: sid,
							title: liveSession.title || liveSessionTitle()
						});
						return;
					}
					const task = findTask(id);
					if (!task) return;
					if (bound) unbindSession(bound, sid);
					hangLiveOnTask(task, sid);
					sidebarTabWant = "tasks";
					selectTask(task.id);
				},
				anchor: compact
					? React.createElement("button", {
						className: "cs-header-chip",
						type: "button",
						title: bound ? bound.title : "关联任务",
						"aria-label": bound ? ("已关联 " + bound.title) : "关联任务",
						disabled: !sid,
						onClick: function (event) {
							event.stopPropagation();
							if (sid) setOpen(!open);
						}
					}, bound ? bound.title : "关联任务")
					: React.createElement(P.Button, {
						variant: "outline",
						size: "sm",
						type: "button",
						disabled: !liveSession.id,
						onClick: function () { if (liveSession.id) setOpen(!open); }
					}, "挂到已有任务")
			});
		}

		function AssociateTaskControl(props) {
			useShellPulse();
			const sessionId = props.sessionId || liveSession.id;
			if (!sessionId) return null;
			let bound = null;
			for (let i = 0; i < TASKS.length; i++) {
				ensureSessions(TASKS[i]);
				if (TASKS[i].sessionIds.indexOf(sessionId) >= 0) {
					bound = TASKS[i];
					break;
				}
			}
			return React.createElement(HangOntoMenu, {
				compact: true,
				sessionId: sessionId,
				bound: bound
			});
		}

		// 0.2.x opens a new session through the uiWorkspace service (it picks the
		// workspace and shows the empty composer); ctx.workspaces is the data
		// service and its startSession did nothing visible here.
		function deskStartSession(ctx, workspaceId) {
			const nav = typeof ctx.get === "function" ? ctx.get("uiWorkspace") : null;
			if (nav && typeof nav.startSession === "function") {
				nav.startSession(workspaceId);
				return;
			}
			if (ctx.workspaces && typeof ctx.workspaces.startSession === "function") ctx.workspaces.startSession(workspaceId);
		}
		const noSubscribe = function () { return function () {}; };
		const NO_PANELS = [];
		const noPanels = function () { return NO_PANELS; };
		const NewChatIcon = P.IconNewChatOutlineMedium || P.IconNewChatOutlineRegular || P.IconPlusOutline16;
		function CompanySidebar(props) {
			const collapsed = props.collapsed;
			const width = props.width;
			const renderSlot = props.renderSlot;
			const wide = !collapsed;

			const tabHook = React.useState("sessions");
			const tab = tabHook[0];
			const setTab = tabHook[1];
			const openCatsHook = React.useState({});
			const openCats = openCatsHook[0];
			const setOpenCats = openCatsHook[1];
			const addingHook = React.useState(false);
			const addingFolder = addingHook[0];
			const setAddingFolder = addingHook[1];
			const folderNameHook = React.useState("");
			const folderName = folderNameHook[0];
			const setFolderName = folderNameHook[1];
			const searchHook = React.useState(false);
			const searchOpen = searchHook[0];
			const setSearchOpen = searchHook[1];
			const queryHook = React.useState("");
			const query = queryHook[0];
			const setQuery = queryHook[1];
			const orderHook = React.useState("updated");
			const orderBy = orderHook[0];
			const setOrderBy = orderHook[1];
			const groupHook = React.useState("workspace");
			const groupBy = groupHook[0];
			const setGroupBy = groupHook[1];
			const renameHook = React.useState(null);
			const renameId = renameHook[0];
			const setRenameId = renameHook[1];
			const renameTextHook = React.useState("");
			const renameText = renameTextHook[0];
			const setRenameText = renameTextHook[1];
			const sessArchiveHook = React.useState(false);
			const sessArchive = sessArchiveHook[0];
			const setSessArchive = sessArchiveHook[1];
			const restoringHook = React.useState({});
			const restoring = restoringHook[0];
			const setRestoring = restoringHook[1];
			const restoredHook = React.useState({});
			const restored = restoredHook[0];
			const setRestored = restoredHook[1];
			const taskArchiveHook = React.useState(false);
			const taskArchive = taskArchiveHook[0];
			const setTaskArchive = taskArchiveHook[1];
			const selectedId = useSelectedId();
			useShellPulse();
			React.useEffect(function () {
				if (!sidebarTabWant) return;
				setTab(sidebarTabWant);
				sidebarTabWant = null;
			});
			const visibleTasks = visibleTaskList(query, orderBy, taskArchive);
			const categories = allCategories();
			const searching = !!String(query || "").trim();
			function toggleCat(id) {
				setOpenCats(function (prev) {
					const next = Object.assign({}, prev);
					if (next[id]) delete next[id];
					else next[id] = true;
					return next;
				});
			}
			function openCat(id) {
				setOpenCats(function (prev) {
					if (prev[id]) return prev;
					const next = Object.assign({}, prev);
					next[id] = true;
					return next;
				});
			}

			// Publish the live width so the third column docks against the real
			// edge of this column instead of a constant. `width` already is 56
			// when the frame collapses — do not invent a second number.
			React.useEffect(function () {
				document.documentElement.style.setProperty(SIDEBAR_VAR, (wide ? width : RAIL_W) + "px");
			}, [wide, width]);

			const toggleBtn = React.createElement(P.Tooltip, { label: wide ? "收起侧栏" : "展开侧栏", delayMs: 500 },
				React.createElement("button", {
					className: "cs-icon-btn",
					type: "button",
					"aria-label": wide ? "收起侧栏" : "展开侧栏",
					onClick: function () { flowSwap(function () { props.toggleSidebar(); }, "morph"); }
				}, React.createElement(P.IconPanelLeftOutline16, { size: 18 }))
			);
			const panels = React.useSyncExternalStore(props.panelStore ? props.panelStore.subscribe : noSubscribe, props.panelStore ? props.panelStore.getSnapshot : noPanels);
			const activePanel = React.useSyncExternalStore(
				props.panelInfo ? props.panelInfo.subscribe : noSubscribe,
				function () { return props.panelInfo ? props.panelInfo.getSnapshot().activePanelId : null; }
			);
			// Plugins can switch whole parts of the desk off, so only the admin gets
			// that entry, same as the models and version pages; the rest are everyone's.
			// 聊天 is not listed while it has its own column at the right edge.
			const chatDock = React.useSyncExternalStore(chatDockSubscribe, chatDocked);
			const shownPanels = panelsForDesk(shellRole, panels, chatDock);
			function openFreshSession() {
				if (props.selectPanel) props.selectPanel(null);
				selectTask(null);
				setSessArchive(false);
				setTaskArchive(false);
				setSearchOpen(false);
				setQuery("");
				setTab("sessions");
				if (collapsed) props.toggleSidebar();
				props.startSession();
			}
			const brandMark = React.createElement(P.Tooltip, { label: "新会话", delayMs: 500 },
				React.createElement("button", {
					className: "cs-side-brand",
					type: "button",
					"aria-label": "新会话",
					onClick: openFreshSession
				},
					safeSlot(function () {
						return renderSlot("sidebar.brand.mark", { wide: wide, size: wide ? 20 : 24 });
					}),
					wide
						? safeSlot(function () {
							return renderSlot("sidebar.brand.name", { wide: true });
						})
						: null
				)
			);

			function taskRow(t, extraClass) {
				return React.createElement("div", {
					key: t.id,
					className: "cs-row" + (selectedId === t.id ? " cs-row-on" : "") + (extraClass ? " " + extraClass : ""),
					onClick: function () { selectTask(t.id, { revealSession: true }); }
				},
					React.createElement("div", { className: "cs-row-t" },
						renameId === t.id
							? React.createElement("input", {
								className: "cs-search-input",
								value: renameText,
								autoFocus: true,
								onClick: function (event) { event.stopPropagation(); },
								onChange: function (event) { setRenameText(event.target.value); },
								onBlur: function () {
									const next = renameText.trim();
									if (next) persistTitle(t, next);
									setRenameId(null);
									pulse();
								},
								onKeyDown: function (event) {
									if (event.key === "Enter") event.currentTarget.blur();
									if (event.key === "Escape") {
										setRenameId(null);
										pulse();
									}
								}
							})
							: React.createElement("span", { className: "cs-row-t-name" }, t.title),
						statusDot(t.state),
						React.createElement("span", { className: "cs-row-menu" },
							React.createElement(TaskRowMenu, {
								task: t,
								onRename: function () {
									setRenameText(t.title);
									setRenameId(t.id);
								},
								onArchive: function () {
									if (t.archived && t.archive_locked) return;
									t.archived = !t.archived;
									if (selectedId === t.id) selectTask(null);
									else pulse();
									persistArchive(t, t.archived);
								}
							})
						)
					),
					React.createElement("div", { className: "cs-row-m" },
						/^t\d{10,}$/.test(String(t.id))
							? "新建中"
							: [
								t.state === "未通过" ? "被打回" : (t.state === "待提交" ? "进行中" : t.state),
								"负责 " + (displayName(personOf(t.to)) || t.to || "—"),
								cardTime(t.updated_at || t.created_at) || t.when || ""
							].filter(Boolean).join(" · ")
					)
				);
			}
			function commitFolder() {
				const folder = addCategory(folderName);
				setFolderName("");
				setAddingFolder(false);
				if (folder) openCat(folder.id);
			}
			let taskListBody;
			if (taskArchive) {
				taskListBody = visibleTasks.length
					? visibleTasks.map(function (t) { return taskRow(t); })
					: React.createElement("div", { className: "cs-empty" },
						searching ? "没有匹配的归档任务" : "暂无归档任务"
					);
			} else if (!searching && groupBy === "flat") {
				const live = inboxTasks();
				taskListBody = live.length
					? live.map(function (t) { return taskRow(t); })
					: React.createElement("div", { className: "cs-empty" },
						mailboxErr
							? ("工单未接通：" + mailboxErr)
							: (mailboxLive
								? "格子是空的。点 + 给自己下达；对话里说「做完了」不算验收。"
								: "暂无任务")
					);
			} else if (!searching) {
				taskListBody = [
					visibleTasks.length
						? React.createElement("div", { key: "loose" },
							visibleTasks.map(function (t) { return taskRow(t); })
						)
						: null,
					React.createElement("div", { key: "cats" },
						categories.map(function (cat) {
							const open = !!openCats[cat.id];
							const kids = tasksInCategory(cat.id);
							return React.createElement("div", { key: cat.id },
								React.createElement("div", { className: "cs-folder-row" },
									React.createElement("button", {
										type: "button",
										className: "cs-folder" + (open ? " cs-folder-open" : ""),
										"aria-expanded": open,
										onClick: function () { toggleCat(cat.id); }
									},
										React.createElement("span", { className: "cs-folder-name" }, cat.title)
									),
									React.createElement(CategoryMenu, {
										onDelete: function () {
											deleteCategory(cat.id);
											setOpenCats(function (prev) {
												if (!prev[cat.id]) return prev;
												const next = Object.assign({}, prev);
												delete next[cat.id];
												return next;
											});
										}
									})
								),
								open
									? (kids.length
										? kids.map(function (t) { return taskRow(t, "cs-row-nested"); })
										: React.createElement("div", { className: "cs-empty" }, "还没有任务"))
									: null
							);
						}),
						addingFolder
							? React.createElement("div", { key: "new-cat", style: { padding: "4px 10px" } },
								React.createElement("input", {
									className: "cs-search-input",
									value: folderName,
									placeholder: "文件夹名称",
									autoFocus: true,
									onChange: function (event) { setFolderName(event.target.value); },
									onKeyDown: function (event) {
										if (event.key === "Enter") commitFolder();
										if (event.key === "Escape") {
											setAddingFolder(false);
											setFolderName("");
										}
									},
									onBlur: function () {
										if (folderName.trim()) commitFolder();
										else setAddingFolder(false);
									}
								})
							)
							: null
					)
				];
			} else if (visibleTasks.length === 0) {
				taskListBody = React.createElement("div", { className: "cs-empty" }, "没有匹配的任务");
			} else {
				taskListBody = groupedTaskList(visibleTasks).map(function (group) {
					const title = String(group.title || "").trim();
					const hide = !title || title === "分类" || title === "任务卡" || title === "无标题";
					return React.createElement("div", { key: group.id },
						hide ? null : React.createElement("div", { className: "cs-group" }, title),
						group.tasks.map(function (t) { return taskRow(t); })
					);
				});
			}

			function archivedSessionRows() {
				const ws = workspaceListFn() || {};
				const ids = (ws.archivedSessionIds || []).filter(function (id) { return !restored[id]; });
				const snap = sessionListFn() || {};
				const byId = snap.byId || {};
				if (!ids.length) {
					return React.createElement("div", { className: "cs-empty" }, "暂无归档会话");
				}
				return ids.map(function (id) {
					const row = byId[id] || {};
					const title = row.displayTitle || row.title || String(id).slice(0, 12);
					const live = liveSession.id === id;
					return React.createElement("div", {
						key: id,
						className: "cs-row" + (live ? " cs-row-on" : ""),
						onClick: function () {
							try { openSessionFn(id); } catch (err) {}
						}
					},
						React.createElement("div", { className: "cs-row-t" },
							React.createElement("span", { className: "cs-row-t-name" }, title),
							React.createElement("button", {
								type: "button",
								className: "cs-restore",
								title: "放回会话列表",
								disabled: restoring[id] === true,
								onClick: function (event) {
									event.stopPropagation();
									const mark = function (v) { return function (prev) { const next = Object.assign({}, prev); next[id] = v; return next; }; };
									setRestoring(mark(true));
									Promise.resolve().then(function () { return unarchiveFn(id); }).then(function () {
										setRestored(mark(true));
									}).catch(function () {
										setRestoring(mark("failed"));
									});
								}
							}, restoring[id] === "failed" ? "没还原，再点一次" : "还原")
						),
						React.createElement("div", { className: "cs-row-m" }, id)
					);
				});
			}

			return React.createElement("div", {
				className: "cs-side" + (wide ? "" : " cs-side-rail"),
				"data-company-shell": "sidebar"
			},
				React.createElement(Style, null),

				React.createElement("div", { className: "cs-side-head" },
					wide ? brandMark : null,
					toggleBtn
				),

				// Wide: the logo itself opens a new session (brandMark), so no separate button.
				// Collapsed: no logo is shown, so the icon stays.
				wide ? null : React.createElement("div", { className: "cs-side-new" },
					React.createElement(P.Tooltip, { label: "新会话", delayMs: 500, disabled: wide },
						React.createElement("button", {
							type: "button",
							className: "cs-new",
							"aria-label": "新会话",
							onClick: openFreshSession
						},
							React.createElement(NewChatIcon, { size: wide ? 15 : 18 }),
							wide ? React.createElement("span", null, "新会话") : null
						)
					)
				),


				// company-look-today-v1 (the user, 2026-11-24: 左栏「会话 · 任务 · 定时任务 · 工件」, 设置收进「我」, ERP 和邮箱
				// 在中间): one list for the four; the sessions tree and the task list below stay as they were.
				React.createElement(TodayNav, {
					wide: wide,
					tab: tab,
					activePanel: activePanel,
					panels: shownPanels,
					renderSlot: renderSlot,
					onTab: function (id) {
						flowSwap(function () {
							if (props.selectPanel) props.selectPanel(null);
							if (id === "tasks") closeDetailsQuiet();
							setTab(id);
							if (collapsed) props.toggleSidebar();
						});
					},
					onPanel: function (id, on) { flowSwap(function () { props.selectPanel(on ? null : id); }); }
				}),

				wide
					? React.createElement("div", { className: "cs-region" },
					// Tab one is the shipped workspace browser, rendered through the
					// slot we re-declared. We did not rebuild the workspace tree.
					React.createElement("div", {
						className: "cs-pane cs-pane-sess" + (wide && tab !== "sessions" ? " cs-pane-off" : "")
					},
						wide
							? React.createElement("div", {
								className: sessArchive ? "cs-secthead cs-secthead-end" : "cs-sess-archive"
							},
								React.createElement(ArchiveToggle, {
									open: sessArchive,
									onToggle: function () { setSessArchive(!sessArchive); }
								})
							)
							: null,
						sessArchive
							? React.createElement("div", { className: "cs-list" }, archivedSessionRows())
							: safeSlot(function () {
								return renderSlot("sidebar.workspaces", {
									wide: wide,
									expandSidebar: function () { if (collapsed) props.toggleSidebar(); }
								});
							})
					),

					wide
						? React.createElement("div", {
							className: "cs-pane" + (tab !== "tasks" ? " cs-pane-off" : "")
						},
							React.createElement("div", { className: "cs-secthead" },
								searchOpen || taskArchive ? null : React.createElement(P.Tooltip, {
									label: "NEW",
									delayMs: 500
								},
									React.createElement("button", {
										className: "cs-icon-btn",
										type: "button",
										"aria-label": "NEW",
										onClick: function () {
											newDraftTask({ id: "inbox", title: "无标题" });
										}
									}, React.createElement(P.IconPlusOutline16, { size: 16 }))
								),
								React.createElement("div", {
									className: "cs-search" + (searchOpen ? " cs-search-open" : "")
								},
									React.createElement(P.Tooltip, {
										label: "搜索任务",
										delayMs: 500,
										disabled: searchOpen
									},
										React.createElement("button", {
											className: "cs-icon-btn",
											type: "button",
											"aria-label": "搜索任务",
											"aria-expanded": searchOpen,
											onClick: function () { setSearchOpen(true); }
										}, React.createElement(P.IconSearchOutline16, { size: searchOpen ? 11 : 16 }))
									),
									searchOpen
										? React.createElement("input", {
											className: "cs-search-input",
											type: "text",
											placeholder: "搜索任务…",
											value: query,
											autoFocus: true,
											onChange: function (event) { setQuery(event.target.value); },
											onKeyDown: function (event) {
												if (event.key !== "Escape") return;
												setQuery("");
												setSearchOpen(false);
											}
										})
										: null,
									searchOpen
										? React.createElement("button", {
											className: "cs-icon-btn",
											type: "button",
											"aria-label": "清除搜索",
											onClick: function () {
												setQuery("");
												setSearchOpen(false);
											}
										}, React.createElement(P.IconCloseFill14, { size: 12 }))
										: null
								),
								searchOpen || taskArchive ? null : React.createElement(TaskViewMenu, {
									groupBy: groupBy,
									orderBy: orderBy,
									onGroup: setGroupBy,
									onOrder: setOrderBy,
									onAddCat: function () { setAddingFolder(true); }
								}),
								React.createElement(ArchiveToggle, {
									open: taskArchive,
									onToggle: function () { setTaskArchive(!taskArchive); }
								})
							),
							React.createElement("div", { className: "cs-list" }, taskListBody)
						)
						: null
				)
				: null,

				React.createElement("div", { className: "cs-foot" },
					// The footer slot carries other plugins' style sheets (hide-bottom-panel): always drawn.
					safeSlot(function () {
						return renderSlot("sidebar.footer.action", { wide: wide });
					}),
					React.createElement(MeMenu, { wide: wide, renderSlot: renderSlot, panels: panels, selectPanel: props.selectPanel })
				)
			);
		}

		// ---- company-look-today-v1: the left column's list, the 「我」 menu, the middle's switch, 今天 ----------------
		function lookIcon(paths, size) {
			return React.createElement("svg", { width: size || 18, height: size || 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
				strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" },
				paths.map(function (d, i) { return React.createElement("path", { key: i, d: d }); }));
		}
		const LOOK_ICONS = {
			sessions: ["M12 3.5l1.9 4.6 4.6 1.9-4.6 1.9L12 16.5l-1.9-4.6L5.5 10l4.6-1.9z"],
			tasks: ["M8 4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z", "M8.5 12l2.5 2.5 4.5-5"],
			today: ["M12 3v2M12 19v2M5 12H3M21 12h-2M6.3 6.3L4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4", "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z"],
			chat: ["M4 5.5h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4.5 3.5V16.5H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z"],
			plugin: ["M9 4.5h3.5v2a1.5 1.5 0 0 0 3 0v-2H19v4h-2a1.5 1.5 0 0 0 0 3h2v4.5h-4.5v-2a1.5 1.5 0 0 0-3 0v2H5V11h2a1.5 1.5 0 0 0 0-3H5V4.5z"],
			logout: ["M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3", "M10 16l-4-4 4-4M6 12h10"],
			phone: ["M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3z", "M11 18h2"]
		};
		// company-phone-bind-v1: 「绑定手机 App」 — this company's code for the phone app's 「扫码绑定」 (one app, several
		// companies, each in a cell of its own). The desk shows it only when the server's root is this desk's own root
		// (index.js phoneBindForDesk); otherwise it says why and shows nothing to scan.
		function PhoneBindSheet(props) {
			const el = React.createElement;
			const stateHook = React.useState(null);
			const got = stateHook[0];
			React.useEffect(function () {
				let live = true;
				fetch("/company/phone-bind", { credentials: "same-origin", cache: "no-store" })
					.then(function (r) { return r.json(); })
					.catch(function () { return { ok: false, hint: "公司服务器没连上，请稍后再试。" }; })
					.then(function (j) { if (live) stateHook[1](j || { ok: false }); });
				return function () { live = false; };
			}, []);
			const body = !got
				? el("p", { style: { margin: "28px 0", textAlign: "center", color: "var(--look-ink2)" } }, "正在取绑定码…")
				: !got.ok
					? el("p", { style: { margin: "24px 4px", lineHeight: 1.6, color: "#e5484d" } }, String(got.hint || "绑定码没取到，请稍后再试。"))
					: el("div", { style: { display: "flex", flexDirection: "column", alignItems: "center", gap: "12px", padding: "6px 4px 4px" } },
						el("img", { src: got.svg, alt: "手机绑定二维码", width: 248, height: 248, style: { borderRadius: "14px", background: "#fff", padding: "6px" } }),
						el("b", { style: { fontSize: "15px" } }, got.name || "本公司"),
						el("p", { style: { margin: 0, lineHeight: 1.6, fontSize: "13px", color: "var(--look-ink2)" } },
							"打开手机上的 TDH App，点「扫码绑定公司」（已绑过别的公司：设置 → 公司 → 添加公司），扫这个码。手机会核对公司证书，对不上就不绑。绑好后用你在本公司的手机号登录；不同公司的账号各自登录、互不相通。"));
			return ReactDOM.createPortal(el("div", { className: "cs-fwd-mask", onMouseDown: function (e) { if (e.target === e.currentTarget) props.onClose(); } },
				el("div", { className: "cs-fwd", role: "dialog", "aria-label": "绑定手机 App", style: { padding: "0 18px 18px" } },
					el("div", { className: "cs-fwd-head" },
						el("b", null, "绑定手机 App"),
						el("button", { type: "button", className: "cs-fwd-x", "aria-label": "关闭", onClick: props.onClose },
							el("svg", { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round" }, el("path", { d: "M6 6l12 12M18 6L6 18" })))),
					body)), document.body);
		}
		// The list's two own rows and the two panels kept here (定时任务, 工件); ERP and 邮箱 moved to the middle's
		// switch, 插件 into 「我」, 聊天 has its column.
		const LOOK_RAIL_PANELS = { schedules: "定时任务", artifacts: "工件", "artifact": "工件" };
		function lookRailPanels(panels) {
			return (panels || []).filter(function (p) {
				return p && (LOOK_RAIL_PANELS[p.id] || /artifact/i.test(String(p.id)) || /artifact/i.test(String(p.label)));
			}).map(function (p) {
				return { id: p.id, label: LOOK_RAIL_PANELS[p.id] || (/artifact/i.test(String(p.id) + String(p.label)) ? "工件" : p.label) };
			});
		}
		// company-flow-motion-v1 (the user, 2026-11-24, a clip of a glass dashboard: 「所有动画展开等等一切都是这样流式非线性
		// 动画」): a switch is a View Transition — the region that changes blurs out and the new one comes into focus (CSS
		// below names the regions: the left card, the middle, the chat column; the rest stands still). React renders inside
		// the transition (flushSync) so the browser has both pictures. No View Transitions (older WebKit), reduced motion,
		// or one already running: the switch happens at once.
		let flowBusy = false;
		function flowSwap(fn, mode) {
			const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
			if (flowBusy || reduce || typeof document.startViewTransition !== "function" || document.visibilityState !== "visible") { fn(); return; }
			flowBusy = true;
			// The switch must happen even when the engine skips the transition without calling back (a hidden page).
			let ran = false;
			const run = function () { if (ran) return; ran = true; try { ReactDOM.flushSync(fn); } catch (err) { fn(); } };
			setTimeout(function () { if (!ran) { run(); flowBusy = false; } }, 400);
			// "morph": a size change (the left column folding) — the regions slide to their new size on the same curve and
			// crossfade, no blur.
			const root = document.documentElement;
			if (mode === "morph") root.classList.add("cs-vt-morph");
			root.classList.add("cs-vt-on");
			try {
				const vt = document.startViewTransition(run);
				const done = function () { flowBusy = false; root.classList.remove("cs-vt-morph"); root.classList.remove("cs-vt-on"); };
				if (vt && vt.finished && typeof vt.finished.then === "function") vt.finished.then(done, done); else done();
			} catch (err) { flowBusy = false; root.classList.remove("cs-vt-on"); fn(); }
		}
		function TodayNav(props) {
			const wide = props.wide;
			const box = React.useRef(null);
			const pill = React.useRef(null);
			const items = [{ id: "sessions", label: "会话", icon: "sessions" }, { id: "tasks", label: "任务", icon: "tasks", count: lookOpenTasks().length }]
				.concat(lookRailPanels(props.panels).map(function (p) { return { id: p.id, label: p.label, panel: true }; }));
			const onId = props.activePanel && items.some(function (i) { return i.panel && i.id === props.activePanel; })
				? props.activePanel : (props.activePanel ? "" : props.tab);
			// The selection is one glass pill that slides to the chosen row (stretching over the way, then settling).
			React.useLayoutEffect(function () {
				const nav = box.current;
				const pl = pill.current;
				if (!nav || !pl) return;
				const row = nav.querySelector('[data-look-id="' + onId + '"]');
				if (!row) { pl.style.opacity = "0"; return; }
				const prevTop = parseFloat(pl.dataset.top || "NaN");
				const top = row.offsetTop;
				pl.style.opacity = "1";
				pl.style.left = row.offsetLeft + "px";
				pl.style.width = row.offsetWidth + "px";
				if (!isNaN(prevTop) && prevTop !== top) {
					const lo = Math.min(prevTop, top);
					const hi = Math.max(prevTop, top) + row.offsetHeight;
					pl.style.transition = "top .18s ease-out, height .18s ease-out";
					pl.style.top = lo + "px";
					pl.style.height = (hi - lo) + "px";
					const timer = setTimeout(function () {
						pl.style.transition = "";
						pl.style.top = top + "px";
						pl.style.height = row.offsetHeight + "px";
					}, 170);
					pl.dataset.top = String(top);
					return function () { clearTimeout(timer); };
				}
				pl.style.top = top + "px";
				pl.style.height = row.offsetHeight + "px";
				pl.dataset.top = String(top);
				return undefined;
			});
			// Folded: the icons grow near the pointer (a bell curve over about two rows).
			function onMove(ev) {
				if (wide || !box.current) return;
				const r = box.current.getBoundingClientRect();
				[].forEach.call(box.current.querySelectorAll(".cs-look-row"), function (el) {
					const d = (ev.clientY - r.top - el.offsetTop - el.offsetHeight / 2) / 44;
					el.style.transform = "scale(" + (1 + 0.3 * Math.exp(-d * d * 1.3)).toFixed(3) + ")";
				});
			}
			function onLeave() {
				if (!box.current) return;
				[].forEach.call(box.current.querySelectorAll(".cs-look-row"), function (el) { el.style.transform = ""; });
			}
			return React.createElement("nav", { className: "cs-look-nav" + (wide ? "" : " is-rail"), "aria-label": "导航", ref: box, onMouseMove: onMove, onMouseLeave: onLeave },
				React.createElement("span", { className: "cs-look-pill", ref: pill, "aria-hidden": "true" }),
				items.map(function (item) {
					const on = item.id === onId;
					const glyph = item.panel
						? safeSlot(function () { return props.renderSlot("sidebar.panellist", { size: 18, active: on }, { only: item.id }); })
						: lookIcon(LOOK_ICONS[item.icon], 18);
					return React.createElement(P.Tooltip, { key: item.id, label: item.label, delayMs: 300, disabled: wide },
						React.createElement("button", {
							type: "button",
							className: "cs-look-row" + (on ? " is-on" : ""),
							"data-look-id": item.id,
							"aria-label": item.label,
							"aria-current": on ? "page" : undefined,
							onClick: function () { if (item.panel) props.onPanel(item.id, on); else props.onTab(item.id); }
						},
							React.createElement("span", { className: "cs-look-glyph" }, glyph),
							wide ? React.createElement("span", { className: "cs-look-label" }, item.label) : null,
							item.count ? React.createElement("span", { className: wide ? "cs-look-count" : "cs-look-dot" }, wide ? String(item.count) : "") : null
						));
				}));
		}
		function lookOpenTasks() {
			return inboxTasks().filter(function (t) { return t && !isDraft(t) && t.state !== "已通过" && t.state !== "已作废"; });
		}
		// 「我」: who is signed in here; 设置 (the kernel's own entry), 插件 for an admin, 退出登录.
		function MeMenu(props) {
			const openHook = React.useState(false);
			const open = openHook[0];
			const box = React.useRef(null);
			const menu = React.useRef(null);
			const atHook = React.useState(null);
			const bindHook = React.useState(false);
			React.useEffect(function () {
				if (!open) return undefined;
				function away(ev) {
					if (box.current && box.current.contains(ev.target)) return;
					if (menu.current && menu.current.contains(ev.target)) return;
					openHook[1](false);
				}
				document.addEventListener("mousedown", away, true);
				return function () { document.removeEventListener("mousedown", away, true); };
			}, [open]);
			const me = deskSelf() || {};
			const name = String(me.name || deskLogin() || "我");
			const role = shellRole === "admin" ? "管理员" : shellRole === "director" ? "总监" : "员工";
			// company-hide-models-v1: 插件 names the kernel's parts (grok-fast-mode, company-grok-media…): nobody's menu.
			const hasPlugins = false;
			// The rail is a glass card (backdrop-filter, overflow hidden), so the menu is put on the body
			// and placed from the button: above it when the rail is open, beside it when folded.
			function toggle(ev) {
				if (open) { openHook[1](false); return; }
				const r = ev.currentTarget.getBoundingClientRect();
				atHook[1](props.wide
					? { left: Math.round(r.left), bottom: Math.round(window.innerHeight - r.top + 8), origin: "16px 100%" }
					: { left: Math.round(r.right + 12), bottom: Math.round(window.innerHeight - r.bottom), origin: "0 100%" });
				openHook[1](true);
			}
			function logout() {
				openHook[1](false);
				fetch("/company/logout", { method: "POST", credentials: "same-origin" }).catch(function () {});
			}
			return React.createElement("div", { className: "cs-me" + (props.wide ? "" : " is-rail"), ref: box },
				// Always mounted: the settings dialog lives inside the kernel's 设置 button, and unmounting
				// the menu would close the dialog the moment it opens.
				ReactDOM.createPortal(React.createElement("div", {
					className: "cs-me-menu" + (open ? " is-open" : ""), role: "menu", ref: menu, "aria-hidden": !open,
					style: atHook[0] ? { left: atHook[0].left + "px", bottom: atHook[0].bottom + "px", transformOrigin: atHook[0].origin } : { left: "12px", bottom: "64px" }
				},
					React.createElement("div", { className: "cs-me-head" },
						React.createElement("span", { className: "cs-me-pic" }, name.slice(0, 1)),
						React.createElement("span", null, React.createElement("b", null, name), React.createElement("small", null, (deskLogin() || "") + " · " + role))),
					React.createElement("div", { className: "cs-me-item cs-me-settings", onClick: function () { setTimeout(function () { openHook[1](false); }, 0); } },
						safeSlot(function () { return props.renderSlot("sidebar.settings", { wide: true }); })),
					hasPlugins ? React.createElement("button", { type: "button", className: "cs-me-item", onClick: function () { openHook[1](false); props.selectPanel("plugins"); } },
						lookIcon(LOOK_ICONS.plugin, 17), React.createElement("span", null, "插件")) : null,
					React.createElement("button", { type: "button", className: "cs-me-item", onClick: function () { openHook[1](false); bindHook[1](true); } },
						lookIcon(LOOK_ICONS.phone, 17), React.createElement("span", null, "绑定手机 App")),
					React.createElement("div", { className: "cs-me-line" }),
					React.createElement("button", { type: "button", className: "cs-me-item is-danger", onClick: logout },
						lookIcon(LOOK_ICONS.logout, 17), React.createElement("span", null, "退出登录"))
				), document.body),
				bindHook[0] ? React.createElement(PhoneBindSheet, { onClose: function () { bindHook[1](false); } }) : null,
				React.createElement("button", { type: "button", className: "cs-me-btn", "aria-label": "我的设置", "aria-expanded": open, onClick: toggle },
					React.createElement("span", { className: "cs-me-pic" }, name.slice(0, 1)),
					props.wide ? React.createElement("span", { className: "cs-me-name" }, name, React.createElement("small", null, role)) : null));
		}
		// The middle's switch: 助手 (the conversation), ERP, 邮箱; another panel open (工件, 定时任务, 插件) shows as a fourth.
		function MidSwitch(props) {
			const active = React.useSyncExternalStore(
				props.panelInfo ? props.panelInfo.subscribe : noSubscribe,
				function () { return props.panelInfo ? props.panelInfo.getSnapshot().activePanelId : null; }
			);
			const posHook = React.useState(null);
			const box = React.useRef(null);
			const thumb = React.useRef(null);
			React.useEffect(function () {
				let raf = 0;
				function place() {
					const col = document.querySelector('[class*="_centerCol"]');
					if (!col) { posHook[1](null); return; }
					const r = col.getBoundingClientRect();
					posHook[1](function (prev) {
						const next = Math.round(r.left + r.width / 2);
						return prev === next ? prev : next;
					});
				}
				place();
				const ro = typeof ResizeObserver === "function" ? new ResizeObserver(function () { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); }) : null;
				const col = document.querySelector('[class*="_centerCol"]');
				if (ro && col) ro.observe(col);
				window.addEventListener("resize", place);
				const tick = setInterval(place, 1500);
				return function () { if (ro) ro.disconnect(); window.removeEventListener("resize", place); clearInterval(tick); };
			}, []);
			// company-workbench-v1: where the site lists workbench (runtime\brand\tabs.txt), the ERP seat is the 工作台 (its tab's
			// name from the site's workbench.json) and ERPNext's own pages are reached from its 设置; cases is the 案例 tab.
			const siteHas = function (x) { return !x.site || (SITE_TABS === "*" ? x.site !== "workbench" && x.site !== "cases" : SITE_TABS.split(",").indexOf(x.site) >= 0); };
			const wbOn = siteHas({ site: "workbench" });
			const tabs = [{ id: null, label: "助手", icon: LOOK_ICONS.sessions }, { id: ERP_PANEL, label: wbOn ? "ERPNext" : "ERP", site: "erp" },
				{ id: WB_PANEL, label: wbTabLabel("tab"), site: "workbench" }, { id: MAIL_PANEL, label: "邮箱", site: "mail" },
				{ id: LIB_PANEL, label: "素材库", site: "library" }, { id: CASE_PANEL, label: wbTabLabel("cases"), site: "cases" }].filter(siteHas);
			if (active && !tabs.some(function (x) { return x.id === active; }) && active !== CHAT_PANEL) {
				tabs.push({ id: active, label: active === ERP_PANEL ? "ERPNext" : LOOK_RAIL_PANELS[active] || (/artifact/i.test(String(active)) ? "工件" : active === "plugins" ? "插件" : "面板"), extra: true });
			}
			const onIndex = Math.max(0, tabs.findIndex(function (x) { return x.id === active; }));
			React.useLayoutEffect(function () {
				const b = box.current;
				const th = thumb.current;
				if (!b || !th) return undefined;
				const el = b.querySelectorAll(".cs-mid-tab")[onIndex];
				if (!el) return undefined;
				const prevL = parseFloat(th.dataset.l || "NaN");
				const prevW = parseFloat(th.dataset.w || "NaN");
				const l = el.offsetLeft;
				const w = el.offsetWidth;
				th.dataset.l = String(l);
				th.dataset.w = String(w);
				if (!isNaN(prevL) && prevL !== l) {
					const lo = Math.min(prevL, l);
					const hi = Math.max(prevL + prevW, l + w);
					th.style.transition = "left .18s ease-out, width .18s ease-out";
					th.style.left = lo + "px";
					th.style.width = (hi - lo) + "px";
					const timer = setTimeout(function () { th.style.transition = ""; th.style.left = l + "px"; th.style.width = w + "px"; }, 170);
					return function () { clearTimeout(timer); };
				}
				th.style.left = l + "px";
				th.style.width = w + "px";
				return undefined;
			});
			function onMove(ev) {
				if (!box.current) return;
				[].forEach.call(box.current.querySelectorAll(".cs-mid-tab"), function (el) {
					const r = el.getBoundingClientRect();
					const d = (ev.clientX - (r.left + r.width / 2)) / 70;
					el.style.transform = "scale(" + (1 + 0.14 * Math.exp(-d * d * 1.4)).toFixed(3) + ")";
				});
			}
			function onLeave() {
				if (box.current) [].forEach.call(box.current.querySelectorAll(".cs-mid-tab"), function (el) { el.style.transform = ""; });
			}
			if (posHook[0] == null) return null;
			// On the body: the kernel's title row stacks above the overlay slot and would take the clicks.
			return ReactDOM.createPortal(React.createElement("div", { className: "cs-mid-switch", ref: box, style: { left: posHook[0] + "px" }, role: "tablist", onMouseMove: onMove, onMouseLeave: onLeave },
				React.createElement("span", { className: "cs-mid-thumb", ref: thumb, "aria-hidden": "true" }),
				tabs.map(function (x, i) {
					return React.createElement("button", {
						key: String(x.id),
						type: "button",
						role: "tab",
						"aria-selected": i === onIndex,
						className: "cs-mid-tab" + (i === onIndex ? " is-on" : ""),
						onClick: function () { if (props.selectPanel && i !== onIndex) flowSwap(function () { props.selectPanel(x.id); }); }
					}, x.label);
				})), document.body);
		}
		// company-look-today-v1 (the user, 2026-11-24: 「之前放展开折叠的位置，换成切换白天和晚上的按钮」): one round glass button at the
		// middle column's top right; it flips the kernel's own theme preference (ui-theme, theme.setTheme), so 设置 → 外观
		// shows the same choice.
		// The lava lamp (正在思考, an artifact opening): one SVG, 34 × 20, three drops on their own paths through a goo
		// filter of its own (an id per lamp). SMIL moves them; nothing in it is an HTML box (see .cs-lava).
		let lavaSeq = 0;
		function lavaNode() {
			const ns = "http://www.w3.org/2000/svg";
			const id = "cs-goo-" + (++lavaSeq);
			const svg = document.createElementNS(ns, "svg");
			svg.setAttribute("class", "cs-lava");
			svg.setAttribute("viewBox", "0 0 34 20");
			svg.setAttribute("aria-hidden", "true");
			const el = function (parent, name, attrs) {
				const n = document.createElementNS(ns, name);
				Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
				parent.appendChild(n);
				return n;
			};
			const f = el(el(svg, "defs", {}), "filter", { id: id, x: "-40%", y: "-80%", width: "180%", height: "260%" });
			el(f, "feGaussianBlur", { "in": "SourceGraphic", stdDeviation: "2.6", result: "b" });
			el(f, "feColorMatrix", { "in": "b", values: "1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -8" });
			const g = el(svg, "g", { filter: "url(#" + id + ")" });
			const still = (function () { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (err) { return false; } })();
			[
				{ c: "d1", cx: "6.5;26.5;6.5", cy: "7.5;11.5;7.5", r: "5.5", dur: "4.6s" },
				{ c: "d2", cx: "29;7;29", cy: "13;7;13", r: "4", dur: "6.2s" },
				{ c: "d3", cx: "15.5;27.5;15.5", cy: "5;14;5", r: "4.2;2.8;4.2", dur: "3.4s" }
			].forEach(function (d) {
				const first = function (v) { return v.split(";")[0]; };
				const c = el(g, "circle", { "class": d.c, cx: first(d.cx), cy: first(d.cy), r: first(d.r) });
				if (still) return;
				["cx", "cy", "r"].forEach(function (k) {
					if (d[k].indexOf(";") < 0) return;
					el(c, "animate", { attributeName: k, values: d[k], dur: d.dur, calcMode: "spline", keyTimes: "0;.5;1",
						keySplines: ".42 0 .58 1;.42 0 .58 1", repeatCount: "indefinite" });
				});
			});
			return svg;
		}
		function bodyDark() { try { return !!(document.body && document.body.hasAttribute("data-ds-dark-theme")); } catch (err) { return false; } }
		function subscribeBodyDark(fn) {
			if (typeof MutationObserver === "undefined" || !document.body) return function () {};
			const mo = new MutationObserver(fn);
			mo.observe(document.body, { attributes: true, attributeFilter: ["data-ds-dark-theme"] });
			return function () { mo.disconnect(); };
		}
		function ThemeToggle(props) {
			const dark = React.useSyncExternalStore(subscribeBodyDark, bodyDark);
			const posHook = React.useState(null);
			React.useEffect(function () {
				function place() {
					const col = document.querySelector('[class*="_centerCol"]');
					if (!col) { posHook[1](null); return; }
					const r = col.getBoundingClientRect();
					const next = Math.round(r.right - 52);
					posHook[1](function (prev) { return prev === next ? prev : next; });
				}
				place();
				const col = document.querySelector('[class*="_centerCol"]');
				const ro = typeof ResizeObserver === "function" && col ? new ResizeObserver(place) : null;
				if (ro) ro.observe(col);
				window.addEventListener("resize", place);
				const tick = setInterval(place, 1500);
				return function () { if (ro) ro.disconnect(); window.removeEventListener("resize", place); clearInterval(tick); };
			}, []);
			if (posHook[0] == null || !props.theme || typeof props.theme.setTheme !== "function") return null;
			const sun = ["M12 4V2.5", "M12 21.5V20", "M4 12H2.5", "M21.5 12H20", "M6.3 6.3 5.2 5.2", "M18.8 18.8l-1.1-1.1", "M6.3 17.7l-1.1 1.1", "M18.8 5.2l-1.1 1.1"];
			const icon = dark
				? React.createElement("svg", { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" },
					React.createElement("path", { d: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" }))
				: React.createElement("svg", { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" },
					React.createElement("circle", { cx: 12, cy: 12, r: 4.2 }),
					sun.map(function (d, i) { return React.createElement("path", { key: i, d: d }); }));
			return ReactDOM.createPortal(React.createElement("button", {
				type: "button",
				className: "cs-theme-btn" + (dark ? " is-dark" : ""),
				style: { left: posHook[0] + "px" },
				"aria-label": dark ? "切换到白天" : "切换到夜间",
				title: dark ? "白天" : "夜间",
				onClick: function () { flowSwap(function () { try { props.theme.setTheme(dark ? "light" : "dark"); } catch (err) {} }); }
			}, icon), document.body);
		}
		// company-opencli-local-v1 (the user, 2026-12-02: 「给TDH一个功能 教每一个用户安装openCLI」): 连接浏览器. The assistant
		// uses the person's own Chrome (signed in to their sites) through OpenCLI; putting its extension into that Chrome
		// is the one step each person does. The card asks this computer how it stands — the desk's own route, or on a desk
		// the company server runs, this computer's relay (same address: /company/opencli/local) — shows the steps until
		// it is connected, then a quiet line. Checked when 今天 opens, when the window comes back, and on 重新检查.
		let browserSeen = { at: 0, st: null };
		// company-opencli-once-v1 (the user, 2026-12-03: 「opencli一个账号一台电脑能不能不要反复提示」): the computer keeps
		// whether this account was connected on it (opencli-local.js, ~/TDH浏览器扩展/.connected.json) and says so as
		// `known`; once known, a lost connection is one quiet line 「浏览器暂时没连上 · 重试」, retried by itself a few
		// times. The page keeps the same fact too, for when the computer cannot be asked at all.
		const BROWSER_RETRY_MS = [10000, 30000, 60000, 120000, 300000];
		let browserRetry = { n: 0, failed: false };
		function browserKnownKey() { return "tdh.browser.known." + (deskLogin() || "-"); }
		function browserKnownHere() { try { return window.localStorage.getItem(browserKnownKey()) === "1"; } catch (err) { return false; } }
		function browserKnownKeep() { try { window.localStorage.setItem(browserKnownKey(), "1"); } catch (err) {} }
		function browserAsk(op) {
			return fetch("/company/opencli/local", { method: "POST", headers: { "Content-Type": "application/json", "X-TDH-Local": "1" }, body: JSON.stringify({ op: op, account: deskLogin() }) })
				.then(function (r) { return r.ok ? r.json() : { ok: false, state: "error" }; }, function () { return { ok: false, state: "error" }; });
		}
		// company-opencli-silent-v1 (the user, 2026-12-03: 「又在提醒 浏览器没连上！」): a computer connected before says
		// nothing while Chrome is closed or the extension is not connected — that is how it is most of the day; it keeps
		// asking by itself in the background (BROWSER_RETRY_MS). It speaks when the browser is wanted: 「搜一批」 checks
		// first, and if it is not connected, one toast with 「重试」 (reconnect: opens Chrome in the background, connects).
		function browserNeeded() {
			if (PHONE) return Promise.resolve(null);
			return browserAsk("status").then(function (j) {
				browserSeen = { at: Date.now(), st: j };
				if (!j || j.state === "connected" || j.state === "relay-old" || j.state === "no-opencli") return j;
				browserMissToast(j);
				return j;
			});
		}
		function browserMissToast(j) {
			try {
				const old = document.querySelector(".cs-toast.is-browser");
				if (old) old.remove();
				const el = document.createElement("div");
				el.className = "cs-toast is-browser";
				el.setAttribute("role", "status");
				const say = j && j.state === "extension-outdated" ? "浏览器扩展有新版：到 chrome://extensions 点 OpenCLI 的刷新按钮"
					: j && j.state === "chrome-closed" ? "要用浏览器，但 Chrome 没开着"
						: "要用浏览器，但还没连上";
				el.appendChild(document.createTextNode(say + " "));
				let gone = 0;
				const out = function () { if (gone) return; gone = 1; el.classList.add("is-out"); setTimeout(function () { el.remove(); }, 320); };
				if (!(j && j.state === "extension-outdated")) {
					const b = document.createElement("button");
					b.type = "button";
					b.className = "cs-toast-act";
					b.textContent = "重试";
					b.onclick = function () {
						b.disabled = true;
						b.textContent = "正在重连…";
						browserAsk("reconnect").then(function (x) {
							browserSeen = { at: Date.now(), st: x };
							out();
							if (x && x.state === "connected") { browserRetry = { n: 0, failed: false }; csToast("浏览器连上了"); return; }
							if (x && x.state === "chrome-closed") { csToast("Chrome 没打开，打开 Chrome 后会自动连上"); return; }
							csToast(x && x.chromeStarted ? "已打开 Chrome，扩展还没连上：到 chrome://extensions 看看 OpenCLI 开关是不是开着" : "还没连上：到 chrome://extensions 看看 OpenCLI 开关是不是开着，点一下它的刷新按钮");
						});
					};
					el.appendChild(b);
				}
				document.body.appendChild(el);
				setTimeout(out, 9000);
			} catch (err) {}
		}
		function copyText(text) {
			try { if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return copyTextOld(text); }); } catch (err) {}
			return Promise.resolve(copyTextOld(text));
		}
		function copyTextOld(text) {
			try {
				const ta = document.createElement("textarea");
				ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
				document.body.appendChild(ta); ta.select();
				const ok = document.execCommand("copy");
				ta.remove();
				return ok;
			} catch (err) { return false; }
		}
		// company-chrome-only-v1 (the user, 2026-12-02: 「链接默认打开chrome浏览器」「如果要让我查看 就默认让我打开chrome」): the
		// desk's sidebar browser is off (overlay ui-sidebar-browser), so a web link goes to window.open; that opens in Chrome
		// on this computer (the desk's own route, or this computer's relay on a desk the server runs). When that cannot be
		// done (an older relay, no route) the link opens the way it did before.
		function installChromeLinks() {
			if (PHONE || window.__tdhChromeLinks) return;
			window.__tdhChromeLinks = true;
			const orig = window.open;
			window.open = function (url, target, features) {
				let u = "";
				try { u = new URL(String(url == null ? "" : url), location.href).href; } catch (err) { u = ""; }
				if (!/^https?:\/\//i.test(u) || u.indexOf(location.origin + "/") === 0) return orig.apply(window, arguments);
				fetch("/company/open-url", { method: "POST", headers: { "Content-Type": "application/json", "X-TDH-Local": "1" }, body: JSON.stringify({ url: u }) })
					.then(function (r) { return r.ok ? r.json() : null; }, function () { return null; })
					.then(function (j) {
						if (!j || !j.ok) { orig.call(window, u, target, features); return; }
						if (!j.chrome) csToast("这台电脑还没有 Chrome，先用默认浏览器打开了；正在为你安装 Chrome，见「今天」");
					});
				return null;
			};
		}
		function BrowserCard() {
			const stHook = React.useState(browserSeen.st);
			const busyHook = React.useState(false);
			const stepsHook = React.useState(false);
			const st = stHook[0];
			const check = React.useCallback(function (op) {
				busyHook[1](true);
				return browserAsk(op || "status").then(function (j) {
					if (j && (j.known || j.state === "connected" || j.state === "extension-outdated")) browserKnownKeep();
					if (j && j.state === "connected") browserRetry = { n: 0, failed: false };
					browserSeen = { at: Date.now(), st: j }; stHook[1](j); busyHook[1](false); return j;
				});
			}, []);
			React.useEffect(function () {
				if (!browserSeen.st || Date.now() - browserSeen.at > 5 * 60 * 1000) check();
				function back() { if (document.visibilityState === "visible" && !(browserSeen.st && browserSeen.st.state === "connected")) check(); }
				document.addEventListener("visibilitychange", back);
				return function () { document.removeEventListener("visibilitychange", back); };
			}, []);
			React.useEffect(function () {
				if (!(st && st.chrome === false && st.chromeInstall === "installing")) return undefined;
				const t = setTimeout(check, 20000);
				return function () { clearTimeout(t); };
			}, [st]);
			const known = !!(st && (st.known || browserKnownHere()));
			const quiet = !!(st && known && !stepsHook[0] && st.state !== "connected" && st.chrome !== false && st.state !== "relay-old" && st.state !== "no-opencli");
			// company-opencli-once-v1: a known computer not connected: ask again by itself a few times, quietly.
			React.useEffect(function () {
				if (!quiet || st.state === "extension-outdated" || browserRetry.n >= BROWSER_RETRY_MS.length) return undefined;
				const t = setTimeout(function () { browserRetry.n += 1; check(); }, BROWSER_RETRY_MS[browserRetry.n]);
				return function () { clearTimeout(t); };
			}, [st, quiet]);
			if (PHONE) return null;
			if (!st) return React.createElement("p", { className: "cs-browser-ok" }, busyHook[0] ? "正在检查浏览器连接…" : "");
			if (st.state === "connected") return React.createElement("p", { className: "cs-browser-ok" }, "浏览器已连接：助手能用你的 Chrome 上网站查资料");
			if (quiet) {
				// company-opencli-silent-v1: connected before → nothing for Chrome closed, the extension not connected, or a
				// check that failed (retried in the background above; 「搜一批」 and the like say it when the browser is
				// wanted). Only a newer extension is a line: that one needs the person's hand.
				if (st.state !== "extension-outdated") return null;
				const link = function (label, onClick) {
					return React.createElement("button", { type: "button", className: "cs-browser-link", disabled: busyHook[0], onClick: onClick }, label);
				};
				return React.createElement("p", { className: "cs-browser-line", title: "TDH 更新带来了新版浏览器扩展：在 chrome://extensions 点 OpenCLI 的刷新按钮" },
					"浏览器扩展有新版", " · ", link("怎么刷新", function () { stepsHook[1](true); }));
			}
			// Declared before the 「先装 Chrome」 branch uses it (it was below it: a computer without Chrome threw here).
			const btn = function (label, onClick, main) {
				return React.createElement("button", { type: "button", className: "cs-browser-btn" + (main ? " is-main" : ""), disabled: busyHook[0], onClick: onClick }, label);
			};
			// company-chrome-only-v1: no Chrome yet: that comes first (it is being installed already at start).
			if (st.chrome === false) {
				const inst = st.chromeInstall;
				return React.createElement("section", { className: "cs-today-card cs-browser" },
					React.createElement("h3", null, "连接浏览器", React.createElement("small", null, inst === "installing" ? "正在装 Chrome" : "先装 Chrome")),
					React.createElement("p", null, inst === "installing"
						? "这台电脑还没有 Chrome，正在从 Google 官方下载安装（大约 1–3 分钟）。装好后助手和链接都用 Chrome 打开。"
						: inst === "failed"
							? "Chrome 没装上：" + (st.chromeInstallWhy || "原因不明") + "。可以再试一次，或者自己从 google.cn/chrome 下载安装。"
							: "TDH 用你电脑上的 Chrome 打开网页、帮你查资料。这台电脑还没有 Chrome，点下面一键安装（从 Google 官方下载）。"),
					React.createElement("div", { className: "cs-browser-btns" },
						inst === "installing" ? null : btn(inst === "failed" ? "重新安装 Chrome" : "安装 Chrome", function () {
							browserAsk("install-chrome").then(function () { csToast("开始安装 Chrome，装好后点「重新检查」"); check(); });
						}, true),
						btn(busyHook[0] ? "检查中…" : "重新检查", function () { check(); })));
			}
			const win = st.platform === "win32";
			const dir = st.extensionDir || (win ? "%USERPROFILE%\\TDH浏览器扩展\\opencli" : "~/TDH浏览器扩展/opencli");
			const copyBtn = btn("复制扩展页地址", function () { copyText("chrome://extensions").then(function (ok) { csToast(ok ? "已复制，到 Chrome 地址栏粘贴后回车" : "没复制上，请手动输入 chrome://extensions"); }); });
			const recheck = btn(busyHook[0] ? "检查中…" : "重新检查", function () { check(st.state === "chrome-closed" ? "reconnect" : "status").then(function (j) { csToast(j && j.state === "connected" ? "浏览器连上了" : "还没连上，按上面的步骤再看看"); }); }, true);
			if (st.state === "relay-old" || st.state === "error") {
				return React.createElement("section", { className: "cs-today-card cs-browser" },
					React.createElement("h3", null, "连接浏览器", React.createElement("small", null, st.state === "relay-old" ? "要先更新" : "没查到")),
					React.createElement("p", null, st.state === "relay-old"
						? "这台电脑上的 TDH 还是旧版，先更新：退出 TDH 再打开，按提示更新（运营版：⇧⌘K 切换客户后再进入这家）。更新好以后这里会显示接下来的步骤。"
						: "这次没查到这台电脑的浏览器状态，过一会儿点「重新检查」。"),
					React.createElement("div", { className: "cs-browser-btns" }, recheck));
			}
			if (st.state === "no-opencli") {
				return React.createElement("section", { className: "cs-today-card cs-browser" },
					React.createElement("h3", null, "连接浏览器", React.createElement("small", null, "要先更新")),
					React.createElement("p", null, "这台电脑上的 TDH 还没带浏览器连接。关掉 TDH 再打开，按提示更新到最新版。"));
			}
			if (st.state === "extension-outdated") {
				return React.createElement("section", { className: "cs-today-card cs-browser" },
					React.createElement("h3", null, "连接浏览器", React.createElement("small", null, "扩展要刷新")),
					React.createElement("p", null, "TDH 更新带来了新版浏览器扩展，Chrome 还在用旧的。"),
					React.createElement("ol", null,
						React.createElement("li", null, "在 Chrome 地址栏输入 chrome://extensions 回车"),
						React.createElement("li", null, "找到 OpenCLI，点右下角的刷新按钮（圆形箭头）")),
					React.createElement("div", { className: "cs-browser-btns" }, copyBtn, recheck));
			}
			return React.createElement("section", { className: "cs-today-card cs-browser" },
				React.createElement("h3", null, "连接浏览器", React.createElement("small", null, "还没连上")),
				React.createElement("p", null, "连上以后，助手能用你自己的 Chrome（你已经登录的小红书、Instagram 等）帮你查资料。每台电脑只要装一次。"),
				// company-opencli-once-v1: Chrome is not open — perhaps all that is missing.
				st.state === "chrome-closed" ? React.createElement("p", null, React.createElement("b", null, "Chrome 现在没开着。"), "已经装过扩展的话，打开 Chrome（或点「重新检查」）就会自动连上，不用再装。") : null,
				// The easy way first, for people who rarely touch settings: the store page, one 「添加至 Chrome」. Most computers
				// here cannot open the store; for them the four steps below.
				// Someone whose extension is already there (only the bridge behind it restarted, after an update): the
				// refresh button, not the install steps (BIGDAY 2026-12-02: 「我本机本来就有openCLI 重新检查他还是说连不上」).
				React.createElement("p", null, React.createElement("b", null, "已经装过 OpenCLI 扩展？"), "在 Chrome 打开 chrome://extensions，点 OpenCLI 右下角的刷新按钮（圆形箭头），再回来点「重新检查」。"),
				React.createElement("p", null, "还没装：最简单是点「从应用商店添加」，在打开的页面点「添加至 Chrome」。页面打不开，就按下面四步装。"),
				React.createElement("div", { className: "cs-browser-btns", style: { marginBottom: "6px" } },
					btn("从应用商店添加", function () { window.open("https://chromewebstore.google.com/detail/opencli/ildkmabpimmkaediidaifkhjpohdnifk", "_blank"); }, true)),
				React.createElement("ol", null,
					React.createElement("li", null, "打开 Chrome，地址栏输入 chrome://extensions 回车（可以点下面「复制扩展页地址」）"),
					React.createElement("li", null, "打开页面右上角的「开发者模式」"),
					React.createElement("li", null, "点左上角「加载已解压的扩展程序」，选个人文件夹里的「TDH浏览器扩展」→「opencli」",
						React.createElement("br", null), React.createElement("code", null, dir)),
					React.createElement("li", null, "列表里出现 OpenCLI、开关开着，回来点「重新检查」")),
				React.createElement("div", { className: "cs-browser-btns" },
					copyBtn,
					btn("打开扩展文件夹", function () { browserAsk("reveal").then(function (j) { csToast(j && j.ok ? (win ? "已在资源管理器里选中这个文件夹" : "已在访达里选中这个文件夹") : "没打开，路径是 " + dir); }); }),
					recheck,
					btn("让助手带我装", function () { artNewChat().then(function () { deskInsertComposer("帮我把浏览器连接（OpenCLI）装好，一步一步教我"); }); })));
		}

		// company-schedule-v1 (the user, 2026-12-02: 今天 as the follow-up of the bookings, by day and by customer over one set
		// of data; 「同事只看到自己负责的场次」; 「任何人推进一步，同场的其他人马上看到」): where the site has 档期 (server/schedule_api.py, its words and steps
		// in the site's runtime/schedule.json), 今天 is four blocks over the bookings this person is on: 最近的<noun> (7 days, yellow
		// when not yet at the site's warn step), 今天要做的 (each step's due day counted back, late first, with who, 让助手做),
		// 订单进度 (a tab per step with its count, the bookings there with a row of cells), 档期日历 (green signed, orange
		// tentative); 找客户 lists them by name; a booking opens as a sheet over the page. Admins also get 待分配, 新建 and
		// 导入. All through this desk's host (/company/schedule/call, its own header); the page asks every 4 s with the rev it
		// has, so what someone else changed shows here at once. A site without 档期 keeps the 今天 it had.
		const SCHED_CSS = [
			".cs-sc-top { display: flex; gap: 8px; align-items: center; margin: 0 0 12px; }",
			".cs-sc-q { flex: 1; min-width: 0; height: 34px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--look-glass-line); background: var(--look-glass);",
			"  color: var(--look-ink); font: 13.5px " + FONT + "; outline: none; } .cs-sc-q:focus { border-color: var(--look-accent); }",
			".cs-sc-btn { flex: none; height: 30px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--look-glass-line); background: var(--look-card); color: var(--look-ink);",
			"  font: 500 12.5px " + FONT + "; cursor: pointer; } .cs-sc-btn:hover { border-color: var(--look-accent); color: var(--look-accent); }",
			".cs-sc-btn.is-main { background: var(--look-accent); color: #fff; border-color: transparent; } .cs-sc-btn.is-main:hover { color: #fff; filter: brightness(1.08); }",
			".cs-sc-btn:disabled { opacity: .5; cursor: default; }",
			"select.cs-sc-btn.cs-sc-jump { padding: 0 8px; max-width: 150px; }",
			".cs-sc-row { display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 6px; border: 0; border-top: 1px solid var(--look-soft); background: transparent;",
			"  color: var(--look-ink); font: 14px " + FONT + "; text-align: left; cursor: pointer; border-radius: 10px; }",
			".cs-sc-row:first-of-type { border-top: 0; } .cs-sc-row:hover { background: var(--look-soft); }",
			".cs-sc-row.is-warn { background: rgba(255,204,0,.22); } body[data-ds-dark-theme] .cs-sc-row.is-warn { background: rgba(255,204,0,.16); }",
			".cs-sc-left { flex: none; width: 48px; text-align: center; font-size: 11.5px; color: var(--look-ink2); line-height: 1.15; }",
			".cs-sc-left b { display: block; font-size: 19px; color: var(--look-ink); font-weight: 600; } .cs-sc-left.is-late b { color: #e5484d; }",
			".cs-sc-main { flex: 1; min-width: 0; } .cs-sc-t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }",
			".cs-sc-sub { font-size: 12px; color: var(--look-ink2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 2px; }",
			".cs-sc-pill { flex: none; font-size: 11.5px; padding: 3px 8px; border-radius: 999px; background: var(--look-soft); color: var(--look-ink2); white-space: nowrap; }",
			".cs-sc-pill.is-tent { color: #c26a00; background: rgba(255,149,0,.14); } .cs-sc-pill.is-signed { color: #1f8a3b; background: rgba(52,199,89,.14); }",
			".cs-sc-pill.is-rush { color: #fff; background: #e5484d; margin-right: 4px; }",
			".cs-sc-set { border-top: 1px solid var(--look-glass-line); padding: 8px 0; font-size: 13px; } .cs-sc-set b { display: block; font-size: 13.5px; margin-bottom: 4px; }",
			".cs-sc-set .cs-sc-in { width: 64px; height: 28px; display: inline-block; margin: 0 4px; } .cs-sc-set select.cs-sc-in { width: auto; }",
			".cs-sc-set small { display: block; color: var(--look-ink2); margin-top: 3px; }",
			".cs-sc-due { flex: none; font-size: 12px; color: var(--look-ink2); } .cs-sc-due.is-late { color: #e5484d; font-weight: 600; } .cs-sc-due.is-today { color: var(--look-accent); font-weight: 600; }",
			".cs-sc-ask { flex: none; height: 26px; padding: 0 9px; border-radius: 9px; border: 0; background: var(--look-accent); color: #fff; font: 500 12px " + FONT + "; cursor: pointer; }",
			".cs-sc-cells { display: flex; gap: 3px; margin-top: 6px; } .cs-sc-cell { flex: 1; height: 6px; border-radius: 3px; background: var(--look-soft); }",
			".cs-sc-cell.is-done { background: #34c759; } .cs-sc-cell.is-now { background: var(--look-accent); } .cs-sc-cell.is-late { background: #e5484d; }",
			".cs-sc-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin: 2px 0 6px; }",
			".cs-sc-tab { height: 28px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--look-glass-line); background: var(--look-card); color: var(--look-ink2);",
			"  font: 12.5px " + FONT + "; cursor: pointer; } .cs-sc-tab b { margin-left: 4px; color: var(--look-ink); font-weight: 600; }",
			".cs-sc-tab.is-on { background: var(--look-accent); border-color: transparent; color: #fff; } .cs-sc-tab.is-on b { color: #fff; } .cs-sc-tab.is-zero { opacity: .55; }",
			".cs-sc-cal { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; text-align: center; font-size: 12.5px; }",
			".cs-sc-cal > span { color: var(--look-ink3); font-size: 11.5px; padding: 2px 0 4px; }",
			".cs-sc-day { position: relative; height: 34px; border: 0; border-radius: 9px; background: transparent; color: var(--look-ink); font: 12.5px " + FONT + "; cursor: pointer; }",
			".cs-sc-day:hover { background: var(--look-soft); } .cs-sc-day.is-other { color: var(--look-ink3); } .cs-sc-day.is-today { color: var(--look-accent); font-weight: 700; }",
			".cs-sc-day.is-on { background: var(--look-accent); color: #fff; }",
			".cs-sc-dots { position: absolute; left: 0; right: 0; bottom: 4px; display: flex; justify-content: center; gap: 2px; }",
			".cs-sc-dots i { width: 5px; height: 5px; border-radius: 50%; background: #34c759; } .cs-sc-dots i.is-tent { background: #ff9500; }",
			".cs-sc-calhead { display: flex; align-items: center; justify-content: space-between; margin: 0 0 6px; font-size: 13.5px; font-weight: 600; }",
			".cs-sc-calhead button { border: 0; background: transparent; color: var(--look-ink2); font-size: 16px; width: 28px; height: 28px; border-radius: 8px; cursor: pointer; }",
			".cs-sc-calhead button:hover { background: var(--look-soft); }",
			".cs-sc-legend { display: flex; gap: 12px; font-size: 11.5px; color: var(--look-ink2); margin-top: 6px; } .cs-sc-legend i { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 4px; background: #34c759; } .cs-sc-legend i.is-tent { background: #ff9500; }",
			".cs-sc-sheet { position: absolute; inset: 0; z-index: 5; overflow: auto; padding: 8px 14px 18px; background: var(--look-page); font-family: " + FONT + "; color: var(--look-ink); }",
			".cs-sc-back { border: 0; background: transparent; color: var(--look-accent); font: 500 13.5px " + FONT + "; cursor: pointer; padding: 6px 0; }",
			".cs-sc-h { font-size: 19px; font-weight: 650; margin: 4px 0 2px; } .cs-sc-meta { font-size: 12.5px; color: var(--look-ink2); display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }",
			".cs-sc-steps { margin: 6px 0 0; padding: 0; list-style: none; } .cs-sc-steps li { display: flex; align-items: center; gap: 9px; padding: 6px 0; border-top: 1px solid var(--look-soft); font-size: 13.5px; }",
			".cs-sc-steps li:first-child { border-top: 0; } .cs-sc-steps li > span:nth-child(2) { flex: 1; }",
			".cs-sc-mark { width: 16px; height: 16px; border-radius: 50%; border: 1.5px solid var(--look-ink3); flex: none; display: grid; place-items: center; font-size: 10px; color: #fff; }",
			".cs-sc-steps li.is-done .cs-sc-mark { background: #34c759; border-color: #34c759; } .cs-sc-steps li.is-now .cs-sc-mark { border-color: var(--look-accent); box-shadow: inset 0 0 0 3px var(--look-accent); }",
			".cs-sc-steps li.is-now { font-weight: 600; } .cs-sc-steps li.is-todo { color: var(--look-ink2); }",
			".cs-sc-acts { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 4px; }",
			".cs-sc-kv { display: grid; grid-template-columns: 76px 1fr; gap: 6px 10px; font-size: 13.5px; } .cs-sc-kv > span:nth-child(odd) { color: var(--look-ink2); }",
			".cs-sc-in { width: 100%; height: 30px; padding: 0 9px; border-radius: 9px; border: 1px solid var(--look-glass-line); background: var(--look-card); color: var(--look-ink); font: 13px " + FONT + "; box-sizing: border-box; }",
			".cs-sc-team { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-size: 13.5px; } .cs-sc-team select { height: 28px; border-radius: 8px; }",
			".cs-sc-hist { font-size: 12px; color: var(--look-ink2); line-height: 1.6; margin: 0; padding: 0; list-style: none; } .cs-sc-hist b { color: var(--look-ink); font-weight: 500; }",
			".cs-sc-err { color: #e5484d; font-size: 12.5px; margin: 6px 0; } .cs-sc-note { color: var(--look-ink2); font-size: 12px; margin: 6px 0; }",
			// company-schedule-card-v2: the booking's own page. Skin colours (--look-*) only; the proof checks there is no other.
			".cs-sk { position: absolute; inset: 0; z-index: 3; display: flex; flex-direction: column; font-family: " + FONT + "; color: var(--look-ink); }",
			".cs-sk-bar { flex: none; display: flex; align-items: center; gap: 6px; padding: 2px 14px 8px; }",
			".cs-sk-back { display: flex; align-items: center; gap: 2px; border: 0; background: transparent; color: var(--look-accent); font: 14px " + FONT + "; cursor: pointer; padding: 4px 4px 4px 0; }",
			".cs-sk-sp { flex: 1; } .cs-sk-mwrap { position: relative; }",
			".cs-sk-ib { width: 30px; height: 30px; border-radius: 10px; border: 0; display: grid; place-items: center; color: var(--look-ink2); background: var(--look-soft); cursor: pointer; }",
			".cs-sk-ib:hover { color: var(--look-ink); }",
			".cs-sk-ic { width: 16px; height: 16px; stroke: currentColor; fill: none; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; flex: none; }",
			".cs-sk-menu { position: absolute; right: 0; top: 36px; z-index: 4; min-width: 132px; padding: 4px; border-radius: 12px; background: var(--look-card); box-shadow: var(--look-float); }",
			".cs-sk-menu button { display: block; width: 100%; text-align: left; border: 0; background: transparent; color: var(--look-ink); font: 13.5px " + FONT + "; padding: 8px 10px; border-radius: 8px; cursor: pointer; }",
			".cs-sk-menu button:hover { background: var(--look-soft); }",
			".cs-sk-scroll { flex: 1; min-height: 0; overflow: auto; padding: 0 12px 16px; display: flex; flex-direction: column; gap: 10px; }",
			".cs-sk-card { flex: none; background: var(--look-card); border-radius: 16px; padding: 14px 16px; box-shadow: var(--look-shadow); }",
			".cs-sk-name { font-size: 18px; font-weight: 600; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }",
			".cs-sk-link { border: 0; background: transparent; padding: 0; color: var(--look-accent); font: 500 12.5px " + FONT + "; cursor: pointer; } .cs-sk-name .cs-sk-link { font-size: 12px; }",
			".cs-sk-meta { margin-top: 4px; font-size: 13px; color: var(--look-ink2); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }",
			".cs-sk-pill { font: 500 11.5px " + FONT + "; padding: 1px 8px; border-radius: 999px; border: 0; background: var(--look-soft); color: var(--look-ink2); }",
			".cs-sk-pill.is-signed { color: var(--look-green); background: color-mix(in srgb, var(--look-green) 14%, transparent); }",
			".cs-sk-pill.is-tent { color: var(--look-orange); background: color-mix(in srgb, var(--look-orange) 14%, transparent); }",
			".cs-sk-pill.is-rush { color: var(--look-red); background: color-mix(in srgb, var(--look-red) 14%, transparent); font-size: 11px; }",
			"button.cs-sk-pill:not(:disabled) { cursor: pointer; }",
			".cs-sk-team { margin-top: 12px; display: flex; flex-wrap: wrap; gap: 6px; }",
			".cs-sk-who { display: flex; align-items: center; gap: 6px; padding: 3px 10px 3px 3px; border-radius: 999px; background: var(--look-soft); font-size: 12.5px; }",
			".cs-sk-who i { width: 22px; height: 22px; border-radius: 50%; background: var(--look-card); display: grid; place-items: center; font-style: normal; font-size: 11px; font-weight: 600; color: var(--look-ink2); }",
			".cs-sk-who small { color: var(--look-ink3); font-size: 11.5px; } .cs-sk-none { font-size: 12.5px; color: var(--look-ink3); }",
			".cs-sk-assign { margin-top: 10px; } .cs-sk-arow { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 4px 0; font-size: 13.5px; }",
			".cs-sk-roles { display: flex; flex-wrap: wrap; gap: 4px; }",
			".cs-sk-role { border: 0; border-radius: 999px; padding: 2px 8px; font: 12px " + FONT + "; background: var(--look-soft); color: var(--look-ink2); cursor: pointer; }",
			".cs-sk-role.is-on { background: var(--look-ink); color: var(--look-card); }",
			".cs-sk-k { font-size: 12px; color: var(--look-ink3); }",
			".cs-sk-now { font-size: 17px; font-weight: 600; margin-top: 2px; display: flex; align-items: center; gap: 8px; }",
			".cs-sk-due { font-size: 12.5px; margin-top: 2px; color: var(--look-ink2); } .cs-sk-due.is-late { color: var(--look-red); }",
			".cs-sk-btn { position: relative; display: flex; align-items: center; justify-content: center; gap: 6px; height: 38px; width: 100%; box-sizing: border-box; border-radius: 12px; border: 0;",
			"  font: 500 14px " + FONT + "; background: var(--look-soft); color: var(--look-ink); cursor: pointer; }",
			".cs-sk-btn.is-main { background: var(--look-ink); color: var(--look-card); margin-top: 12px; } .cs-sk-btn:disabled { opacity: .5; cursor: default; }",
			".cs-sk-two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; } .cs-sk-two.is-one { grid-template-columns: 1fr; } .cs-sk-two .cs-sk-btn.is-main { margin-top: 0; }",
			".cs-sk-jumpwrap select { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }",
			".cs-sk-h { display: flex; justify-content: space-between; align-items: center; font-size: 14px; font-weight: 600; }",
			".cs-sk-count { font-size: 12.5px; font-weight: 500; color: var(--look-accent); }",
			".cs-sk-fold { font-size: 12.5px; color: var(--look-ink2); display: flex; align-items: center; gap: 6px; padding: 6px 0 4px; }",
			".cs-sk-steps { list-style: none; margin: 0; padding: 0; }",
			".cs-sk-steps li { display: flex; align-items: center; gap: 10px; padding: 7px 0; font-size: 13.5px; border-bottom: .5px solid var(--look-soft); }",
			".cs-sk-steps li:last-child { border-bottom: 0; } .cs-sk-steps li.cs-sk-checkli { display: block; padding: 0; border-bottom: 0; }",
			".cs-sk-dot { width: 16px; height: 16px; border-radius: 50%; border: 1.5px solid var(--look-ink3); flex: none; display: grid; place-items: center; box-sizing: border-box; }",
			".cs-sk-dot .cs-sk-ic { width: 10px; height: 10px; stroke: var(--look-card); stroke-width: 3; }",
			".cs-sk-steps li.is-done .cs-sk-dot, .cs-sk-dot.is-small { background: var(--look-green); border-color: var(--look-green); } .cs-sk-dot.is-small { width: 14px; height: 14px; }",
			".cs-sk-steps li.is-done .cs-sk-sname { color: var(--look-ink2); }",
			".cs-sk-steps li.is-cur { font-weight: 600; } .cs-sk-steps li.is-cur .cs-sk-dot { border-color: var(--look-ink); background: radial-gradient(circle, var(--look-ink) 0 3.5px, transparent 4px); }",
			".cs-sk-d { margin-left: auto; font-size: 12px; color: var(--look-ink3); font-weight: 400; } .cs-sk-d.is-late { color: var(--look-red); font-weight: 500; }",
			".cs-sk-check { display: flex; align-items: center; gap: 6px; margin: -2px 0 4px 26px; font-size: 12.5px; color: var(--look-ink2); font-weight: 400; }",
			".cs-sk-check input, .cs-sk-arow input { accent-color: var(--look-accent); }",
			".cs-sk-kv { display: grid; grid-template-columns: 64px 1fr; gap: 6px 10px; font-size: 13px; margin-top: 8px; } .cs-sk-kv > span:nth-child(odd) { color: var(--look-ink3); }",
			".cs-sk-empty { margin-top: 10px; font-size: 12.5px; color: var(--look-ink2); display: flex; justify-content: space-between; align-items: center; gap: 8px; background: var(--look-soft); border-radius: 10px; padding: 8px 10px; }",
			".cs-sk-logh { display: flex; justify-content: space-between; width: 100%; border: 0; background: transparent; padding: 0; color: var(--look-ink2); font: 12.5px " + FONT + "; cursor: pointer; }",
			".cs-sk-log .cs-sc-hist { margin-top: 8px; }",
			".cs-st { position: fixed; inset: 0; z-index: 2147482000; display: flex; flex-direction: column; background: var(--look-page); color: var(--look-ink); font-family: " + FONT + "; }",
			".cs-st-bar { flex: none; display: flex; align-items: center; gap: 12px; padding: 14px 20px; border-bottom: 1px solid var(--look-soft); }",
			".cs-st-bar b { font-size: 17px; } .cs-st-bar span { font-size: 13px; color: var(--look-ink2); } .cs-st-sp { flex: 1; }",
			".cs-st-close { height: 32px; padding: 0 16px; border-radius: 10px; border: 0; background: var(--look-ink); color: var(--look-card); font: 500 13.5px " + FONT + "; cursor: pointer; }",
			".cs-st-wrap { flex: 1; min-height: 0; overflow: auto; padding: 0 20px 24px; }",
			".cs-st-t { border-collapse: separate; border-spacing: 0; font-size: 13px; background: var(--look-card); }",
			".cs-st-t th { position: sticky; top: 0; z-index: 1; text-align: left; padding: 10px 10px; font-weight: 700; font-size: 13.5px; white-space: nowrap; background: var(--look-card); color: var(--look-ink);",
			"  border-bottom: 2px solid var(--look-ink3); border-right: 1px solid var(--look-soft); }",
			".cs-st-t th.is-grey { background: #bfbfbf; color: #000; } .cs-st-t th.is-blue { background: #64b2df; color: #fff; font-weight: 600; }",
			".cs-st-t td { padding: 8px 10px; vertical-align: top; white-space: pre-wrap; line-height: 1.45; border-right: 1px solid var(--look-soft); border-bottom: 1px solid var(--look-soft); }",
			".cs-st-t tbody tr { cursor: pointer; } .cs-st-t tbody tr:hover td { background: var(--look-soft); }",
			".cs-st-t td.is-date b { display: block; } .cs-st-t td.is-date small { color: var(--look-ink3); font-size: 11.5px; } .cs-st-left { display: block; }",
			".cs-st-t td.is-gap { color: var(--look-orange); background: color-mix(in srgb, var(--look-orange) 8%, transparent); font-size: 12px; }",
			".cs-st-t tr.is-tent td.is-date b { color: var(--look-orange); } .cs-st-t tr.is-rush td.is-date b { color: var(--look-red); }",
			".cs-st-empty { color: var(--look-ink2); font-size: 13.5px; padding: 24px 0; }",
			".cs-sp-p .cs-sc-row { align-items: center; } .cs-sp-name { flex: none; min-width: 64px; font-weight: 600; }",
			".cs-sp-n { flex: none; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 999px; display: grid; place-items: center; font-size: 12px; background: var(--look-soft); color: var(--look-ink2); }",
			".cs-sp-n.is-late { background: color-mix(in srgb, var(--look-red) 14%, transparent); color: var(--look-red); }",
			".cs-sp-detail { padding: 0 6px 8px 12px; } .cs-sp-sub { font-size: 11.5px; color: var(--look-ink3); margin: 6px 0 2px; }",
			".cs-sp-line { display: flex; justify-content: space-between; gap: 8px; width: 100%; border: 0; background: transparent; padding: 4px 0; color: var(--look-ink); font: 12.5px " + FONT + "; text-align: left; cursor: pointer; }",
			".cs-sp-line span:last-child { color: var(--look-ink3); flex: none; } .cs-sp-line .is-late { color: var(--look-red); }",
			".cs-sc-newnote { height: auto; margin-top: 12px; padding: 8px 9px; resize: vertical; }",
			".cs-sk-note { padding: 8px 0; border-bottom: .5px solid var(--look-soft); } .cs-sk-note:last-of-type { border-bottom: 0; }",
			".cs-sk-note p { margin: 0; font-size: 13.5px; line-height: 1.5; white-space: pre-wrap; color: var(--look-ink); }",
			".cs-sk-nmeta { display: flex; align-items: center; gap: 10px; margin-top: 3px; font-size: 11.5px; color: var(--look-ink3); } .cs-sk-nmeta span { flex: 1; }",
			".cs-sk-nadd { display: flex; gap: 8px; align-items: flex-end; margin-top: 8px; } .cs-sk-nadd .cs-sk-btn { width: auto; padding: 0 14px; flex: none; }",
			".cs-sk-ta { height: auto; min-height: 38px; padding: 8px 10px; resize: vertical; line-height: 1.45; font-size: 13px; }",
			".cs-sk-psec { padding: 8px 0 4px; border-top: .5px solid var(--look-soft); } .cs-sk-psec.is-past { opacity: .62; }",
			".cs-sk-psec.is-now .cs-sk-ptitle b { color: var(--look-accent); }",
			".cs-sk-ptitle { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 4px; } .cs-sk-ptitle span { color: var(--look-ink3); font-size: 12px; }",
			".cs-sk-pitem { display: flex; gap: 8px; align-items: flex-start; padding: 4px 0; font-size: 13px; } .cs-sk-pitem input { margin-top: 3px; accent-color: var(--look-accent); }",
			".cs-sk-pitem small { display: block; color: var(--look-ink3); font-size: 11.5px; line-height: 1.4; } .cs-sk-pitem.is-on .cs-sk-ptask { color: var(--look-ink2); }",
			".cs-sk-dcontacts { margin: 4px 0 10px; grid-template-columns: max-content 1fr; } .cs-sk-dcontacts > span:nth-child(odd) { white-space: nowrap; }",
			".cs-sk-dtabs { display: flex; gap: 4px; padding: 3px; border-radius: 999px; background: var(--look-soft); margin: 4px 0 8px; }",
			".cs-sk-dtab { flex: 1; border: 0; background: transparent; border-radius: 999px; padding: 5px 6px; font: 12.5px " + FONT + "; color: var(--look-ink2); cursor: pointer; }",
			".cs-sk-dtab.is-on { background: var(--look-card); color: var(--look-ink); font-weight: 600; box-shadow: var(--look-shadow); }",
			".cs-sk-dgt { font-size: 12.5px; font-weight: 600; color: var(--look-accent); margin: 10px 0 4px; }",
			".cs-sk-drow { display: flex; gap: 10px; padding: 7px 0; border-bottom: .5px solid var(--look-soft); font-size: 13px; } .cs-sk-drow:last-child { border-bottom: 0; }",
			".cs-sk-dtime { width: 62px; flex: none; } .cs-sk-dtime b { display: block; font-size: 13px; } .cs-sk-dtime small { color: var(--look-ink3); font-size: 11px; }",
			".cs-sk-dbody { flex: 1; min-width: 0; } .cs-sk-ditem { font-weight: 600; } .cs-sk-ddetail { color: var(--look-ink2); white-space: pre-wrap; line-height: 1.45; margin-top: 2px; font-size: 12.5px; }",
			".cs-sk-dwho { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; } .cs-sk-dwho span { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: var(--look-soft); color: var(--look-ink2); }",
			".cs-sk-dnote { margin-top: 3px; font-size: 11.5px; color: var(--look-ink3); white-space: pre-wrap; }",
			".cs-sk-drow.is-edit { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; } .cs-sk-drow.is-edit textarea { grid-column: 1 / -1; }"
		].join("\n");
		const SCHED_POLL_MS = 4000;
		const sched = { on: false, cfg: null, data: null, err: "", cfgAt: 0, busy: null, timer: 0 };
		const schedWatch = new Set();
		const schedTabWatch = new Set();
		function schedEmit() { schedWatch.forEach(function (fn) { fn(); }); schedTabWatch.forEach(function (fn) { fn(); }); }
		function schedCall(route, body) {
			return fetch("/company/schedule/call", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Accept": "application/json", "Content-Type": "application/json", "X-TDH-Schedule": "1" },
				body: JSON.stringify({ route: "/" + route, body: body || {} })
			}).then(function (res) {
				return res.json().catch(function () { return { ok: false, error: "这台电脑连不上公司服务器。" }; }).then(function (j) {
					j = j || { ok: false, error: "没有回答" };
					if (j.error === "bad-token") j.error = "TDH 的登录过期了，请重新打开 TDH。";
					j.httpStatus = res.status;
					return j;
				});
			}, function () { return { ok: false, error: "这台电脑连不上公司服务器。", httpStatus: 0 }; });
		}
		// One load at a time; a forced one asked for meanwhile runs after it. The site's config again every 10 minutes (a
		// minute after it could not be reached); a site that answers it has no 档期 keeps the 今天 it had.
		function schedLoad(force) {
			if (sched.busy) return sched.busy.then(function () { return force ? schedLoad(true) : null; });
			const fresh = sched.cfgAt && Date.now() - sched.cfgAt < 10 * 60 * 1000;
			const first = fresh ? Promise.resolve(null) : schedCall("config", {}).then(function (j) {
				sched.cfgAt = Date.now();
				if (j.ok) { sched.cfg = j; sched.on = true; }
				else if (j.httpStatus && j.httpStatus !== 502) { sched.on = false; sched.cfg = null; sched.data = null; }
				else sched.cfgAt -= 9 * 60 * 1000;
			});
			const done = function () { sched.busy = null; schedEmit(); };
			sched.busy = first.then(function () {
				if (!sched.on) return null;
				const d = sched.data;
				return schedCall("list", force || !d ? {} : { rev: d.rev, day: d.day }).then(function (j) {
					if (j.ok && !j.same) { sched.data = j; sched.err = ""; }
					else if (!j.ok) sched.err = j.error || "";
				});
			}).then(done, done);
			return sched.busy;
		}
		function schedStart() {
			if (sched.timer) return;
			schedLoad(true);
			sched.timer = setInterval(function () { if (!document.hidden) schedLoad(false); }, SCHED_POLL_MS);
			if (!document.getElementById("company-schedule-v1")) {
				const st = document.createElement("style");
				st.id = "company-schedule-v1";
				st.textContent = SCHED_CSS;
				document.head.appendChild(st);
			}
		}
		function useSched() {
			const hook = React.useState(0);
			React.useEffect(function () {
				const fn = function () { hook[1](function (n) { return n + 1; }); };
				schedWatch.add(fn);
				schedStart();
				return function () {
					schedWatch.delete(fn);
					if (!schedWatch.size && sched.timer) { clearInterval(sched.timer); sched.timer = 0; }
				};
			}, []);
			return sched;
		}
		// company-schedule-tab-v1 (the user, 2026-12-03: 今天 may be called by the site's own word): with 档期 on, the column's 今天 tab carries the
		// site's own word (schedule.json "tab"); a site without 档期, or without the word, keeps 今天. It only listens: the
		// asking every few seconds stays with 今天's page; the site's config is asked once if nothing has asked it yet.
		function SchedTabLabel() {
			const hook = React.useState(0);
			React.useEffect(function () {
				const fn = function () { hook[1](function (n) { return n + 1; }); };
				schedTabWatch.add(fn);
				if (!sched.cfgAt && !sched.busy) schedLoad(false);
				return function () { schedTabWatch.delete(fn); };
			}, []);
			return sched.on && sched.cfg && sched.cfg.tab ? String(sched.cfg.tab) : "今天";
		}
		// A change made here: the answer's booking at once, then the whole list (the rev moved).
		function schedDo(route, body, okText) {
			return schedCall(route, body).then(function (j) {
				if (!j.ok) csToast(j.error || "没办成");
				else if (okText) csToast(typeof okText === "function" ? okText(j) : okText);
				return schedLoad(true).then(function () { return j; });
			});
		}
		function schedMD(iso) { const s = String(iso || ""); return s ? Number(s.slice(5, 7)) + "/" + Number(s.slice(8, 10)) : ""; }
		function schedLeft(b) {
			if (b.days_left == null) return { top: "", sub: "" };
			if (b.days_left === 0) return { top: "今天", sub: schedMD(b.date) };
			if (b.days_left < 0) return { top: String(-b.days_left), sub: "天前" };
			return { top: String(b.days_left), sub: "天后" };
		}
		function schedDueText(x) {
			if (x.rush) return "加急";
			if (x.late) return "已过 " + x.late_days + " 天";
			if (x.today) return "今天";
			return schedMD(x.due) + " 截止";
		}
		function schedIsoDay(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
		// 让助手做: a session in the person's own workspace with the site's words for this step (the same way as 邮箱's 让助手回复).
		function schedAsk(text) {
			if (!text) return;
			if (typeof mailAskFn === "function") { mailAskFn(text); return; }
			startSessionFn(personalWorkspaceId() || undefined);
			setTimeout(function () { insertDeskTextFn(text, composerSessionId || undefined, true); }, 600);
		}
		// The server's path to this computer's relay (a desk on the server); without a relay (a desk on this computer) the
		// path this computer opens (company_ext's desk_files) goes on the clipboard.
		function schedOpenFolder(b) {
			if (!b.folder) { csToast("这一场还没有文件夹（分配负责人后会建好）。"); return; }
			const here = b.desk_folder || b.folder;
			fetch("/_tdh/reveal", {
				method: "POST",
				headers: { "Content-Type": "application/json", "X-TDH-Local": "1" },
				body: JSON.stringify({ path: b.folder })
			}).then(function (r) { return r.json().catch(function () { return null; }); }).then(function (j) {
				if (j && j.tdhLocal === true && j.ok) return;
				try { navigator.clipboard.writeText(here); } catch (err) {}
				csToast(j && j.tdhLocal ? "这台电脑打不开这个文件夹（可能还没挂上公司盘）。路径已复制。" : "路径已复制：" + here);
			}, function () {
				try { navigator.clipboard.writeText(here); } catch (err) {}
				csToast("路径已复制：" + here);
			});
		}
		function SchedCells(props) {
			return React.createElement("div", { className: "cs-sc-cells", "aria-label": "进度" },
				(props.b.steps || []).map(function (s) {
					return React.createElement("i", { key: s.id, title: s.name + (s.done_at ? " · " + schedMD(s.done_at) + " 完成" : s.due ? " · " + schedMD(s.due) + " 截止" : ""),
						className: "cs-sc-cell is-" + (s.state === "now" && s.late ? "late" : s.state) });
				}));
		}
		function SchedBookingRow(props) {
			const b = props.b;
			const left = schedLeft(b);
			return React.createElement("button", { type: "button", className: "cs-sc-row" + (b.warn ? " is-warn" : ""), onClick: function () { props.open(b.id); },
				title: b.warn ? "快到了，还没进入「" + props.warnName + "」" : "" },
				props.noLeft ? null : React.createElement("span", { className: "cs-sc-left" }, React.createElement("b", null, left.top), left.sub),
				React.createElement("span", { className: "cs-sc-main" },
					React.createElement("div", { className: "cs-sc-t" }, b.title),
					React.createElement("div", { className: "cs-sc-sub" }, [schedMD(b.date), b.where, b.team.length ? b.team.map(function (m) { return m.name; }).filter(function (n, i, a) { return a.indexOf(n) === i; }).join("、") : "未分配"].filter(Boolean).join(" · ")),
					props.cells ? React.createElement(SchedCells, { b: b }) : null),
				b.rush && !b.archived ? React.createElement("span", { className: "cs-sc-pill is-rush" }, "加急") : null,
				React.createElement("span", { className: "cs-sc-pill" + (b.status === "tentative" ? " is-tent" : "") }, b.archived ? "已归档" : b.stage_name));
		}
		function SchedCal(props) {
			const monthHook = React.useState(function () { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
			const dayHook = React.useState("");
			const m = monthHook[0];
			const byDay = {};
			props.list.forEach(function (b) { if (b.date && !b.archived) (byDay[b.date] = byDay[b.date] || []).push(b); });
			const start = new Date(m.getFullYear(), m.getMonth(), 1 - ((m.getDay() + 6) % 7));
			const today = schedIsoDay(new Date());
			const cells = [];
			for (let i = 0; i < 42; i++) {
				const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
				if (i >= 35 && d.getMonth() !== m.getMonth()) break;
				const iso = schedIsoDay(d);
				const hits = byDay[iso] || [];
				cells.push(React.createElement("button", { key: iso, type: "button",
					className: "cs-sc-day" + (d.getMonth() !== m.getMonth() ? " is-other" : "") + (iso === today ? " is-today" : "") + (iso === dayHook[0] ? " is-on" : ""),
					onClick: function () { dayHook[1](iso === dayHook[0] ? "" : iso); }, title: hits.map(function (b) { return b.title; }).join("、") },
					d.getDate(),
					hits.length ? React.createElement("span", { className: "cs-sc-dots" }, hits.slice(0, 3).map(function (b) {
						return React.createElement("i", { key: b.id, className: b.status === "tentative" ? "is-tent" : "" });
					})) : null));
			}
			const shift = function (n) { monthHook[1](new Date(m.getFullYear(), m.getMonth() + n, 1)); dayHook[1](""); };
			const on = dayHook[0] ? byDay[dayHook[0]] || [] : [];
			return React.createElement(React.Fragment, null,
				React.createElement("div", { className: "cs-sc-calhead" },
					React.createElement("button", { type: "button", "aria-label": "上个月", onClick: function () { shift(-1); } }, "‹"),
					m.getFullYear() + " 年 " + (m.getMonth() + 1) + " 月",
					React.createElement("button", { type: "button", "aria-label": "下个月", onClick: function () { shift(1); } }, "›")),
				React.createElement("div", { className: "cs-sc-cal" },
					"一二三四五六日".split("").map(function (w) { return React.createElement("span", { key: w }, w); }), cells),
				React.createElement("div", { className: "cs-sc-legend" },
					React.createElement("span", null, React.createElement("i", null), "已签"),
					React.createElement("span", null, React.createElement("i", { className: "is-tent" }), "暂定")),
				dayHook[0] ? React.createElement("div", { style: { marginTop: 8 } },
					on.length ? on.map(function (b) { return React.createElement(SchedBookingRow, { key: b.id, b: b, open: props.open, noLeft: true, warnName: props.warnName }); })
						: React.createElement("p", { className: "cs-today-empty" }, schedMD(dayHook[0]) + " 没有安排")) : null);
		}
		function SchedForm(props) {
			const cfg = props.cfg;
			const vHook = React.useState({ date: "", signed: true, fields: {}, team: {}, text: "" });
			const busyHook = React.useState(false);
			const v = vHook[0];
			// company-schedule-v2 (the site's admin: 新建一场 puts its people on at once, and a note): one person per role.
			const people = cfg.people || [];
			const set = function (k, val) { vHook[1](Object.assign({}, v, { fields: Object.assign({}, v.fields, (function () { const o = {}; o[k] = val; return o; })()) })); };
			return React.createElement("div", { className: "cs-sc-sheet" },
				React.createElement("button", { type: "button", className: "cs-sc-back", onClick: props.close }, "‹ 返回"),
				React.createElement("div", { className: "cs-sc-h" }, "新建一场"),
				React.createElement("div", { className: "cs-sc-kv", style: { marginTop: 10 } },
					React.createElement("span", null, "日期"),
					React.createElement("input", { className: "cs-sc-in", type: "date", value: v.date, onChange: function (e) { vHook[1](Object.assign({}, v, { date: e.target.value })); } }),
					cfg.fields.map(function (f) {
						return [React.createElement("span", { key: f.key + "-l" }, f.label),
							React.createElement("input", { key: f.key, className: "cs-sc-in", value: v.fields[f.key] || "", onChange: function (e) { set(f.key, e.target.value); } })];
					}),
					React.createElement("span", null, "状态"),
					React.createElement("label", { style: { fontSize: 13.5 } },
						React.createElement("input", { type: "checkbox", checked: v.signed, onChange: function (e) { vHook[1](Object.assign({}, v, { signed: e.target.checked })); } }),
						" 已签单（不勾就是暂定）")),
				cfg.me.admin && people.length ? React.createElement("div", { className: "cs-sc-kv cs-sc-newteam", style: { marginTop: 12 } },
					(cfg.roles || []).map(function (r) {
						return [React.createElement("span", { key: r.id + "-l" }, r.name),
							React.createElement("select", { key: r.id, className: "cs-sc-in", "aria-label": r.name, value: v.team[r.id] || "", onChange: function (e) {
								const t = Object.assign({}, v.team);
								if (e.target.value) t[r.id] = e.target.value; else delete t[r.id];
								vHook[1](Object.assign({}, v, { team: t }));
							} }, React.createElement("option", { value: "" }, "—"), people.map(function (p) { return React.createElement("option", { key: p.login, value: p.login }, p.name); }))];
					})) : null,
				React.createElement("textarea", { className: "cs-sc-in cs-sc-newnote", rows: 3, placeholder: "备注（特殊要求、注意事项…会记下是谁写的）", value: v.text,
					onChange: function (e) { vHook[1](Object.assign({}, v, { text: e.target.value })); } }),
				React.createElement("div", { className: "cs-sc-acts" },
					React.createElement("button", { type: "button", className: "cs-sc-btn is-main", disabled: busyHook[0] || !v.date,
						onClick: function () {
							busyHook[1](true);
							const team = Object.keys(v.team).map(function (r) { return { login: v.team[r], role: r }; });
							schedDo("create", { date: v.date, fields: v.fields, signed: v.signed || undefined, team: cfg.me.admin && team.length ? team : undefined,
								text: v.text.trim() || undefined }, "建好了").then(function (j) {
								busyHook[1](false);
								if (j.ok) props.close(j.booking.id);
							});
						} }, "建卡"),
					cfg.me.admin ? null : React.createElement("span", { className: "cs-sc-note" }, "你建的卡先由你负责，管理员可以再分配。")));
		}
		function SchedImport(props) {
			const stHook = React.useState({ csv: "", dry: null, err: "", busy: false });
			const st = stHook[0];
			const put = function (o) { stHook[1](function (cur) { return Object.assign({}, cur, o); }); };
			return React.createElement("div", { className: "cs-sc-sheet" },
				React.createElement("button", { type: "button", className: "cs-sc-back", onClick: props.close }, "‹ 返回"),
				React.createElement("div", { className: "cs-sc-h" }, "导入档期表"),
				React.createElement("p", { className: "cs-sc-note" }, "在 Numbers / Excel 里把档期表导出成 CSV（UTF-8），选中它。表头里要有「日期」和名字那几列，日期要带年份；有「状态」一列时，写着暂定的会标成暂定，空着的算已签；文字颜色不看。可以再加一列「阶段」，写现在到了哪一步（" + ((sched.cfg && sched.cfg.stages) || []).map(function (x) { return x.name; }).join("、") + "），不写就按日期和签没签推算。"),
				React.createElement("input", { type: "file", accept: ".csv,text/csv", onChange: function (e) {
					const f = e.target.files && e.target.files[0];
					if (!f) return;
					const r = new FileReader();
					r.onload = function () {
						const text = String(r.result || "");
						put({ csv: text, busy: true, err: "", dry: null });
						schedCall("import", { csv: text, dry: true }).then(function (j) { put(j.ok ? { dry: j, busy: false } : { err: j.error || "看不懂这个表", busy: false }); });
					};
					r.readAsText(f, "utf-8");
				} }),
				st.err ? React.createElement("p", { className: "cs-sc-err" }, st.err) : null,
				st.dry ? React.createElement("div", { style: { marginTop: 10 } },
					React.createElement("p", { className: "cs-sc-note" }, "会新建 " + st.dry.new + " 场（其中暂定 " + st.dry.tentative + " 场）；已有的 " + st.dry.existing + " 场不动" +
						(st.dry.bad.length ? "；" + st.dry.bad.length + " 行看不懂：" + st.dry.bad.slice(0, 5).map(function (x) { return "第 " + x.row + " 行 " + x.why; }).join("，") : "") + "。" +
						(st.dry.no_year ? "其中 " + st.dry.no_year + " 场的日期没写年份，按 " + st.dry.year + " 年算；不对的话先在表里补上年份再导。" : "") +
						(st.dry.no_name ? st.dry.no_name + " 场表里没写名字，先用场地当名字，导入后在资料里补上。" : "")),
					React.createElement("ul", { className: "cs-sc-hist" }, st.dry.preview.slice(0, 12).map(function (p, i) {
						return React.createElement("li", { key: i }, p.date + " " + p.title + " · " + p.status + " · " + p.stage + (p.team ? " · " + p.team : ""));
					})),
					st.dry.assigned || (st.dry.people_unknown || []).length ? React.createElement("p", { className: "cs-sc-note" },
						"按表里的分工列分好人的有 " + (st.dry.assigned || 0) + " 场" + ((st.dry.people_unknown || []).length
							? "；花名册里找不到、没分进去的名字：" + st.dry.people_unknown.join("、") + "（导入后可以在每一场里再分）" : "") + "。") : null,
					React.createElement("div", { className: "cs-sc-acts" },
						React.createElement("button", { type: "button", className: "cs-sc-btn is-main", disabled: st.busy || !st.dry.new, onClick: function () {
							put({ busy: true });
							schedDo("import", { csv: st.csv }, function (j) { return "导入了 " + j.new + " 场，都在「待分配」"; }).then(function (j) { put({ busy: false }); if (j.ok) props.close(); });
						} }, "导入 " + st.dry.new + " 场"))) : null);
		}
		function schedDueWords(due, anchors) {
			if (!due) return "没有时限";
			const a = (anchors.filter(function (x) { return x.id === due.from; })[0] || {}).name || due.from;
			const unit = due.workdays ? " 个工作日" : " 天";
			const at = function (n) { return n === 0 || n == null ? "当天" : (n < 0 ? "前 " + (-n) : "后 " + n) + unit; };
			return "从" + a + "算：" + (due.remind != null ? at(due.remind) + "开始提醒，" : "") + at(due.days) + "还没做完算超期" +
				(due.every ? "；之后每 " + due.every + " 天提醒一次" : "");
		}
		function SchedSettings(props) {
			const stHook = React.useState(null);
			const editHook = React.useState({});
			const busyHook = React.useState(false);
			React.useEffect(function () {
				schedCall("settings", {}).then(function (j) { if (j.ok) stHook[1](j); else { csToast(j.error || "打不开时限设置"); props.close(); } });
			}, []);
			const st = stHook[0];
			const edit = editHook[0];
			const head = [React.createElement("button", { key: "b", type: "button", className: "cs-sc-back", onClick: props.close }, "‹ 返回"),
				React.createElement("div", { key: "h", className: "cs-sc-h" }, "时限设置"),
				React.createElement("p", { key: "n", className: "cs-sc-note" }, "每一步什么时候开始提醒、什么时候还没做完算超期。负数是之前，正数是之后。改了马上对所有场次生效，会记在改动记录里。")];
			if (!st) return React.createElement("div", { className: "cs-sc-sheet" }, head, React.createElement("p", { className: "cs-today-empty" }, "正在读…"));
			const put = function (id, o) { const e = Object.assign({}, edit); e[id] = Object.assign({}, e[id] || {}, o); editHook[1](e); };
			const save = function (body, okText) {
				busyHook[1](true);
				schedCall("settings", { due: body }).then(function (j) {
					busyHook[1](false);
					if (!j.ok) { csToast(j.error || "没改成"); return; }
					stHook[1](j); editHook[1]({}); csToast(okText);
					sched.cfgAt = 0; schedLoad(true);
				});
			};
			return React.createElement("div", { className: "cs-sc-sheet" }, head,
				st.stages.map(function (s, i) {
					const cur = edit[s.id] ? Object.assign({}, s.due || { from: "date", days: 0 }, edit[s.id]) : s.due;
					const anchors = st.anchors.filter(function (a) { return a.id === "date" || a.id === "start" || st.stages.slice(0, i).some(function (x) { return x.id === a.id; }); });
					const num = function (k, ph) {
						return React.createElement("input", { className: "cs-sc-in", type: "number", placeholder: ph, value: cur && cur[k] != null ? cur[k] : "",
							onChange: function (e) { const o = {}; o[k] = e.target.value === "" ? null : Number(e.target.value); put(s.id, o); } });
					};
					return React.createElement("div", { key: s.id, className: "cs-sc-set" },
						React.createElement("b", null, s.name, s.changed ? React.createElement("span", { className: "cs-sc-pill", style: { marginLeft: 6 } }, "改过") : null),
						cur ? React.createElement("div", null,
							React.createElement("select", { className: "cs-sc-in", value: cur.from || "date", onChange: function (e) { put(s.id, { from: e.target.value }); } },
								anchors.map(function (a) { return React.createElement("option", { key: a.id, value: a.id }, a.name); })),
							" 提醒", num("remind", "提前" + (st.ahead_days || 7) + "天"), " 超期", num("days", ""),
							React.createElement("label", null, React.createElement("input", { type: "checkbox", checked: !!cur.workdays, onChange: function (e) { put(s.id, { workdays: e.target.checked }); } }), " 工作日"),
							cur.every != null || i === 0 ? [" 之后每", num("every", "不提醒"), "天"] : null) : null,
						React.createElement("small", null, schedDueWords(cur, st.anchors) + (s.changed ? "（默认：" + schedDueWords(s.default, st.anchors) + "）" : "")),
						React.createElement("div", { className: "cs-sc-acts" },
							edit[s.id] ? React.createElement("button", { type: "button", className: "cs-sc-btn is-main", disabled: busyHook[0], onClick: function () {
								const body = {}; body[s.id] = cur; save(body, "「" + s.name + "」的时限改好了");
							} }, "保存") : null,
							!cur ? React.createElement("button", { type: "button", className: "cs-sc-btn", onClick: function () { put(s.id, { from: "date", days: 0 }); } }, "加时限") : null,
							s.due && !edit[s.id] ? React.createElement("button", { type: "button", className: "cs-sc-btn", disabled: busyHook[0], onClick: function () {
								const body = {}; body[s.id] = null; save(body, "「" + s.name + "」不再有时限");
							} }, "不要时限") : null,
							s.changed ? React.createElement("button", { type: "button", className: "cs-sc-btn", disabled: busyHook[0], onClick: function () {
								const body = {}; body[s.id] = "default"; save(body, "「" + s.name + "」恢复默认");
							} }, "恢复默认") : null,
							edit[s.id] ? React.createElement("button", { type: "button", className: "cs-sc-btn", onClick: function () { const e = Object.assign({}, edit); delete e[s.id]; editHook[1](e); } }, "取消") : null));
				}));
		}
		// company-schedule-card-v2 (the user, 2026-12-03: a card opened must not show the other bookings when scrolled, its
		// background must match the skin, 返回 is enough, and the buttons must make sense; the mockup 样稿): a booking opened
		// is the column's whole page. A bar (‹ 返回, the folder, ⋯) over white cards that scroll by themselves; the list
		// under it is not drawn at all. One dark button (this step done); red only for the step it is at, and only when late.
		// Colours are the skin's (--look-*) only.
		const SCHED_WEEK = "日一二三四五六";
		const SCHED_DID = { create: "新建", "import": "导入", advance: "推进", assign: "分配", update: "改资料", archive: "归档", check: "勾选" };
		const SCHED_ICON = {
			back: "M14.5 6l-6 6 6 6",
			folder: "M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z",
			more: "M6 12h.01M12 12h.01M18 12h.01",
			down: "M7 10l5 5 5-5",
			tick: "M5 12.5l4.5 4.5L19 7.5"
		};
		function schedIcon(name) {
			return React.createElement("svg", { className: "cs-sk-ic", viewBox: "0 0 24 24", "aria-hidden": "true" }, React.createElement("path", { d: SCHED_ICON[name] }));
		}
		function schedDate(iso) {
			const s = String(iso || "");
			return /^\d{4}-\d\d-\d\d/.test(s) ? new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))) : null;
		}
		function schedLongDay(iso) {
			const d = schedDate(iso);
			return d ? (d.getMonth() + 1) + " 月 " + d.getDate() + " 日 周" + SCHED_WEEK.charAt(d.getDay()) : String(iso || "");
		}
		function schedDaysPast(iso) {
			const d = schedDate(iso);
			if (!d) return 0;
			const t = new Date();
			t.setHours(0, 0, 0, 0);
			return Math.round((t.getTime() - d.getTime()) / 86400000);
		}
		// A step's day on the card: its deadline (or the word the site gives it, 偶尔跟进 and the like).
		function schedStepDay(s) {
			if (!s || !s.due) return "";
			return schedMD(s.due) + (s.due_label && s.due_label !== s.name ? " " + s.due_label : "");
		}
		function SchedSheet(props) {
			const cfg = props.cfg;
			const bHook = React.useState(null);
			const editHook = React.useState(null);
			const teamHook = React.useState(null);
			const busyHook = React.useState(false);
			const menuHook = React.useState(false);
			const histHook = React.useState(false);
			const doneHook = React.useState(false);
			const scrollRef = React.useRef(null);
			const noteHook = React.useState("");          // company-schedule-v2: a new special note
			const noteEditHook = React.useState(null);    // {id, text}: the note being changed
			const prepOpenHook = React.useState(false);
			const dayHook = React.useState({ open: false, tab: 0, edit: null });
			const rev = sched.data ? sched.data.rev : 0;
			React.useEffect(function () {
				let live = true;
				schedCall("get", { id: props.id }).then(function (j) {
					if (!live) return;
					if (j.ok) bHook[1](Object.assign({}, j.booking, { desk_folder: (j.desk_files || [])[0] || "" }));
					else { csToast(j.error || "打不开这一场"); props.close(); }
				});
				return function () { live = false; };
			}, [props.id, rev]);
			const b = bHook[0];
			const bar = function (tools) {
				return React.createElement("div", { className: "cs-sk-bar" },
					React.createElement("button", { type: "button", className: "cs-sk-back", onClick: props.close }, schedIcon("back"), "返回"),
					React.createElement("span", { className: "cs-sk-sp" }), tools || null);
			};
			if (!b) return React.createElement("div", { className: "cs-sk" }, bar(),
				React.createElement("div", { className: "cs-sk-scroll" }, React.createElement("p", { className: "cs-today-empty" }, "正在打开…")));
			const stages = cfg.stages;
			const cur = b.stage_index;
			const last = stages.length - 1;
			const next = cur >= 0 && cur < last ? stages[cur + 1] : null;
			const steps = b.steps || [];
			const now = steps[cur] || null;
			const busy = busyHook[0];
			const run = function (route, body, okText) {
				busyHook[1](true);
				return schedDo(route, Object.assign({ id: b.id }, body), okText).then(function (j) {
					busyHook[1](false);
					if (j.ok) {
						const nb = Object.assign({}, b, j.booking || {});
						["notes", "prep", "day_plan"].forEach(function (k) { if (j[k] !== undefined) nb[k] = j[k]; });
						bHook[1](nb);
					}
					return j;
				});
			};
			const edit = editHook[0];
			const team = teamHook[0];
			const roles = cfg.roles || [];
			const roleName = function (id) { return ((roles.filter(function (r) { return r.id === id; })[0]) || {}).name || id; };
			const reveal = function (sel) {
				setTimeout(function () {
					const el = scrollRef.current && scrollRef.current.querySelector(sel);
					if (el && el.scrollIntoView) el.scrollIntoView({ block: "start", behavior: "smooth" });
				}, 30);
			};
			const startEdit = function () { editHook[1](Object.assign({ date: b.date }, b.fields)); reveal(".cs-sk-info"); };
			const signsAt = stages.map(function (x) { return !!x.signs; }).indexOf(true);
			const jump = function (to) {
				const i = stages.findIndex(function (x) { return x.id === to; });
				if (i < 0 || i === cur) return;
				const ask = i > cur ? "直接改到「" + stages[i].name + "」？前面没做的步骤记为做完（日期不知道）。"
					: "改回「" + stages[i].name + "」？它和后面步骤的完成记录会清掉。";
				if (window.confirm(ask)) run("advance", { to: to, jump: true }, function (j) { return j.what; });
			};
			// ⋯: what is used now and then.
			const menu = [
				["改动记录", function () { histHook[1](true); reveal(".cs-sk-log"); }],
				b.can_assign ? ["分配负责人", function () {
					const t = {};
					b.team.forEach(function (m) { (t[m.login] = t[m.login] || []).push(m.role); });
					teamHook[1](t);
				}] : null,
				b.can_edit && !b.archived && signsAt >= 0 && cur <= signsAt ? ["客人不要了", function () {
					if (window.confirm("客人说不要了？这一场会归档，不再提醒跟进。")) run("archive", { archived: true, reason: "客人不要了" }, "已归档：客人不要了");
				}] : null,
				b.can_assign ? [b.archived ? "取消归档" : "归档", function () { run("archive", { archived: !b.archived }, b.archived ? "已取消归档" : "已归档"); }] : null
			].filter(Boolean);
			const tools = [
				React.createElement("button", { key: "f", type: "button", className: "cs-sk-ib", title: "打开文件夹", "aria-label": "打开文件夹", onClick: function () { schedOpenFolder(b); } }, schedIcon("folder")),
				React.createElement("span", { key: "m", className: "cs-sk-mwrap" },
					React.createElement("button", { type: "button", className: "cs-sk-ib", title: "更多：改动记录、归档", "aria-label": "更多", "aria-expanded": menuHook[0],
						onClick: function () { menuHook[1](!menuHook[0]); } }, schedIcon("more")),
					menuHook[0] ? React.createElement("div", { className: "cs-sk-menu", role: "menu" }, menu.map(function (m) {
						return React.createElement("button", { key: m[0], type: "button", role: "menuitem", onClick: function () { menuHook[1](false); m[1](); } }, m[0]);
					})) : null)
			];

			// The head: the name (or the place, with a link to fill the names in), the day, the people.
			const named = (cfg.title || []).some(function (k) { return String(b.fields[k] || "").trim(); });
			const left = b.days_left == null ? "" : b.days_left === 0 ? "就是今天" : b.days_left > 0 ? "还有 " + b.days_left + " 天" : (-b.days_left) + " 天前";
			const people = [];
			b.team.forEach(function (m) {
				let p = people.filter(function (x) { return x.login === m.login; })[0];
				if (!p) { p = { login: m.login, name: m.name || m.login, roles: [] }; people.push(p); }
				if (p.roles.indexOf(m.role_name) < 0) p.roles.push(m.role_name);
			});
			const head = React.createElement("section", { className: "cs-sk-card" },
				React.createElement("div", { className: "cs-sk-name" }, named ? b.title : (b.where || b.title),
					!named && b.can_edit ? React.createElement("button", { type: "button", className: "cs-sk-link", onClick: startEdit }, cfg.fill_name || "补名字") : null),
				React.createElement("div", { className: "cs-sk-meta" },
					[schedLongDay(b.date), left, b.where].filter(Boolean).join(" · "),
					React.createElement("button", { type: "button", className: "cs-sk-pill " + (b.status === "tentative" ? "is-tent" : "is-signed"), disabled: !b.can_edit || busy,
						title: b.can_edit ? "点一下切换已签 / 暂定" : "", onClick: function () { run("update", { status: b.status === "tentative" ? "signed" : "tentative" }); } },
						b.status === "tentative" ? "暂定" : "已签"),
					b.archived ? React.createElement("span", { className: "cs-sk-pill" }, "已归档") : null),
				team ? React.createElement("div", { className: "cs-sk-assign" },
					(cfg.people || []).map(function (p) {
						const mine = team[p.login] || null;
						return React.createElement("div", { key: p.login, className: "cs-sk-arow" },
							React.createElement("label", null, React.createElement("input", { type: "checkbox", checked: !!mine, onChange: function (e) {
								const on = e.target.checked;
								teamHook[1](function (t0) {
									const t = Object.assign({}, t0);
									if (on) t[p.login] = t[p.login] || [(roles[0] || {}).id || ""]; else delete t[p.login];
									return t;
								});
							} }), " " + p.name),
							mine ? React.createElement("span", { className: "cs-sk-roles" }, roles.map(function (r) {
								const on = mine.indexOf(r.id) >= 0;
								return React.createElement("button", { key: r.id, type: "button", className: "cs-sk-role" + (on ? " is-on" : ""), "aria-pressed": on, onClick: function () {
									teamHook[1](function (t0) {
										const t = Object.assign({}, t0);
										const now = t[p.login] || [];
										const rs = now.indexOf(r.id) >= 0 ? now.filter(function (x) { return x !== r.id; }) : now.concat([r.id]);
										if (rs.length) t[p.login] = rs;          // one role at least while the person is on it
										return t;
									});
								} }, r.name);
							})) : null);
					}),
					React.createElement("div", { className: "cs-sk-two" },
						React.createElement("button", { type: "button", className: "cs-sk-btn is-main", disabled: busy, onClick: function () {
							const list = [];
							Object.keys(team).forEach(function (l) { team[l].forEach(function (r) { list.push({ login: l, role: r }); }); });
							run("assign", { team: list }, "分好了，文件夹权限已跟着改").then(function (j) { if (j.ok) teamHook[1](null); });
						} }, "保存分配"),
						React.createElement("button", { type: "button", className: "cs-sk-btn", onClick: function () { teamHook[1](null); } }, "取消")))
					: React.createElement("div", { className: "cs-sk-team" }, people.length ? people.map(function (p) {
						return React.createElement("span", { key: p.login, className: "cs-sk-who" },
							React.createElement("i", null, String(p.name || "?").charAt(0).toUpperCase()), p.name, React.createElement("small", null, p.roles.join(" · ")));
					}) : React.createElement("span", { className: "cs-sk-none" }, "还没分配")));

			// The step it is at: what, by when, the one dark button, 改到… and 让助手做.
			const overdue = now && now.state === "now" && now.late && now.due ? schedDaysPast(now.due) : 0;
			const nowCard = React.createElement("section", { className: "cs-sk-card" },
				React.createElement("div", { className: "cs-sk-k" }, cur >= last ? "已经到" : "现在到"),
				React.createElement("div", { className: "cs-sk-now" }, b.stage_name || "",
					b.rush && !b.archived ? React.createElement("span", { className: "cs-sk-pill is-rush" }, "加急") : null),
				now && now.due && cur < last ? React.createElement("div", { className: "cs-sk-due" + (now.late ? " is-late" : "") },
					schedMD(now.due) + " " + (now.due_label && now.due_label !== now.name ? now.due_label : "截止") + (overdue > 0 ? " · 已过 " + overdue + " 天" : "")) : null,
				next && b.can_edit ? React.createElement("button", { type: "button", className: "cs-sk-btn is-main", disabled: busy,
					onClick: function () { run("advance", { from: b.stage }, function (j) { return j.what; }); } }, "做完了，进入「" + next.name + "」") : null,
				b.can_edit || b.assist_text ? React.createElement("div", { className: "cs-sk-two" + (b.can_edit && b.assist_text ? "" : " is-one") },
					b.can_edit ? React.createElement("label", { className: "cs-sk-btn cs-sk-jumpwrap" }, "改到…", schedIcon("down"),
						React.createElement("select", { className: "cs-sc-jump", value: "", disabled: busy, "aria-label": "改到某一步", onChange: function (e) { jump(e.target.value); } },
							React.createElement("option", { value: "" }, "改到某一步…"),
							stages.map(function (s, i) { return React.createElement("option", { key: s.id, value: s.id, disabled: i === cur }, s.name + (i === cur ? "（现在）" : i < cur ? "（退回）" : "")); }))) : null,
					b.assist_text ? React.createElement("button", { type: "button", className: "cs-sk-btn", onClick: function () { schedAsk(b.assist_text); } }, "让助手做") : null) : null);

			// 进度: the steps done fold into one line; the rest one by one, grey; the one it is at bold (red when late).
			const work = steps.slice(0, last);
			const doneSteps = work.filter(function (s) { return s.state === "done"; });
			const checksOf = function (id) { return (b.checks || []).filter(function (c) { return c.step === id; }); };
			const checkRow = function (c, inList) {
				const box = React.createElement("label", { key: "c-" + c.id, className: "cs-sk-check" },
					React.createElement("input", { type: "checkbox", checked: !!c.on, disabled: !b.can_edit || busy, onChange: function (e) {
						run("check", { check: c.id, on: e.target.checked }, e.target.checked ? "记下了：" + c.name : "取消了：" + c.name);
					} }), c.name + (c.on ? "（" + schedMD(c.at) + " " + c.by + "）" : ""));
				return inList ? React.createElement("li", { key: "c-" + c.id, className: "cs-sk-checkli" }, box) : box;
			};
			const stepRow = function (s) {
				const isNow = s.state === "now";
				const out = [React.createElement("li", { key: s.id, className: s.state === "done" ? "is-done" : isNow ? "is-cur" : "" },
					React.createElement("span", { className: "cs-sk-dot" }, s.state === "done" ? schedIcon("tick") : null),
					React.createElement("span", { className: "cs-sk-sname" }, s.name),
					React.createElement("span", { className: "cs-sk-d" + (isNow && s.late ? " is-late" : "") },
						s.state === "done" ? (s.done_at ? schedMD(s.done_at) : "") : schedStepDay(s)))];
				checksOf(s.id).forEach(function (c) { out.push(checkRow(c, true)); });
				return out;
			};
			const folded = !doneHook[0];
			const pending = folded ? doneSteps.reduce(function (a, s) { return a.concat(checksOf(s.id).filter(function (c) { return !c.on; })); }, []) : [];
			const progress = React.createElement("section", { className: "cs-sk-card" },
				React.createElement("div", { className: "cs-sk-h" }, "进度", React.createElement("span", { className: "cs-sk-count" }, Math.min(Math.max(cur, 0), last) + " / " + last)),
				doneSteps.length ? React.createElement("div", { className: "cs-sk-fold" },
					React.createElement("span", { className: "cs-sk-dot is-small" }, schedIcon("tick")),
					React.createElement("span", null, doneSteps.map(function (s) { return s.name; }).join(" · ") + " 已完成"),
					React.createElement("button", { type: "button", className: "cs-sk-link", onClick: function () { doneHook[1](!doneHook[0]); } }, folded ? "展开" : "收起")) : null,
				pending.map(function (c) { return checkRow(c, false); }),
				React.createElement("ul", { className: "cs-sk-steps" }, (folded ? work.filter(function (s) { return s.state !== "done"; }) : work).reduce(function (a, s) { return a.concat(stepRow(s)); }, [])));

			// 资料: the fields filled in; the empty ones on one grey line.
			const filled = cfg.fields.filter(function (f) { return String(b.fields[f.key] || "").trim(); });
			const empty = cfg.fields.filter(function (f) { return !String(b.fields[f.key] || "").trim(); });
			const info = React.createElement("section", { className: "cs-sk-card cs-sk-info" },
				React.createElement("div", { className: "cs-sk-h" }, "资料", b.can_edit && !edit ? React.createElement("button", { type: "button", className: "cs-sk-link", onClick: startEdit }, "编辑") : null),
				edit ? React.createElement("div", null,
					React.createElement("div", { className: "cs-sk-kv" },
						React.createElement("span", null, "日期"),
						React.createElement("input", { className: "cs-sc-in", type: "date", value: edit.date || "", onChange: function (e) { editHook[1](Object.assign({}, edit, { date: e.target.value })); } }),
						cfg.fields.map(function (f) {
							return [React.createElement("span", { key: f.key + "-l" }, f.label),
								React.createElement("input", { key: f.key, className: "cs-sc-in", value: edit[f.key] || "", onChange: function (e) { const o = Object.assign({}, edit); o[f.key] = e.target.value; editHook[1](o); } })];
						})),
					React.createElement("div", { className: "cs-sk-two" },
						React.createElement("button", { type: "button", className: "cs-sk-btn is-main", disabled: busy, onClick: function () {
							const fields = {};
							cfg.fields.forEach(function (f) { if ((edit[f.key] || "") !== (b.fields[f.key] || "")) fields[f.key] = edit[f.key] || ""; });
							run("update", { date: edit.date, fields: fields }, "改好了").then(function (j) { if (j.ok) editHook[1](null); });
						} }, "保存"),
						React.createElement("button", { type: "button", className: "cs-sk-btn", onClick: function () { editHook[1](null); } }, "取消")))
					: React.createElement(React.Fragment, null,
						filled.length ? React.createElement("div", { className: "cs-sk-kv" }, filled.map(function (f) {
							return [React.createElement("span", { key: f.key + "-l" }, f.label), React.createElement("span", { key: f.key }, b.fields[f.key])];
						})) : null,
						empty.length ? React.createElement("div", { className: "cs-sk-empty" },
							React.createElement("span", null, empty.map(function (f) { return f.label; }).join("、") + " 还没填"),
							b.can_edit ? React.createElement("button", { type: "button", className: "cs-sk-link", onClick: startEdit }, "补充") : null) : null));

			// 改动记录: one line (how many, the latest); open it to see them all.
			const hist = b.history || [];
			const lastOne = hist[0] || null;
			// company-schedule-v2: 特殊备注 — several, each saying who wrote it and who changed it (the audit has the before and after).
			const me = (cfg.me || {}).login || "";
			const notes = b.notes || [];
			const noteEdit = noteEditHook[0];
			const noteMeta = function (n) {
				const out = [n.by + " " + schedMD(String(n.at || "").slice(0, 10)) + " 写"];
				const eds = n.edits || [];
				if (eds.length) {
					const who = [];
					eds.forEach(function (e) { if (who.indexOf(e.by) < 0) who.push(e.by); });
					out.push(who.join("、") + " 改过（" + schedMD(String(eds[eds.length - 1].at || "").slice(0, 10)) + "）");
				}
				return out.join(" · ");
			};
			const notesCard = React.createElement("section", { className: "cs-sk-card cs-sk-notes" },
				React.createElement("div", { className: "cs-sk-h" }, "特殊备注", React.createElement("span", { className: "cs-sk-count" }, notes.length ? notes.length + " 条" : "")),
				notes.map(function (n) {
					if (noteEdit && noteEdit.id === n.id) return React.createElement("div", { key: n.id, className: "cs-sk-note" },
						React.createElement("textarea", { className: "cs-sc-in cs-sk-ta", rows: 3, value: noteEdit.text, onChange: function (e) { noteEditHook[1]({ id: n.id, text: e.target.value }); } }),
						React.createElement("div", { className: "cs-sk-two" },
							React.createElement("button", { type: "button", className: "cs-sk-btn is-main", disabled: busy || !noteEdit.text.trim(), onClick: function () {
								run("note", { note: n.id, text: noteEdit.text }, "备注改好了").then(function (j) { if (j.ok) noteEditHook[1](null); });
							} }, "保存"),
							React.createElement("button", { type: "button", className: "cs-sk-btn", onClick: function () { noteEditHook[1](null); } }, "取消")));
					return React.createElement("div", { key: n.id, className: "cs-sk-note" },
						React.createElement("p", null, n.text),
						React.createElement("div", { className: "cs-sk-nmeta" }, React.createElement("span", null, noteMeta(n)),
							b.can_edit ? React.createElement("button", { type: "button", className: "cs-sk-link", onClick: function () { noteEditHook[1]({ id: n.id, text: n.text }); } }, "改") : null,
							b.can_edit && (n.by_login === me || b.can_assign) ? React.createElement("button", { type: "button", className: "cs-sk-link", onClick: function () {
								if (window.confirm("删掉这条备注？")) run("note", { note: n.id, "delete": true }, "备注删了");
							} }, "删") : null));
				}),
				!notes.length ? React.createElement("p", { className: "cs-sk-none" }, "还没有特殊备注") : null,
				b.can_edit ? React.createElement("div", { className: "cs-sk-nadd" },
					React.createElement("textarea", { className: "cs-sc-in cs-sk-ta", rows: 2, placeholder: "写一条特殊备注（会记下是谁写的、谁改过）", value: noteHook[0],
						onChange: function (e) { noteHook[1](e.target.value); } }),
					React.createElement("button", { type: "button", className: "cs-sk-btn", disabled: busy || !noteHook[0].trim(), onClick: function () {
						run("note", { text: noteHook[0] }, "备注记下了").then(function (j) { if (j.ok) noteHook[1](""); });
					} }, "添加")) : null);

			// 筹备时间表: the site's template counted back from the day; ticked items say who and when.
			const pv = b.prep;
			const range = function (x) { return x.start ? (x.start === x.end ? schedMD(x.start) : schedMD(x.start) + "–" + schedMD(x.end)) : "尽早"; };
			const prepNow = pv && pv.now >= 0 ? pv.sections[pv.now] : null;
			const prepCard = pv ? React.createElement("section", { className: "cs-sk-card cs-sk-prep" },
				React.createElement("div", { className: "cs-sk-h" }, pv.title, React.createElement("span", { className: "cs-sk-count" }, pv.done + " / " + pv.total)),
				React.createElement("div", { className: "cs-sk-fold" },
					React.createElement("span", null, prepNow ? "现在是「" + prepNow.title + "」 · " + range(prepNow)
						: pv.sections.some(function (x) { return x.state === "later"; }) ? "还没到第一段" : "婚期已过"),
					React.createElement("button", { type: "button", className: "cs-sk-link", onClick: function () { prepOpenHook[1](!prepOpenHook[0]); } }, prepOpenHook[0] ? "收起" : "展开")),
				prepOpenHook[0] ? pv.sections.map(function (x, i) {
					return React.createElement("div", { key: i, className: "cs-sk-psec" + (x.state ? " is-" + x.state : "") },
						React.createElement("div", { className: "cs-sk-ptitle" }, React.createElement("b", null, x.title), React.createElement("span", null, range(x))),
						x.items.map(function (it) {
							return React.createElement("label", { key: it.id, className: "cs-sk-pitem" + (it.on ? " is-on" : "") },
								React.createElement("input", { type: "checkbox", checked: !!it.on, disabled: !b.can_edit || busy, onChange: function (e) {
									run("prep", { item: it.id, on: e.target.checked });
								} }),
								React.createElement("span", null, React.createElement("span", { className: "cs-sk-ptask" }, it.task + (it.on ? "（" + schedMD(it.at) + " " + it.by + "）" : "")),
									it.note ? React.createElement("small", null, it.note) : null));
						}));
				}) : null,
				prepOpenHook[0] && pv.foot ? React.createElement("p", { className: "cs-sk-none" }, pv.foot) : null) : null;

			// 当日流程表 (婚前会议 on): the template's timelines, the contacts filled from the booking; changed here, kept here.
			const dp = b.day_plan;
			const dayOn = dp && dp.from >= 0 && cur >= dp.from;
			const ds = dayHook[0];
			const dEdit = ds.edit;
			const setDay = function (o) { dayHook[1](Object.assign({}, ds, o)); };
			const sections = dEdit ? dEdit.sections : (dp ? dp.sections : []);
			const tab = Math.min(ds.tab, Math.max(0, sections.length - 1));
			const setRow = function (gi, ri, k, val) {
				const secs = JSON.parse(JSON.stringify(dEdit.sections));
				secs[tab].groups[gi].rows[ri][k] = val;
				setDay({ edit: Object.assign({}, dEdit, { sections: secs }) });
			};
			const dayCard = dayOn ? React.createElement("section", { className: "cs-sk-card cs-sk-day" },
				React.createElement("div", { className: "cs-sk-h" }, dp.title, React.createElement("span", { className: "cs-sk-count" }, dp.edited ? "改过 · " + dp.by : "按模板")),
				React.createElement("div", { className: "cs-sk-fold" },
					React.createElement("span", null, dp.sections.map(function (x) { return x.title; }).join(" · ")),
					React.createElement("button", { type: "button", className: "cs-sk-link", onClick: function () { setDay({ open: !ds.open, edit: null }); } }, ds.open ? "收起" : "展开")),
				ds.open ? React.createElement(React.Fragment, null,
					React.createElement("div", { className: "cs-sk-kv cs-sk-dcontacts" }, dp.contacts.map(function (c) {
						return [React.createElement("span", { key: c.label + "-l" }, c.label),
							dEdit ? React.createElement("input", { key: c.label, className: "cs-sc-in", value: dEdit.contacts[c.label] || "", onChange: function (e) {
								const o = Object.assign({}, dEdit.contacts); o[c.label] = e.target.value; setDay({ edit: Object.assign({}, dEdit, { contacts: o }) });
							} }) : React.createElement("span", { key: c.label }, c.value || "—")];
					})),
					React.createElement("div", { className: "cs-sk-dtabs", role: "tablist" }, sections.map(function (x, i) {
						return React.createElement("button", { key: i, type: "button", role: "tab", "aria-selected": i === tab, className: "cs-sk-dtab" + (i === tab ? " is-on" : ""), onClick: function () { setDay({ tab: i }); } }, x.title);
					})),
					(sections[tab] ? sections[tab].groups : []).map(function (g, gi) {
						return React.createElement("div", { key: gi, className: "cs-sk-dgroup" },
							g.title ? React.createElement("div", { className: "cs-sk-dgt" }, g.title) : null,
							g.rows.map(function (r, ri) {
								if (dEdit) return React.createElement("div", { key: ri, className: "cs-sk-drow is-edit" },
									["time", "dur", "item", "who", "note"].map(function (k) {
										return React.createElement("input", { key: k, className: "cs-sc-in", placeholder: { time: "时间", dur: "所需时间", item: "项目", who: "相关人员", note: "注意事项" }[k], value: r[k] || "",
											onChange: function (e) { setRow(gi, ri, k, e.target.value); } });
									}),
									React.createElement("textarea", { className: "cs-sc-in cs-sk-ta", rows: 2, placeholder: "具体内容", value: r.detail || "", onChange: function (e) { setRow(gi, ri, "detail", e.target.value); } }));
								return React.createElement("div", { key: ri, className: "cs-sk-drow" },
									React.createElement("div", { className: "cs-sk-dtime" }, React.createElement("b", null, r.time || ""), r.dur ? React.createElement("small", null, r.dur) : null),
									React.createElement("div", { className: "cs-sk-dbody" },
										React.createElement("div", { className: "cs-sk-ditem" }, r.item),
										r.detail ? React.createElement("div", { className: "cs-sk-ddetail" }, r.detail) : null,
										r.who ? React.createElement("div", { className: "cs-sk-dwho" }, String(r.who).split(/[、,，\/]+/).filter(Boolean).map(function (w, wi) { return React.createElement("span", { key: wi }, w.trim()); })) : null,
										r.note ? React.createElement("div", { className: "cs-sk-dnote" }, r.note) : null));
							}));
					}),
					b.can_edit ? (dEdit ? React.createElement("div", { className: "cs-sk-two" },
						React.createElement("button", { type: "button", className: "cs-sk-btn is-main", disabled: busy, onClick: function () {
							run("dayplan", { contacts: dEdit.contacts, sections: dEdit.sections }, "当日流程表存好了").then(function (j) { if (j.ok) setDay({ edit: null }); });
						} }, "保存"),
						React.createElement("button", { type: "button", className: "cs-sk-btn", onClick: function () { setDay({ edit: null }); } }, "取消"))
						: React.createElement("div", { className: "cs-sk-two" },
							React.createElement("button", { type: "button", className: "cs-sk-btn", onClick: function () {
								const o = {};
								dp.contacts.forEach(function (c) { o[c.label] = c.value; });
								setDay({ edit: { contacts: o, sections: JSON.parse(JSON.stringify(dp.sections)) } });
							} }, "编辑"),
							dp.edited ? React.createElement("button", { type: "button", className: "cs-sk-btn", onClick: function () {
								if (window.confirm("恢复成模板？这一场改过的时间和内容会清掉。")) run("dayplan", { reset: true }, "恢复成模板了");
							} }, "恢复模板") : null)) : null) : null) : null;

			const log = React.createElement("section", { className: "cs-sk-card cs-sk-log" },
				React.createElement("button", { type: "button", className: "cs-sk-logh", "aria-expanded": histHook[0], onClick: function () { histHook[1](!histHook[0]); } },
					React.createElement("span", null, "改动记录 · " + hist.length + " 条"),
					React.createElement("span", null, lastOne ? String(lastOne.at || "").slice(5, 16).replace("T", " ") + " " + (SCHED_DID[lastOne.do] || lastOne.do || "") : "")),
				histHook[0] ? React.createElement("ul", { className: "cs-sc-hist" }, hist.slice(0, 50).map(function (x, i) {
					return React.createElement("li", { key: i }, String(x.at || "").slice(5, 16).replace("T", " ") + " ", React.createElement("b", null, x.who), " " + x.what +
						(x.changes && x.changes.length ? "：" + x.changes.map(function (c) { return c.field + " " + (c.from || "空") + " → " + (c.to || "空"); }).join("；") : ""));
				})) : null);

			return React.createElement("div", { className: "cs-sk" }, bar(tools),
				React.createElement("div", { className: "cs-sk-scroll", ref: scrollRef }, head, notesCard, nowCard, dayCard, progress, prepCard, info, log));
		}
		// company-schedule-v2: 客户总表 for the team's meetings (the site's admin: not the calendar; a window of its own,
		// never for customers, laid out as their own spreadsheet: a row per booking, the site's columns, the header tones as
		// theirs). Only the bookings this person sees (every one for an admin); someone on none gets an empty sheet.
		// The whole window (it is wide); a row opens its booking in the column.
		function SchedTable(props) {
			const st = React.useState(null);
			const rev = sched.data ? sched.data.rev : 0;
			React.useEffect(function () {
				let live = true;
				schedCall("sheet", {}).then(function (j) { if (live) st[1](j); });
				return function () { live = false; };
			}, [rev]);
			React.useEffect(function () {
				const esc = function (e) { if (e.key === "Escape") props.close(); };
				window.addEventListener("keydown", esc);
				return function () { window.removeEventListener("keydown", esc); };
			}, []);
			const j = st[0];
			const cols = (j && j.columns) || [];
			const rows = (j && j.rows) || [];
			const cell = function (c, v, r) {
				if (c.from === "date") {
					const d = schedDate(v);
					return [React.createElement("b", { key: "d" }, d ? d.getFullYear() + "/" + (d.getMonth() + 1) + "/" + d.getDate() : v),
						React.createElement("small", { key: "w" }, d ? " 周" + SCHED_WEEK.charAt(d.getDay()) : ""),
						r.days_left != null ? React.createElement("small", { key: "l", className: "cs-st-left" }, r.days_left === 0 ? "就是今天" : r.days_left > 0 ? "还有 " + r.days_left + " 天" : (-r.days_left) + " 天前") : null];
				}
				return v;
			};
			return ReactDOM.createPortal(React.createElement("div", { className: "cs-st", role: "dialog", "aria-label": (j && j.title) || "总表" },
				React.createElement("div", { className: "cs-st-bar" },
					React.createElement("b", null, (j && j.title) || "总表"),
					React.createElement("span", null, j ? (j.ok === false ? (j.error || "打不开") : rows.length + " 场进行中 · " + schedLongDay(j.day)) : "正在读…"),
					React.createElement("span", { className: "cs-st-sp" }),
					React.createElement("button", { type: "button", className: "cs-st-close", onClick: props.close }, "关闭")),
				React.createElement("div", { className: "cs-st-wrap" },
					React.createElement("table", { className: "cs-st-t" },
						React.createElement("thead", null, React.createElement("tr", null, cols.map(function (c, i) {
							return React.createElement("th", { key: i, className: c.tone ? "is-" + c.tone : "", style: c.width ? { minWidth: c.width, width: c.width } : null }, c.label);
						}))),
						React.createElement("tbody", null, rows.map(function (r) {
							return React.createElement("tr", { key: r.id, className: (r.rush ? "is-rush " : "") + (r.status === "tentative" ? "is-tent" : ""), onClick: function () { props.open(r.id); } },
								cols.map(function (c, i) {
									const v = r.cells[i] || "";
									const gap = !v && c.from.indexOf("role:") === 0;
									return React.createElement("td", { key: i, className: (c.from === "date" ? "is-date" : "") + (gap ? " is-gap" : "") }, gap ? "未安排" : cell(c, v, r));
								}));
						}))),
					j && !rows.length ? React.createElement("p", { className: "cs-st-empty" }, "没有进行中的场次") : null)), document.body);
		}
		// company-schedule-v2: each person's work for the managers (the site's admin: what each one does today, how many
		// bookings each has in hand, to share them out evenly). Admins only (the server says so too).
		function SchedPlan(props) {
			const st = React.useState(null);
			const openHook = React.useState("");
			const rev = sched.data ? sched.data.rev : 0;
			React.useEffect(function () {
				let live = true;
				schedCall("plan", {}).then(function (j) { if (live) st[1](j); });
				return function () { live = false; };
			}, [rev]);
			const j = st[0];
			if (!j || !j.ok) return React.createElement("p", { className: "cs-today-empty" }, j ? (j.error || "读不到") : "正在读…");
			const busy = j.people.filter(function (x) { return x.count || x.items.length; });
			const idle = j.people.length - busy.length;
			return React.createElement("div", { className: "cs-sp" },
				busy.map(function (x) {
					const on = openHook[0] === x.login;
					return React.createElement("div", { key: x.login, className: "cs-sp-p" + (on ? " is-open" : "") },
						React.createElement("button", { type: "button", className: "cs-sc-row", onClick: function () { openHook[1](on ? "" : x.login); } },
							React.createElement("span", { className: "cs-sp-name" }, x.name),
							React.createElement("span", { className: "cs-sc-main" },
								React.createElement("div", { className: "cs-sc-sub" }, "在手 " + x.count + " 场" + (x.items.length ? " · 今天要做 " + x.items.length + " 件" : " · 今天没有到期的") + (x.late ? " · 已过 " + x.late : ""))),
							React.createElement("span", { className: "cs-sp-n" + (x.late ? " is-late" : "") }, String(x.items.length))),
						on ? React.createElement("div", { className: "cs-sp-detail" },
							x.items.length ? x.items.map(function (it) {
								return React.createElement("button", { key: it.booking + it.step, type: "button", className: "cs-sp-line", onClick: function () { props.open(it.booking); } },
									React.createElement("span", null, it.title + " · " + it.label),
									React.createElement("span", { className: it.late ? "is-late" : "" }, schedDueText(it)));
							}) : null,
							React.createElement("div", { className: "cs-sp-sub" }, "在手的场次"),
							x.bookings.map(function (bk) {
								return React.createElement("button", { key: bk.id, type: "button", className: "cs-sp-line", onClick: function () { props.open(bk.id); } },
									React.createElement("span", null, schedMD(bk.date) + " " + bk.title),
									React.createElement("span", null, bk.stage + (bk.roles.length ? " · " + bk.roles.join("、") : "")));
							})) : null);
				}),
				idle ? React.createElement("p", { className: "cs-today-empty" }, "另有 " + idle + " 人手上没有场次") : null);
		}
		function SchedToday(props) {
			const s = props.sched;
			const cfg = s.cfg;
			const data = s.data;
			const openHook = React.useState("");
			const sheetHook = React.useState("");
			const stageHook = React.useState("");
			const qHook = React.useState("");
			const tableHook = React.useState(false);
			// company-schedule-card-v2: a booking opened is the whole page (the list is not drawn under it); back, the list
			// is where it was.
			const scrollRef = React.useRef(null);
			const keptTop = React.useRef(0);
			React.useLayoutEffect(function () {
				if (!openHook[0] && scrollRef.current && keptTop.current) scrollRef.current.scrollTop = keptTop.current;
			}, [openHook[0], !!data]);
			if (!data) return React.createElement("div", { className: "cs-today" }, props.dateLine,
				React.createElement("p", { className: "cs-today-empty" }, s.err || "正在读档期…"));
			if (openHook[0]) return React.createElement(SchedSheet, { key: openHook[0], id: openHook[0], cfg: cfg, close: function () { openHook[1](""); } });
			const list = data.bookings || [];
			const live = list.filter(function (b) { return !b.archived; });
			const warnName = ((cfg.stages || []).filter(function (x) { return x.id === cfg.warn_before; })[0] || {}).name || "";
			const open = function (id) { keptTop.current = scrollRef.current ? scrollRef.current.scrollTop : 0; openHook[1](id); };
			const card = function (title, count, body, extra) {
				return React.createElement("section", { className: "cs-today-card" },
					React.createElement("h3", null, title, React.createElement("small", null, count ? String(count) : ""), extra || null), body);
			};
			const q = qHook[0].trim();
			let body;
			if (q) {
				const hits = list.filter(function (b) { return b.title.indexOf(q) >= 0 || Object.keys(b.fields).some(function (k) { return String(b.fields[k]).indexOf(q) >= 0; }); });
				body = card("找到的", hits.length, hits.length ? hits.map(function (b) { return React.createElement(SchedBookingRow, { key: b.id, b: b, open: open, cells: true, warnName: warnName }); })
					: React.createElement("p", { className: "cs-today-empty" }, "没有名字里有「" + q + "」的场次"));
			} else {
				const near = live.filter(function (b) { return b.days_left != null && b.days_left >= 0 && b.days_left <= (cfg.near_days || 7) && !b.complete; });
				const due = (data.due || []).slice().sort(function (a, b) { return (b.late || b.today ? 1 : 0) - (a.late || a.today ? 1 : 0) || (a.due < b.due ? -1 : a.due > b.due ? 1 : 0); });
				const dueRows = due.map(function (x) {
					return React.createElement("div", { key: x.booking + x.step, className: "cs-sc-row", role: "button", tabIndex: 0, onClick: function () { open(x.booking); } },
						React.createElement("span", { className: "cs-today-box" }),
						React.createElement("span", { className: "cs-sc-main" },
							React.createElement("div", { className: "cs-sc-t" }, x.title + " · " + x.label),
							React.createElement("div", { className: "cs-sc-sub" }, (x.who.length ? x.who.join("、") : "还没分人") + (x.date ? " · " + cfg.noun + " " + schedMD(x.date) : ""))),
						React.createElement("span", { className: "cs-sc-due" + (x.late ? " is-late" : x.today ? " is-today" : "") }, schedDueText(x)),
						x.assist_text ? React.createElement("button", { type: "button", className: "cs-sc-ask", onClick: function (e) { e.stopPropagation(); schedAsk(x.assist_text); } }, "让助手做") : null);
				});
				const taskRows = (props.taskDue || []).map(props.taskRow);
				const stages = cfg.stages || [];
				const counts = {};
				live.forEach(function (b) { counts[b.stage] = (counts[b.stage] || 0) + 1; });
				const stageOn = stageHook[0];
				const unassigned = data.unassigned || [];
				body = [
					card("最近的" + cfg.noun, near.length, near.length ? near.map(function (b) { return React.createElement(SchedBookingRow, { key: b.id, b: b, open: open, warnName: warnName }); })
						: React.createElement("p", { className: "cs-today-empty" }, (cfg.near_days || 7) + " 天内没有" + cfg.noun)),
					card("今天要做的", dueRows.length + taskRows.length, dueRows.length + taskRows.length ? dueRows.concat(taskRows) : React.createElement("p", { className: "cs-today-empty" }, "今天没有到期的事")),
					React.createElement(WbFollowCard, { key: "wb-follow" }),
					data.admin ? card("每人工作计划", "", React.createElement(SchedPlan, { open: open })) : null,
					data.admin && unassigned.length ? card("待分配", unassigned.length, live.filter(function (b) { return unassigned.indexOf(b.id) >= 0; }).map(function (b) {
						return React.createElement(SchedBookingRow, { key: b.id, b: b, open: open, warnName: warnName });
					})) : null,
					card("订单进度", live.length, React.createElement(React.Fragment, null,
						React.createElement("div", { className: "cs-sc-tabs" }, stages.map(function (st) {
							const n = counts[st.id] || 0;
							return React.createElement("button", { key: st.id, type: "button", className: "cs-sc-tab" + (stageOn === st.id ? " is-on" : "") + (n ? "" : " is-zero"),
								onClick: function () { stageHook[1](stageOn === st.id ? "" : st.id); } }, st.name, React.createElement("b", null, n));
						})),
						stageOn ? (live.filter(function (b) { return b.stage === stageOn; }).map(function (b) {
							return React.createElement(SchedBookingRow, { key: b.id, b: b, open: open, cells: true, warnName: warnName });
						})) : null,
						stageOn && !counts[stageOn] ? React.createElement("p", { className: "cs-today-empty" }, "没有停在这一步的") : null)),
					card("档期日历", "", React.createElement(SchedCal, { list: list, open: open, warnName: warnName })),
					props.verdict && props.verdict.length ? props.card("等我审批", props.verdict, "") : null
				];
			}
			return React.createElement("div", { className: "cs-today", ref: scrollRef },
				props.dateLine,
				React.createElement(BrowserCard, null),
				React.createElement("div", { className: "cs-sc-top" },
					React.createElement("input", { className: "cs-sc-q", type: "search", placeholder: "找客户（名字、场地…）", value: qHook[0], onChange: function (e) { qHook[1](e.target.value); } }),
					React.createElement("button", { type: "button", className: "cs-sc-btn", onClick: function () { sheetHook[1]("new"); } }, "＋ 新建"),
					data.admin ? React.createElement("button", { type: "button", className: "cs-sc-btn", onClick: function () { sheetHook[1]("import"); } }, "导入") : null,
					data.admin ? React.createElement("button", { type: "button", className: "cs-sc-btn", onClick: function () { sheetHook[1]("settings"); } }, "时限") : null,
					data.admin || list.length ? React.createElement("button", { type: "button", className: "cs-sc-btn", onClick: function () { tableHook[1](true); } }, "总表") : null),
				s.err ? React.createElement("p", { className: "cs-sc-err" }, s.err) : null,
				React.createElement.apply(null, [React.Fragment, null].concat(body)),
				React.createElement("p", { className: "cs-today-foot" }, "点一场看详情、推进、开文件夹；改动别人马上能看到"),
				sheetHook[0] === "new" ? React.createElement(SchedForm, { cfg: cfg, close: function (id) { sheetHook[1](""); if (id) open(id); } }) : null,
				sheetHook[0] === "import" ? React.createElement(SchedImport, { close: function () { sheetHook[1](""); } }) : null,
				sheetHook[0] === "settings" ? React.createElement(SchedSettings, { close: function () { sheetHook[1](""); } }) : null,
				tableHook[0] ? React.createElement(SchedTable, { close: function () { tableHook[1](false); }, open: function (id) { tableHook[1](false); open(id); } }) : null);
		}
		// 今天, the chat column's first page: what is due today or late, and what waits for my verdict.
		function TodayPane() {
			useShellPulse();
			const schedNow = useSched();
			const now = Date.now();
			const end = new Date();
			end.setHours(23, 59, 59, 999);
			const mine = lookOpenTasks();
			const due = mine.filter(function (t) { return t.due && t.due <= end.getTime() && !isAwaitingVerdict(t); })
				.sort(function (a, b) { return a.due - b.due; });
			const later = mine.filter(function (t) { return !(t.due && t.due <= end.getTime()) && !isAwaitingVerdict(t); }).slice(0, 5);
			const verdict = mine.filter(isAwaitingVerdict);
			function row(t) {
				const late = t.due && t.due < now;
				return React.createElement("button", { key: t.id, type: "button", className: "cs-today-row", onClick: function () { selectTask(t.id); } },
					React.createElement("span", { className: "cs-today-box" }),
					React.createElement("span", { className: "cs-today-t" }, t.title),
					React.createElement("span", { className: "cs-today-d" + (late ? " is-late" : "") }, t.due ? (late ? "已超期" : cardTime(t.due)) : (t.from || "")));
			}
			function card(title, list, empty) {
				return React.createElement("section", { className: "cs-today-card" },
					React.createElement("h3", null, title, React.createElement("small", null, list.length ? String(list.length) : "")),
					list.length ? list.map(row) : React.createElement("p", { className: "cs-today-empty" }, empty));
			}
			const d = new Date();
			const dateLine = React.createElement("div", { className: "cs-today-date" }, (d.getMonth() + 1) + " 月 " + d.getDate() + " 日 · 星期" + "日一二三四五六".charAt(d.getDay()));
			// company-schedule-v1: where the site has 档期, 今天 is its four blocks (the task cards due stay in 今天要做的).
			if (schedNow.on && schedNow.cfg) return React.createElement(SchedToday, { sched: schedNow, dateLine: dateLine, taskDue: due, taskRow: row, verdict: verdict, card: card });
			return React.createElement("div", { className: "cs-today" },
				dateLine,
				React.createElement(BrowserCard, null),
				card("今天要做的", due, "今天没有到期的事"),
				React.createElement(WbFollowCard, null),
				verdict.length ? card("等我审批", verdict, "") : null,
				later.length ? card("接下来", later, "") : null,
				React.createElement("p", { className: "cs-today-foot" }, "点一项打开任务卡；早报和通话纪要在「聊天」里"));
		}

		function fileKind(file) {
			const type = String(file.type || "");
			const name = String(file.name || "").toLowerCase();
			if (type.indexOf("video/") === 0 || /\.(mp4|mov|webm|mkv|m4v)$/.test(name)) return "视频";
			if (type.indexOf("image/") === 0 || /\.(png|jpe?g|gif|webp|svg|bmp)$/.test(name)) return "图片";
			return "文件";
		}
		function downloadFile(entry, taskId) {
			if (!entry) return;
			const save = function (blob) {
				const url = URL.createObjectURL(blob);
				const link = document.createElement("a");
				link.href = url;
				link.download = entry.name || "file";
				document.body.appendChild(link);
				link.click();
				link.remove();
				URL.revokeObjectURL(url);
			};
			if (entry.blob) {
				save(entry.blob);
				return;
			}
			const rel = String(entry.path || "").replace(/\\/g, "/");
			if (!rel || !taskId) return;
			loadTaskFileBlob(taskId, rel).then(save).catch(function (err) {
				mailboxErr = String(err && err.message || err);
				pulse();
			});
		}

		// Same as FILE_MAX in server/tickets.py.
		const TASK_FILE_MAX = 12 * 1024 * 1024;
		function uploadTaskFile(task, file) {
			if (!task || !file || !file.blob) return Promise.resolve(null);
			if (String(task.id).indexOf("tk-") !== 0) {
				file.meta = formatSize(file.blob.size || 0) + " · 先发给人再上传";
				return Promise.resolve(null);
			}
			if ((file.blob.size || 0) > TASK_FILE_MAX) {
				// The server refuses it; past ~12.7 MB it used to come back "ok" with nothing stored.
				file.meta = formatSize(file.blob.size || 0) + " · 超过 12 MB，没有上传";
				return Promise.reject(new Error("upload-size"));
			}
			file.meta = formatSize(file.blob.size || 0) + " · 上传中";
			return new Promise(function (resolve, reject) {
				const reader = new FileReader();
				reader.onerror = function () { reject(new Error("read-file")); };
				reader.onload = function () {
					const data = reader.result;
					let b64 = "";
					if (typeof data === "string") {
						const i = data.indexOf(",");
						b64 = i >= 0 ? data.slice(i + 1) : data;
					}
					mailboxApi({
						action: "upload",
						ticket: task.id,
						name: file.name,
						content: b64
					}).then(function (j) {
						file.meta = formatSize(file.blob.size || 0) + " · 已上传";
						const rows = (j && j.tickets) || [];
						for (let i = 0; i < rows.length; i++) {
							if (!rows[i] || rows[i].id !== task.id) continue;
							const found = (rows[i].files || []).filter(function (x) {
								return x && x.name === file.name && x.path;
							})[0];
							if (found) file.path = found.path;
							break;
						}
						resolve(j);
					}).catch(reject);
				};
				reader.readAsDataURL(file.blob);
			});
		}

		function harvestTaskNames(task) {
			const names = [];
			const rows = (task && task.files) || [];
			for (let i = 0; i < rows.length; i++) {
				const n = rows[i] && rows[i].name;
				if (n && n !== "assignment.md" && n !== "submit.md") names.push(n);
			}
			return names;
		}

		function submitTaskCard(task) {
			const blobs = ((task && task.files) || []).filter(function (f) { return f && f.blob; });
			let chain = Promise.resolve();
			for (let i = 0; i < blobs.length; i++) {
				chain = chain.then(function () { return uploadTaskFile(task, blobs[i]); });
			}
			return chain.then(function () {
				return mailboxApi({
					action: "submit",
					ticket: task.id,
					summary: task.summary || task.title,
					names: harvestTaskNames(task)
				});
			});
		}
		function formatSize(bytes) {
			if (bytes < 1024) return bytes + " B";
			if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
			return (bytes / (1024 * 1024)).toFixed(1) + " MB";
		}

		function b64ToBlob(b64, type) {
			const bin = atob(String(b64 || ""));
			const bytes = new Uint8Array(bin.length);
			for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
			return new Blob([bytes], { type: type || "application/octet-stream" });
		}

		function loadTaskFileBlob(taskId, rel) {
			return mailboxApi({
				action: "file",
				ticket: taskId,
				path: rel
			}).then(function (j) {
				if (!j || !j.content) throw new Error("file-empty");
				return b64ToBlob(j.content, j.type);
			});
		}

		function FileThumb(props) {
			const f = props.file;
			const taskId = props.taskId;
			const isPic = (f.kind === "图片") || /\.(jpe?g|png|webp|gif|bmp)$/i.test(String(f.name || ""));
			const srcHook = React.useState("");
			const src = srcHook[0];
			const setSrc = srcHook[1];
			const noteHook = React.useState(isPic && f.path && !f.blob ? "载入图片…" : "");
			const note = noteHook[0];
			const setNote = noteHook[1];
			React.useEffect(function () {
				if (!isPic) return undefined;
				if (f.blob) {
					const u = URL.createObjectURL(f.blob);
					setSrc(u);
					setNote("");
					return function () { URL.revokeObjectURL(u); };
				}
				const rel = String(f.path || "").replace(/\\/g, "/");
				if (!rel || !taskId) {
					setNote("");
					return undefined;
				}
				let dead = false;
				let made = "";
				setNote("载入图片…");
				loadTaskFileBlob(taskId, rel).then(function (blob) {
					if (dead) return;
					made = URL.createObjectURL(blob);
					setSrc(made);
					setNote("");
				}).catch(function (err) {
					if (dead) return;
					setNote("图片载入失败");
					mailboxErr = String(err && err.message || err);
				});
				return function () {
					dead = true;
					if (made) URL.revokeObjectURL(made);
				};
			}, [isPic, f.path, taskId, f.blob]);
			if (!isPic) return null;
			if (src) {
				return React.createElement("img", {
					className: "cs-file-thumb",
					src: src,
					alt: f.name,
					style: { width: "100%", maxHeight: "180px", objectFit: "cover", borderRadius: "6px", display: "block", marginBottom: "8px" }
				});
			}
			return note ? React.createElement("div", { className: "cs-row-m" }, note) : null;
		}

		function FileCard(props) {
			const f = props.file;
			const draft = props.draft;
			const onRemove = props.onRemove;
			return React.createElement("div", { className: "cs-card" },
				React.createElement(FileThumb, { file: f, taskId: props.taskId }),
				React.createElement("div", { className: "cs-cardrow cs-cardrow-file" },
					React.createElement("span", { className: "cs-file-name" }, f.name),
					React.createElement("div", { className: "cs-file-acts" },
						React.createElement("span", { className: "cs-kind" }, f.kind || "文件"),
						React.createElement(P.Button, {
							variant: "outline", size: "sm", type: "button",
							icon: React.createElement(P.IconDownloadOutline16, { size: 14 }),
							onClick: function (event) {
								event.stopPropagation();
								downloadFile(f, props.taskId);
							}
						}, "下载"),
						draft
							? React.createElement("button", {
								className: "cs-icon-btn",
								type: "button",
								"aria-label": "移除",
								onClick: onRemove
							}, React.createElement(P.IconCloseOutline16, { size: 14 }))
							: null
					)
				),
				f.meta ? React.createElement("div", { className: "cs-row-m" }, f.meta) : null
			);
		}

		function ComposerInjector(props) {
			useShellPulse();
			const inputActions = props.inputActions;
			const sessionId = props.sessionId;
			const input = props.input;
			const draftRef = React.useRef("");
			draftRef.current = input && input.draft ? input.draft : "";

			React.useEffect(function () {
				if (!sessionId) return;
				const title = liveSessionTitle();
				const changed = liveSession.id !== sessionId || liveSession.title !== title;
				liveSession = { id: sessionId, title: title };
				if (awaitingSessionForTaskId && sessionId !== awaitingFromSessionId) {
					claimAwaitingSession();
					pulse();
				} else if (changed) {
					pulse();
				}
			}, [sessionId]);

			React.useEffect(function () {
				if (!inputActions || !sessionId) return;
				const leftover = draftRef.current;
				if (leftover.indexOf("【交付报告】") === 0 || leftover.indexOf("【任务卡】") === 0) {
					inputActions.setDraft("");
				}
				if (wrappedSubmit && wrappedSubmit.has(inputActions)) return;
				if (wrappedSubmit) wrappedSubmit.add(inputActions);
				const origSubmit = inputActions.submit.bind(inputActions);
				const origSetDraft = inputActions.setDraft.bind(inputActions);
				inputActions.submit = function () {
					const question = draftRef.current;
					if (cardOpener && question.indexOf("开始处理任务卡 " + cardOpener.taskId) === 0) {
						const card = findTask(cardOpener.taskId);
						cardOpener = null;
						if (card && isOfficialSessionId(sessionId)) {
							bindSession(card, sessionId, card.title);
							linked = { sessionId: sessionId, taskId: card.id };
							pendingInjectTaskId = card.id;
							awaitingSessionForTaskId = null;
							awaitingFromSessionId = null;
						}
					}
					const task = findTask(pendingInjectTaskId || linked.taskId);
					if (task && taskOwnsSession(task, sessionId) && question.trim() && question.indexOf("【交付报告】") !== 0 && question.indexOf("【任务卡】") !== 0) {
						origSetDraft(packQuestion(task, question));
						linked = { sessionId: sessionId, taskId: task.id };
					}
					origSubmit();
				};
			}, [sessionId, inputActions]);

			React.useEffect(function () {
				const root = document.querySelector("[data-conversation-scroll]");
				if (!root) return undefined;
				const stripPrefix = function (text) {
					if (text.indexOf("【交付报告】") === 0 || text.indexOf("【任务卡】") === 0) {
						const mark = text.indexOf("【用户提问】");
						if (mark < 0) return null;
						return text.slice(mark + "【用户提问】".length).replace(/^\n+/, "");
					}
					return null;
				};
				const strip = function () {
					const nodes = root.querySelectorAll("p, li, div, span");
					for (let i = 0; i < nodes.length; i++) {
						const el = nodes[i];
						if (el.childElementCount > 0) continue;
						const next = stripPrefix(el.textContent || "");
						if (next != null) el.textContent = next;
					}
				};
				// The agent writes the report into the card itself (task_card update);
				// nothing is scraped from its answer any more.
				const collect = function () { strip(); };
				const mo = new MutationObserver(collect);
				mo.observe(root, { childList: true, subtree: true, characterData: true });
				collect();
				return function () { mo.disconnect(); };
			}, [sessionId]);

			return null;
		}

		// company-task-card-look-v2. The task card panel, top to bottom:
		// title + who + progress, 任务内容, 关联会话 (the sessions working on it),
		// 交付物 (task folder + files), 汇报, 审批, 动态, and one footer with the
		// next step for this person in this state.
		const CARD_STEPS = [
			{ id: "work", label: "进行中" },
			{ id: "review", label: "待审批" },
			{ id: "done", label: "已通过" }
		];
		function isLocalDraft(task) {
			return /^t\d{10,}$/.test(String(task && task.id || ""));
		}
		function stateBadge(state) {
			if (state === "已通过") return badge("已通过", "ok", true);
			if (state === "已作废") return badge("已作废", "err", true);
			if (state === "未通过") return badge("被打回", "err", true);
			if (state === "待审批" || state === "待批示") return badge("待审批", "warn", true);
			return badge("进行中", "brand", true);
		}
		function mayOf(task) {
			if (task && task.may) return task.may;
			const draft = isDraft(task) || task.state === "未通过";
			return {
				edit_assignment: canEditAssignment(task),
				edit_summary: canEditSummary(task),
				submit: canEditSummary(task) && draft,
				withdraw: isSubmitter(task) && (isAwaitingVerdict(task) || task.state === "未通过"),
				review: canReviewTask(task),
				files: draft,
				archive_all: false
			};
		}
		function cardTime(v) {
			const n = Number(v) || 0;
			if (!n) return typeof v === "string" ? v : "";
			const d = new Date(n);
			const now = new Date();
			const pad = function (x) { return String(x).padStart(2, "0"); };
			const hm = pad(d.getHours()) + ":" + pad(d.getMinutes());
			if (d.toDateString() === now.toDateString()) return "今天 " + hm;
			const y = new Date(now.getTime() - 86400000);
			if (d.toDateString() === y.toDateString()) return "昨天 " + hm;
			return (d.getMonth() + 1) + "月" + d.getDate() + "日 " + hm;
		}
		function whoChip(login) {
			const p = personOf(login) || { login: login };
			return el("span", { className: "cs-tc-who" }, personAvatar(p), displayName(p) || login || "—");
		}
		// Save one text field of a card on the server. Older servers that do not
		// know "edit" keep the text in the local draft until the card is handed in.
		function saveCardField(task, field, value) {
			if (field === "summary") contentDrafts[task.id] = value;
			else assignmentDrafts[task.id] = value;
			task[field] = value;
			pulse();
			if (isLocalDraft(task) || typeof fetch !== "function") return Promise.resolve(false);
			const body = { action: "edit", ticket: task.id };
			body[field] = value;
			return mailboxApi(body).then(function () {
				if (field === "summary") delete contentDrafts[task.id];
				else delete assignmentDrafts[task.id];
				return true;
			}, function () { return false; });
		}
		function issuableTo() {
			const me = deskSelf();
			const login = mailboxLogin || (me && me.login) || "";
			return livePeople().filter(function (p) {
				if (p.login === login) return true;
				if (shellRole === "admin") return true;
				if (shellRole === "director") return me && p.dept === me.dept && p.role !== "admin";
				return false;
			});
		}

		function CardText(props) {
			const task = props.task;
			const field = props.field;
			const stored = String(task[field] || "");
			const hook = React.useState(stored);
			const savedHook = React.useState("");
			React.useEffect(function () { hook[1](stored); }, [task.id, stored]);
			if (!props.editable) {
				return el("div", { className: "cs-tc-read" + (stored ? "" : " is-empty") }, stored || props.emptyText || "（空）");
			}
			return el("div", null,
				el("textarea", {
					className: "cs-tc-text",
					rows: props.rows || 4,
					placeholder: props.placeholder || "",
					value: hook[0],
					onChange: function (e) { hook[1](e.target.value); savedHook[1](""); },
					onBlur: function () {
						const next = hook[0];
						if (next === stored) return;
						saveCardField(task, field, next).then(function (ok) { savedHook[1](ok ? "已保存" : "已暂存在本机"); });
					}
				}),
				el("div", { className: "cs-tc-hint" }, savedHook[0] ? el("span", { className: "cs-tc-saved" }, savedHook[0]) : (props.hint || null))
			);
		}

		function CardSection(props) {
			return el("section", { className: "cs-tc-sec" },
				el("div", { className: "cs-tc-sh" },
					el("span", { className: "cs-tc-st" }, props.title),
					props.aside ? el("span", { className: "cs-tc-sx" }, props.aside) : null
				),
				props.children
			);
		}

		function CardSteps(props) {
			const s = props.state;
			const at = s === "已通过" ? 2 : (s === "待审批" || s === "待批示" || s === "未通过") ? 1 : 0;
			const out = [];
			CARD_STEPS.forEach(function (step, i) {
				let cls = "cs-tc-step";
				let label = step.label;
				if (i < at || (i === at && s === "已通过")) cls += " is-done";
				else if (i === at) {
					if (s === "未通过") { cls += " is-bad"; label = "被打回"; }
					else cls += " is-now";
				}
				if (i > 0) out.push(el("span", { key: "l" + i, className: "cs-tc-line" + (i <= at ? " is-done" : "") }));
				out.push(el("span", { key: step.id, className: cls }, el("i"), label));
			});
			return el("div", { className: "cs-tc-steps", "aria-label": "进度" }, out);
		}

		// A session's name as the session list shows it now (sessions are renamed
		// after their first turn), falling back to the name stored on the card.
		function sessionTitleOf(sid, stored) {
			const snap = sessionListFn() || {};
			const row = (snap.byId || {})[sid] || null;
			const live = row && (row.displayTitle || row.title);
			if (live) return String(live);
			if (stored && String(stored).indexOf("会话 session-") !== 0) return String(stored);
			return "未命名会话";
		}
		function CardSessions(props) {
			const task = props.task;
			ensureSessions(task);
			const live = liveSession.id;
			const liveBound = !!(live && task.sessionIds.indexOf(live) >= 0);
			const done = task.state === "已通过";
			const rows = task.sessions.map(function (s) {
				const here = live && s.id === live;
				return el("div", {
					key: s.id,
					className: "cs-tc-item is-link",
					title: "打开这个会话",
					onClick: function () {
						pendingInjectTaskId = task.id;
						linked = { sessionId: s.id, taskId: task.id };
						if (isOfficialSessionId(s.id) && liveSession.id !== s.id) {
							try { openSessionFn(s.id); } catch (err) {}
						}
						pulse();
					}
				},
					el("span", { className: "cs-tc-ico" + (here ? " is-live" : "") }, "会"),
					el("div", { className: "cs-tc-item-main" },
						el("div", { className: "cs-tc-item-t" }, sessionTitleOf(s.id, s.title)),
						el("div", { className: "cs-tc-item-d" },
							[displayName(personOf(s.account)) || s.account, cardTime(s.at) || s.when, here ? "正在看" : ""].filter(Boolean).join(" · "))
					),
					btn("取消关联", {
						small: true,
						tone: "ghost",
						onClick: function (e) { e.stopPropagation(); unbindSession(task, s.id); }
					})
				);
			});
			return el(CardSection, { title: "关联会话", aside: rows.length ? rows.length + " 个" : null },
				rows.length
					? el("div", { className: "cs-tc-list" }, rows)
					: el("div", { className: "cs-tc-list" }, el("div", { className: "cs-tc-empty" }, "还没有会话在处理这张卡")),
				done ? null : el("div", { className: "cs-tc-row" },
					btn("新建会话处理", {
						small: true,
						tone: "primary",
						disabled: isLocalDraft(task),
						onClick: function () { startCardSession(task); }
					}),
					live && !liveBound ? btn("关联当前会话", {
						small: true,
						disabled: isLocalDraft(task),
						onClick: function () { hangLiveOnTask(task, live); }
					}) : null
				),
				el("div", { className: "cs-tc-hint" }, "关联的会话里，智能体能读这张卡、看其他关联会话的记录、把产出存进任务文件夹、替你写汇报。提交和审批只能由人来点。")
			);
		}

		function CardFiles(props) {
			const task = props.task;
			const may = mayOf(task);
			const inputRef = React.useRef(null);
			const copiedHook = React.useState(false);
			const shown = (task.files || []).map(function (f, index) { return { file: f, index: index }; })
				.filter(function (row) { return !isStubAssignmentFile(row.file); });
			const addFiles = function (list) {
				if (!list || !list.length) return;
				const added = [];
				for (let i = 0; i < list.length; i++) {
					const file = list[i];
					if ((file.size || 0) > TASK_FILE_MAX) {
						mailboxErr = "「" + file.name + "」超过 12 MB，没有上传。大文件请存进任务文件夹";
						continue;
					}
					const kind = fileKind(file);
					added.push({ name: file.name, kind: kind, meta: formatSize(file.size) + " · 上传中", blob: file });
				}
				if (!added.length) { pulse(); return; }
				task.files = task.files.concat(added);
				pulse();
				let chain = Promise.resolve();
				added.forEach(function (row) { chain = chain.then(function () { return uploadTaskFile(task, row); }); });
				chain.then(function () { pulse(); }).catch(function (err) {
					mailboxErr = String(err && err.message || err);
					added.forEach(function (row) {
						if (String(row.meta || "").indexOf("上传中") >= 0) row.meta = formatSize((row.blob && row.blob.size) || 0) + " · 上传失败";
					});
					pulse();
				});
			};
			return el(CardSection, { title: "交付物", aside: shown.length ? shown.length + " 个文件" : null },
				task.folder ? el("div", { className: "cs-tc-folder", title: task.folder },
					el("span", null, "任务文件夹"),
					el("code", null, task.folder),
					btn(copiedHook[0] ? "已复制" : "复制", {
						small: true,
						tone: "ghost",
						onClick: function () {
							try {
								navigator.clipboard.writeText(task.folder);
								copiedHook[1](true);
								setTimeout(function () { copiedHook[1](false); }, 1500);
							} catch (err) {}
						}
					})
				) : null,
				shown.length
					? el("div", { className: "cs-tc-files" }, shown.map(function (row) {
						return el(FileCard, {
							key: (row.file.path || row.file.name) + "-" + row.index,
							file: row.file,
							taskId: task.id,
							draft: may.files && row.file.kind !== "任务文件夹",
							onRemove: function () {
								const gone = task.files[row.index];
								task.files = task.files.filter(function (_x, i) { return i !== row.index; });
								rememberFiles(task);
								persistDetach(task, gone);
								pulse();
							}
						});
					}))
					: el("div", { className: "cs-tc-list" }, el("div", { className: "cs-tc-empty" }, "还没有交付物")),
				may.files ? el("div", { className: "cs-tc-row" },
					el("input", {
						ref: inputRef,
						className: "cs-file-in",
						type: "file",
						multiple: true,
						onChange: function (e) { addFiles(e.target.files); e.target.value = ""; }
					}),
					btn("上传文件", { small: true, disabled: isLocalDraft(task), onClick: function () { if (inputRef.current) inputRef.current.click(); } })
				) : null,
				el("div", { className: "cs-tc-hint" }, "存进任务文件夹的文件会自动列在这里，不用手动上传。")
			);
		}

		function CardReport(props) {
			const task = props.task;
			const may = mayOf(task);
			ensureSessions(task);
			const canDraft = may.edit_summary && task.sessions.length > 0;
			return el(CardSection, { title: "汇报", aside: task.submitted_at ? "提交于 " + cardTime(task.submitted_at) : null },
				el(CardText, {
					task: task,
					field: "summary",
					editable: may.edit_summary,
					rows: 5,
					placeholder: "做了什么、结果在哪、还有什么要说明",
					emptyText: "还没写汇报",
					hint: may.edit_summary ? "离开输入框自动保存。" : null
				}),
				canDraft ? el("div", { className: "cs-tc-row" },
					btn("让智能体起草", {
						small: true,
						onClick: function () {
							const sid = (liveSession.id && task.sessionIds.indexOf(liveSession.id) >= 0) ? liveSession.id : task.sessionIds[0];
							pendingInjectTaskId = task.id;
							linked = { sessionId: sid, taskId: task.id };
							const ask = "请根据这张任务卡的要求和已经完成的工作起草汇报：做了什么、交付物在哪、还有什么要说明。写好后用 task_card 的 update 写进卡里。";
							const put = function () { insertDeskTextFn(ask, sid); };
							if (liveSession.id !== sid) {
								try { openSessionFn(sid); } catch (err) {}
								setTimeout(put, 900);
							} else put();
						}
					})
				) : null
			);
		}

		function CardReview(props) {
			const task = props.task;
			if (!task.verdict || isAwaitingVerdict(task)) return null;
			const ok = task.state === "已通过";
			return el(CardSection, { title: "审批" },
				el("div", { className: "cs-tc-stamp " + (ok ? "is-ok" : "is-bad") },
					el("b", null, (ok ? "已通过" : "被打回") + " · " + (displayName(personOf(task.approver)) || task.approver || "审批人") + (task.verdict_at ? " · " + cardTime(task.verdict_at) : "")),
					task.verdict
				)
			);
		}

		function CardEvents(props) {
			const rows = (props.task.events || []).slice(-8).reverse();
			if (!rows.length) return null;
			return el(CardSection, { title: "动态" },
				el("ul", { className: "cs-tc-events" }, rows.map(function (e, i) {
					return el("li", { key: i }, el("b", null, displayName(personOf(e.who)) || e.who), " " + e.what, el("span", null, cardTime(e.t)));
				}))
			);
		}

		// company-ticket-follow-v1: due time, hand to someone else, cancel (issuer / admin), comments (anyone who sees the card).
		function dueInputValue(ms) {
			const n = Number(ms) || 0;
			if (!n) return "";
			const d = new Date(n);
			const pad = function (x) { return String(x).padStart(2, "0"); };
			return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
		}
		function CardFollow(props) {
			const task = props.task;
			const may = mayOf(task);
			const dueHook = React.useState(dueInputValue(task.due));
			const toHook = React.useState("");
			const reasonHook = React.useState("");
			const busyHook = React.useState(false);
			const errHook = React.useState("");
			React.useEffect(function () { dueHook[1](dueInputValue(task.due)); toHook[1](""); reasonHook[1](""); errHook[1](""); }, [task.id, task.due]);
			if (!may.set_due && !may.reassign && !may.cancel) return null;
			function run(body) {
				busyHook[1](true);
				errHook[1]("");
				mailboxApi(Object.assign({ ticket: task.id }, body)).then(function () { busyHook[1](false); pulse(); }, function (err) {
					busyHook[1](false);
					errHook[1](peopleErr(err && err.message));
				});
			}
			const people = issuableTo().filter(function (p) { return p.login !== task.to; });
			return el(CardSection, { title: "跟进" },
				may.set_due ? el("div", { className: "cs-tc-actions" },
					el("span", null, "截止"),
					el("input", { className: "cs-input", type: "date", value: dueHook[0], onChange: function (e) { dueHook[1](e.target.value); } }),
					btn("保存", { small: true, disabled: busyHook[0] || dueHook[0] === dueInputValue(task.due), onClick: function () { run({ action: "set-due", due: dueHook[0] }); } }),
					task.due ? btn("清除", { small: true, tone: "ghost", disabled: busyHook[0], onClick: function () { run({ action: "set-due", due: "" }); } }) : null
				) : null,
				may.reassign && people.length ? el("div", { className: "cs-tc-actions" },
					el("span", null, "改派给"),
					selectBox(toHook[0], [{ value: "", label: "选人" }].concat(people.map(function (p) { return { value: p.login, label: displayName(p) || p.login }; })), function (v) { toHook[1](v); }),
					btn("改派", { small: true, disabled: busyHook[0] || !toHook[0], onClick: function () { run({ action: "reassign", to: toHook[0] }); } })
				) : null,
				may.cancel ? el("div", { className: "cs-tc-actions" },
					el("input", { className: "cs-input", placeholder: "作废原因（必填）", value: reasonHook[0], onChange: function (e) { reasonHook[1](e.target.value); } }),
					btn("作废", { small: true, tone: "danger", disabled: busyHook[0] || !reasonHook[0].trim(), onClick: function () { run({ action: "cancel", reason: reasonHook[0].trim() }); } })
				) : null,
				errHook[0] ? el("div", { className: "cs-tc-err" }, errHook[0]) : null
			);
		}
		function CardComments(props) {
			const task = props.task;
			const textHook = React.useState("");
			const busyHook = React.useState(false);
			const errHook = React.useState("");
			React.useEffect(function () { textHook[1](""); errHook[1](""); }, [task.id]);
			if (isLocalDraft(task)) return null;
			const rows = (task.comments || []).slice(-30);
			function send() {
				const text = textHook[0].trim();
				if (!text) return;
				busyHook[1](true);
				errHook[1]("");
				mailboxApi({ action: "comment", ticket: task.id, text: text }).then(function () {
					busyHook[1](false);
					textHook[1]("");
					pulse();
				}, function (err) {
					busyHook[1](false);
					errHook[1](peopleErr(err && err.message));
				});
			}
			return el(CardSection, { title: "留言", aside: rows.length ? rows.length + " 条" : null },
				rows.length ? el("ul", { className: "cs-tc-events" }, rows.map(function (c, i) {
					return el("li", { key: i }, el("b", null, displayName(personOf(c.who)) || c.who), " " + c.text, el("span", null, cardTime(c.t)));
				})) : null,
				el("div", { className: "cs-tc-actions" },
					el("textarea", { className: "cs-tc-text", rows: 2, placeholder: "留言不改变卡片状态，下达人和负责人都能看到", value: textHook[0], onChange: function (e) { textHook[1](e.target.value); } }),
					btn(busyHook[0] ? "发送中…" : "留言", { small: true, tone: "primary", disabled: busyHook[0] || !textHook[0].trim(), onClick: send })
				),
				errHook[0] ? el("div", { className: "cs-tc-err" }, errHook[0]) : null
			);
		}

		function NewCardForm(props) {
			const task = props.task;
			const people = issuableTo();
			const me = mailboxLogin || ((deskSelf() || {}).login) || "";
			const titleHook = React.useState(task.title && task.title !== "未命名报告" ? task.title : "");
			const toHook = React.useState(task.toLogin || me);
			const textHook = React.useState(task.assignment || "");
			const newDueHook = React.useState("");
			const busyHook = React.useState(false);
			const errHook = React.useState("");
			function create() {
				const title = titleHook[0].trim();
				if (!title) { errHook[1]("先写任务名称"); return; }
				busyHook[1](true);
				errHook[1]("");
				task.title = title;
				task.assignment = textHook[0].trim();
				mailboxApi({ action: "issue", to: toHook[0] || me, title: title, assignment: task.assignment || title, due: newDueHook[0] }).then(function (j) {
					busyHook[1](false);
					const tid = j && j.ticket;
					if (!tid) return;
					const card = findTask(tid) || task;
					if (task.pendingSession) {
						bindSession(card, task.pendingSession.id, task.pendingSession.title);
						linked = { sessionId: task.pendingSession.id, taskId: tid };
						task.pendingSession = null;
					}
					selectTask(tid);
					pulse();
				}, function (err) {
					busyHook[1](false);
					errHook[1](peopleErr(err && err.message));
				});
			}
			return el("div", { className: "cs-tc-form" },
				el("label", { className: "cs-field" }, el("span", null, "任务名称"),
					el("input", { className: "cs-input", autoFocus: true, maxLength: 80, value: titleHook[0], placeholder: "例如 10 月新品口播脚本", onChange: function (e) { titleHook[1](e.target.value); } })),
				el("label", { className: "cs-field" }, el("span", null, "负责人"),
					selectBox(toHook[0], people.map(function (p) {
						return { value: p.login, label: (displayName(p) || p.login) + (p.login === me ? "（我自己）" : "") };
					}), function (v) { toHook[1](v); }, people.length <= 1)),
				el("label", { className: "cs-field" }, el("span", null, "任务内容"),
					el("textarea", { className: "cs-tc-text", rows: 6, value: textHook[0], placeholder: "要做什么、做到什么程度、交付什么", onChange: function (e) { textHook[1](e.target.value); } })),
				el("label", { className: "cs-field" }, el("span", null, "截止日期"),
					el("input", { className: "cs-input", type: "date", value: newDueHook[0], onChange: function (e) { newDueHook[1](e.target.value); } })),
				el("div", { className: "cs-tc-actions" },
					el("p", { className: "cs-tc-note" }, task.pendingSession ? "创建后会关联当前会话。" : "创建后可以新建会话来处理它。"),
					btn("取消", { tone: "ghost", onClick: function () { dropLocalDraft(task); } }),
					btn(busyHook[0] ? "正在创建…" : (toHook[0] && toHook[0] !== me ? "下达任务" : "创建任务卡"), { tone: "primary", disabled: busyHook[0], onClick: create })
				),
				errHook[0] ? el("div", { className: "cs-tc-err" }, errHook[0]) : null
			);
		}
		function dropLocalDraft(task) {
			for (let i = 0; i < TASKS.length; i++) {
				if (TASKS[i] === task) { TASKS.splice(i, 1); break; }
			}
			selectTask(null);
			pulse();
		}

		function CardFoot(props) {
			const task = props.task;
			const may = mayOf(task);
			const reasonHook = React.useState(verdictDrafts[task.id] || "");
			const busyHook = React.useState(false);
			const errHook = React.useState("");
			React.useEffect(function () { reasonHook[1](verdictDrafts[task.id] || ""); errHook[1](""); }, [task.id]);
			function run(p) {
				busyHook[1](true);
				errHook[1]("");
				p.then(function () { busyHook[1](false); pulse(); }, function (err) {
					busyHook[1](false);
					errHook[1](peopleErr(err && err.message));
				});
			}
			const err = errHook[0] ? el("div", { className: "cs-tc-err" }, errHook[0]) : null;
			if (isAwaitingVerdict(task) && may.review) {
				const reason = reasonHook[0];
				return el("div", { className: "cs-tc-foot" },
					el("textarea", {
						className: "cs-tc-text",
						rows: 2,
						placeholder: "审批意见（打回时必填）",
						value: reason,
						onChange: function (e) { verdictDrafts[task.id] = e.target.value; reasonHook[1](e.target.value); }
					}),
					el("div", { className: "cs-tc-actions" },
						el("p", { className: "cs-tc-note" }, "通过后任务卡自动归档。"),
						btn("打回", { tone: "danger", disabled: busyHook[0] || !reason.trim(), onClick: function () {
							run(mailboxApi({ action: "verdict", ticket: task.id, passed: false, reason: reason.trim() }));
						} }),
						btn("通过", { tone: "primary", disabled: busyHook[0], onClick: function () {
							run(mailboxApi({ action: "verdict", ticket: task.id, passed: true, reason: reason.trim() }));
						} })
					),
					err
				);
			}
			if (isAwaitingVerdict(task)) {
				return el("div", { className: "cs-tc-foot" },
					el("div", { className: "cs-tc-actions" },
						el("p", { className: "cs-tc-note" }, "已提交，等待审批。"),
						may.withdraw ? btn("撤回修改", { disabled: busyHook[0], onClick: function () {
							run(mailboxApi({ action: "withdraw", ticket: task.id }));
						} }) : null
					),
					err
				);
			}
			if (may.submit) {
				const ready = String(task.summary || contentDrafts[task.id] || "").trim().length > 0;
				return el("div", { className: "cs-tc-foot" },
					el("div", { className: "cs-tc-actions" },
						el("p", { className: "cs-tc-note" }, ready
							? (task.state === "未通过" ? "按审批意见改好后再提交。" : "汇报和交付物会一起交给审批人。")
							: "先写好汇报再提交。"),
						btn(busyHook[0] ? "正在提交…" : "提交验收", { tone: "primary", disabled: busyHook[0] || !ready, onClick: function () {
							run(submitTaskCard(task));
						} })
					),
					err
				);
			}
			if (task.state === "已通过") return null;
			return el("div", { className: "cs-tc-foot" },
				el("div", { className: "cs-tc-actions" },
					el("p", { className: "cs-tc-note" }, "由 " + (displayName(personOf(task.to)) || task.to || "负责人") + " 处理中。")
				)
			);
		}

		function CardPanel(props) {
			const task = props.task;
			useShellPulse();
			const may = mayOf(task);
			const local = isLocalDraft(task);
			const titleEditable = !local && may.edit_assignment;
			const titleHook = React.useState(task.title || "");
			React.useEffect(function () { titleHook[1](task.title || ""); }, [task.id, task.title]);
			return el("div", { className: "cs-tc" },
				el("div", { className: "cs-tc-head" },
					el("div", { className: "cs-tc-top" },
						local
							? el("div", { className: "cs-tc-title", style: { cursor: "default" } }, "新建任务卡")
							: el("input", {
								className: "cs-tc-title",
								readOnly: !titleEditable,
								value: titleHook[0],
								"aria-label": "任务名称",
								onChange: function (e) { titleHook[1](e.target.value); },
								onBlur: function () {
									const next = titleHook[0].trim();
									if (!next || next === task.title) { titleHook[1](task.title || ""); return; }
									task.title = next;
									persistTitle(task, next);
									pulse();
								},
								onKeyDown: function (e) { if (e.key === "Enter") e.currentTarget.blur(); }
							}),
						el(P.Tooltip, { label: "关闭", delayMs: 500 },
							el("button", { className: "cs-icon-btn", type: "button", "aria-label": "关闭", onClick: function () { selectTask(null); } },
								el(P.IconCloseOutline16, { size: 14 })))
					),
					local ? null : el("div", { className: "cs-tc-meta" },
						stateBadge(task.state),
						task.from && task.from !== task.to
							? el("span", { className: "cs-tc-who" }, whoChip(task.from), el("span", { className: "cs-tc-arrow" }, "→"), whoChip(task.to))
							: whoChip(task.to || task.from),
						el("span", null, cardTime(task.created_at) || task.when || ""),
						task.due ? el("span", { className: "cs-tc-due" + (task.overdue ? " cs-tc-due-late" : ""), style: { color: task.overdue ? "#c0392b" : undefined, fontWeight: task.overdue ? 600 : undefined } },
							(task.overdue ? "已超期 · 截止 " : "截止 ") + cardTime(task.due)) : null
					),
					local ? null : el(CardSteps, { state: task.state })
				),
				el("div", { className: "cs-tc-body" },
					local
						? el(NewCardForm, { task: task })
						: [
							el(CardSection, { key: "a", title: "任务内容" },
								el(CardText, { task: task, field: "assignment", editable: may.edit_assignment, rows: 4, placeholder: "要做什么、做到什么程度", emptyText: "没有写任务内容" })),
							el(CardFollow, { key: "d", task: task }),
							el(CardSessions, { key: "s", task: task }),
							el(CardFiles, { key: "f", task: task }),
							el(CardReport, { key: "r", task: task }),
							el(CardReview, { key: "v", task: task }),
							el(CardComments, { key: "c", task: task }),
							el(CardEvents, { key: "e", task: task })
						]
				),
				local ? null : el(CardFoot, { task: task })
			);
		}

		function TaskInspector() {
			const id = useSelectedId();
			useShellPulse();
			const tabHook = React.useState("overview");
			const tab = tabHook[0];
			const setTab = tabHook[1];
			React.useEffect(function () {
				setTab("overview");
			}, [id]);
			const widthHook = React.useState(inspectorWidth);
			const width = widthHook[0];
			const setWidth = widthHook[1];
			const dragHook = React.useState(false);
			const dragging = dragHook[0];
			const setDragging = dragHook[1];
			const drag = React.useRef(null);

			// Make room in the conversation column for exactly as wide as we are.
			React.useEffect(function () {
				syncTaskComposer(id !== null);
				return function () { syncTaskComposer(false); };
			}, [id]);

			React.useEffect(function () {
				if (id === null) {
					undock();
					return;
				}
				dockAt(width, !dragging);
			}, [id, width, dragging]);

			// Give the room back if this row is unloaded (HMR, plugin disable).
			React.useEffect(function () {
				return function () { undock(); };
			}, []);

			React.useEffect(function () {
				const onMove = function (event) {
					if (drag.current === null) return;
					inspectorWidth = clampWidth(drag.current.startWidth + (event.clientX - drag.current.startX));
					setWidth(inspectorWidth);
				};
				const onUp = function () {
					if (drag.current === null) return;
					drag.current = null;
					setDragging(false);
				};
				document.addEventListener("pointermove", onMove);
				document.addEventListener("pointerup", onUp);
				return function () {
					document.removeEventListener("pointermove", onMove);
					document.removeEventListener("pointerup", onUp);
				};
			}, []);

			React.useEffect(function () {
				const pass = document.querySelector("[data-company-shell=overlay-pass]");
				const host = pass && pass.parentElement;
				let saved = null;
				if (host instanceof HTMLElement) {
					saved = {
						value: host.style.getPropertyValue("pointer-events"),
						priority: host.style.getPropertyPriority("pointer-events")
					};
					host.style.setProperty("pointer-events", "none");
				}
				return function () {
					if (host instanceof HTMLElement && saved) {
						if (saved.value === "") host.style.removeProperty("pointer-events");
						else host.style.setProperty("pointer-events", saved.value, saved.priority);
					}
				};
			}, [id]);

			if (id === null) {
				return React.createElement("div", { "data-company-shell": "overlay-pass" });
			}
			let task = null;
			for (let i = 0; i < TASKS.length; i++) {
				if (TASKS[i].id === id) task = TASKS[i];
			}
			if (task === null) {
				return React.createElement("div", { "data-company-shell": "overlay-pass" });
			}

			return React.createElement("div", {
				"data-company-shell": "overlay-pass",
				style: { position: "fixed", inset: 0, zIndex: 5, pointerEvents: "none" }
			},
			React.createElement("div", {
				className: "cs-insp" + (dragging ? " cs-insp-drag" : ""),
				style: { width: width + "px" },
				"data-company-shell": "inspector"
			},
				React.createElement(Style, null),

				React.createElement("div", {
					className: "cs-insp-grip",
					title: "拖动改变宽度",
					onPointerDown: function (event) {
						drag.current = { startX: event.clientX, startWidth: width };
						setDragging(true);
						event.preventDefault();
					}
				}),

				React.createElement(CardPanel, { task: task })
			)
			);
		}

		// The site's brand occupies the three official brand seats (sidebar mark, sidebar
		// name, hero mark). An image is painted as a CSS mask so the ink follows
		// --dsw-alias-label-primary (the same dark gray the rest of the chrome uses); with no
		// image the name is set in that colour instead.
		function BrandMark(props) {
			const compact = props.wide === false;
			const src = compact ? SITE_BRAND_MARK : SITE_BRAND_WORDMARK;
			const h = compact ? (props.size || 24) : (props.size >= 30 ? 36 : (props.size || 20));
			// Wide with only a mark: the mark, then the name in the chrome's ink.
			if (!compact && !SITE_BRAND_WORDMARK && SITE_BRAND_MARK) {
				const mh = props.size >= 30 ? 30 : (props.size || 20);
				return React.createElement("span", {
					className: props.className,
					"data-company-shell": "brand-text",
					role: "img",
					"aria-label": SITE_BRAND_LABEL,
					style: { display: "inline-flex", alignItems: "center", gap: Math.round(mh * 0.4) + "px", height: h + "px" }
				},
					React.createElement("span", {
						"data-company-shell": "brand-mark",
						"aria-hidden": "true",
						style: {
							width: mh + "px", height: mh + "px",
							WebkitMaskImage: "url(" + SITE_BRAND_MARK + ")", maskImage: "url(" + SITE_BRAND_MARK + ")",
							WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat",
							WebkitMaskPosition: "center", maskPosition: "center",
							WebkitMaskSize: "contain", maskSize: "contain"
						}
					}),
					React.createElement("span", {
						style: { fontSize: Math.round(mh * 0.72) + "px", fontWeight: 700, letterSpacing: "0.02em", color: "var(--dsw-alias-label-primary)", whiteSpace: "nowrap" }
					}, SITE_BRAND_LABEL)
				);
			}
			if (!src) {
				return React.createElement("span", {
					className: props.className,
					// Not brand-mark / brand-wordmark: those paint a background through an image mask.
					"data-company-shell": "brand-text",
					role: "img",
					"aria-label": SITE_BRAND_LABEL,
					style: {
						display: "inline-flex",
						alignItems: "center",
						height: h + "px",
						fontSize: Math.round(h * (compact ? 0.42 : 0.62)) + "px",
						fontWeight: 700,
						letterSpacing: compact ? "0" : "0.02em",
						color: "var(--dsw-alias-label-primary)",
						whiteSpace: "nowrap"
					}
				}, compact ? "TDH" : SITE_BRAND_LABEL);
			}
			const w = compact ? h : Math.round(h * (SITE_BRAND_RATIO || 1));
			if (SITE_BRAND_COLOR) {
				// Not brand-mark / brand-wordmark: those get a background colour painted through the mask.
				// A coloured logo is the whole headline on the hero (no tagline beside it), so it is
				// drawn larger there, and a little larger (centred) in the sidebar.
				const ch = compact ? h : (props.size >= 30 ? 64 : 34);
				const cw = compact ? h : Math.round(ch * (SITE_BRAND_RATIO || 1));
				return React.createElement("span", {
					className: props.className,
					"data-company-shell": compact ? "brand-mark-color" : "brand-wordmark-color",
					role: "img",
					"aria-label": SITE_BRAND_LABEL,
					style: {
						display: "inline-block",
						flex: "none",
						width: cw + "px",
						height: ch + "px",
						backgroundImage: "url(" + src + ")",
						backgroundRepeat: "no-repeat",
						backgroundPosition: "center",
						backgroundSize: "contain"
					}
				});
			}
			return React.createElement("span", {
				className: props.className,
				"data-company-shell": compact ? "brand-mark" : "brand-wordmark",
				role: "img",
				"aria-label": SITE_BRAND_LABEL,
				style: {
					width: w + "px",
					height: h + "px",
					WebkitMaskImage: "url(" + src + ")",
					maskImage: "url(" + src + ")",
					WebkitMaskRepeat: "no-repeat",
					maskRepeat: "no-repeat",
					WebkitMaskPosition: "center",
					maskPosition: "center",
					WebkitMaskSize: "contain",
					maskSize: "contain"
				}
			});
		}

		function kernelStamp(ms) {
			if (!ms) return "还没查过";
			try {
				return new Date(ms).toLocaleString("zh-CN", { hour12: false });
			} catch (err) {
				return String(ms);
			}
		}

		// company-settings-look-v2 building blocks. See LOOK_CSS.
		function el(tag, props) {
			return React.createElement.apply(React, [tag, props || null].concat(Array.prototype.slice.call(arguments, 2)));
		}
		function setPage(title, desc) {
			return el.apply(null, ["div", { className: "cs-set", "data-mark": "company-settings-look-v2" },
				el("h2", { className: "cs-set-title" }, title),
				desc ? el("p", { className: "cs-set-desc" }, desc) : null
			].concat(Array.prototype.slice.call(arguments, 2)));
		}
		function setGroup(key, label, aside, body) {
			return el("section", { className: "cs-set-group", key: key },
				label || aside ? el("div", { className: "cs-set-gh" },
					el("span", { className: "cs-set-gl" }, label || ""),
					aside ? el("span", { className: "cs-set-gx" }, aside) : null
				) : null,
				el("div", { className: "cs-set-card" }, body)
			);
		}
		function setRow(key, o) {
			return el("div", { className: "cs-set-row" + (o.className ? " " + o.className : ""), key: key },
				o.lead || null,
				el("div", { className: "cs-set-main" },
					el("div", { className: "cs-set-rt" }, el("span", null, o.title), o.badges || null),
					o.desc ? el("div", { className: "cs-set-rd" }, o.desc) : null
				),
				o.side ? el("div", { className: "cs-set-side" }, o.side) : null
			);
		}
		function setEmpty(key, text) {
			return el("div", { className: "cs-set-empty", key: key }, text);
		}
		function setNote(text, tone) {
			if (!text) return null;
			return el("p", { className: "cs-set-note" + (tone ? " cs-set-note-" + tone : "") }, text);
		}
		function badge(text, tone, dot) {
			return el("span", { className: "cs-badge" + (tone ? " cs-badge-" + tone : "") }, dot ? el("i") : null, text);
		}
		function avatar(name, online, big, pic) {
			const props = { className: "cs-avatar" + (big ? " cs-avatar-lg" : ""), "aria-hidden": "true" };
			if (online !== undefined) props["data-online"] = online ? "1" : "0";
			if (pic) return el("span", props, el("img", { className: "cs-avatar-img", src: pic, alt: "" }));
			return el("span", props, String(name || "?").trim().charAt(0) || "?");
		}
		function personAvatar(p, online, big) {
			return avatar(displayName(p), online, big, p && p.avatar);
		}
		// Shrink a picked picture to a 128px square in the desk, so only a few
		// kilobytes go to the server and every desk shows the same picture.
		function shrinkAvatar(file) {
			return new Promise(function (resolve, reject) {
				if (!file || !/^image\//.test(file.type || "")) { reject(new Error("avatar-bad")); return; }
				const url = URL.createObjectURL(file);
				const img = new Image();
				img.onload = function () {
					const side = 128;
					const canvas = document.createElement("canvas");
					canvas.width = side;
					canvas.height = side;
					const g = canvas.getContext("2d");
					const crop = Math.min(img.naturalWidth, img.naturalHeight);
					const sx = (img.naturalWidth - crop) / 2;
					const sy = (img.naturalHeight - crop) / 2;
					g.drawImage(img, sx, sy, crop, crop, 0, 0, side, side);
					URL.revokeObjectURL(url);
					let out = canvas.toDataURL("image/webp", 0.86);
					if (out.indexOf("data:image/webp") !== 0) out = canvas.toDataURL("image/jpeg", 0.86);
					resolve(out);
				};
				img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("avatar-bad")); };
				img.src = url;
			});
		}
		function btn(label, o) {
			o = o || {};
			return el("button", {
				type: o.submit ? "submit" : "button",
				key: o.key,
				className: "cs-btn" + (o.tone ? " cs-btn-" + o.tone : "") + (o.small ? " cs-btn-sm" : ""),
				disabled: !!o.disabled,
				onClick: o.onClick
			}, label);
		}
		function selectBox(value, options, onChange, disabled) {
			return el("span", { className: "cs-select-wrap" },
				el("select", {
					className: "cs-select",
					value: value,
					disabled: !!disabled,
					onChange: function (e) { onChange(e.target.value); }
				}, options.map(function (o) {
					return el("option", { key: o.value, value: o.value }, o.label);
				}))
			);
		}
		// Two-step confirm in the page itself. The desk has no system confirm
		// dialog, so window.confirm cannot be relied on for anything destructive.
		function useArm() {
			const hook = React.useState("");
			React.useEffect(function () {
				if (!hook[0]) return;
				const timer = setTimeout(function () { hook[1](""); }, 8000);
				return function () { clearTimeout(timer); };
			}, [hook[0]]);
			return hook;
		}
		const TICK_SVG = el("svg", { width: 12, height: 12, viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" },
			el("path", { d: "M3.5 8.5 6.5 11.5 12.5 4.5", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }));
		const BOLT_SVG = el("svg", { width: 11, height: 11, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true" },
			el("path", { d: "M9.2 1.5 3.5 9h3.8l-.9 5.5L12.5 7H8.6l.6-5.5Z" }));
		function quotaPercent(q) {
			if (!q || !q.loaded || q.err) return null;
			if (q.remainingPercent != null) return Math.max(0, Math.min(100, Number(q.remainingPercent)));
			if (q.usedPercent != null) return Math.max(0, Math.min(100, 100 - Number(q.usedPercent)));
			return null;
		}
		// OpenAI reports used_percent as a whole number: 0 means under 1% used, not nothing.
		function quotaUnderOne(q) {
			return !!(q && q.loaded && !q.err && q.underOne);
		}
		function quotaPctText(q, pct) {
			if (pct == null) return "—";
			return quotaUnderOne(q) ? ">99" : String(Math.round(pct));
		}
		function quotaSub(q) {
			if (!q || !q.loaded) return "正在读取…";
			if (quotaUnderOne(q)) {
				const w = quotaWhen(q.resetsAt);
				return "本周已用不到 1%" + (w ? " · " + w + " 重置" : "");
			}
			if (q.err) return "额度暂时读不到";
			if (quotaPercent(q) == null) return "暂时没有额度数据";
			const kind = q.kind === "weekly" ? "本周" : (q.kind === "monthly" ? "本月" : "本期");
			const when = quotaWhen(q.resetsAt);
			return kind + (when ? " · " + when + " 重置" : "");
		}
		function quotaAt(q) {
			const n = Date.parse((q && q.fetchedAt) || "");
			if (!n) return "";
			try { return " · " + new Date(n).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false }) + " 读的"; } catch (err) { return ""; }
		}
		function meter(pct) {
			if (pct == null) return null;
			const tone = pct < 10 ? " cs-meter-err" : (pct < 30 ? " cs-meter-warn" : "");
			return el("div", { className: "cs-meter" + tone }, el("i", { style: { width: pct + "%" } }));
		}
		// company-quota-refresh-v1: q.reload() asks for a reading taken now (the 刷新 button);
		// q.fetchedAt says when the shown one was taken.
		function useQuota() {
			const qHook = React.useState({ loaded: false, usedPercent: null, remainingPercent: null, plan: "", kind: "", resetsAt: "", err: "" });
			const busyHook = React.useState(false);
			function load(fresh) {
				busyHook[1](true);
				fetchQuota(fresh).then(function (out) {
					const j = out.j || {};
					busyHook[1](false);
					qHook[1]({
						loaded: true,
						usedPercent: out.ok ? j.usedPercent : null,
						remainingPercent: out.ok ? j.remainingPercent : null,
						plan: (out.ok && j.plan) || "",
						kind: (out.ok && j.kind) || "",
						resetsAt: (out.ok && j.resetsAt) || "",
						fetchedAt: (out.ok && j.fetchedAt) || "",
						underOne: !!(out.ok && j.underOne),
						err: out.ok ? (j.quotaError || "") : ((j.error && j.error.message) || j.error || ("http-" + out.status))
					});
				});
			}
			React.useEffect(function () { load(false); }, []);
			return Object.assign({}, qHook[0], { busy: busyHook[0], reload: function () { load(true); } });
		}
		function quotaRefresh(q) {
			if (!q || typeof q.reload !== "function") return null;
			return el("button", { type: "button", className: "cs-chip", disabled: !!q.busy, title: "读一次最新的额度", onClick: function () { q.reload(); } }, q.busy ? "刷新中…" : "刷新");
		}
		function contextText(n) {
			n = Number(n) || 0;
			if (!n) return "";
			if (n >= 1000000) return (Math.round(n / 100000) / 10) + "M";
			return Math.round(n / 1000) + "K";
		}
		function effortText(e) {
			if (e === "none" || e === "off") return "不推理";
			if (e === "xhigh") return "XHigh";
			return String(e || "").charAt(0).toUpperCase() + String(e || "").slice(1);
		}
		function plugWhy(raw) {
			const t = String(raw || "");
			if (t.indexOf("SELFTEST_FAIL=") === 0) {
				const parts = t.slice(14).split(",").map(function (k) {
					return ({ config: "配置校验", boot: "启动", page: "页面", plugins: "插件激活", shell: "公司外壳", "prefix-missing": "内核文件", "home-missing": "桌面配置" })[k] || k;
				});
				return "试启动失败：" + parts.join("、");
			}
			if (t === "no-output") return "试插进程没有跑起来";
			if (t.indexOf("runner-missing") >= 0) return "服务器缺少 ps-runner.mjs";
			if (t.indexOf("npm-install-failed") >= 0) return "下载安装失败";
			if (t.indexOf("kernel-patch-failed") >= 0) return "公司补丁打不上";
			if (t.indexOf("selftest-failed") >= 0) return "试启动失败";
			return t;
		}
		function upgradeWhy(code, j) {
			const c = String(code || "");
			if (c === "version-mismatch") return "没换上：内核目录里的版本不对（" + ((j && j.got) || "读不到") + "）。";
			if (c === "prefix-missing") return "没换上：这个版本还没装好，先点升级让它试插。";
			if (c === "not-on-npm") return "没换上：npm 上找不到这个版本。";
			if (c === "already-current") return "已经是这个版本了。";
			if (c === "runner-missing" || c === "cutover-script-missing") return "没换上：服务器缺少切换脚本，需要更新。";
			return "没换上：" + (c || "未知原因");
		}
		function lastCutoverNote(cut) {
			if (!cut || !cut.version || !cut.startedAt) return null;
			if (Date.now() - cut.startedAt > 3 * 86400000) return null;
			if (cut.done) return setNote("上次切换到 " + cut.version + " 成功（切换前后都用这台的配置试启动过）。");
			if (cut.reverted) return setNote("上次切换到 " + cut.version + " 没通过试启动，已自动换回 " + (cut.from || "原版本") + (cut.why ? "（" + plugWhy(cut.why) + "）" : "") + "。", "warn");
			return setNote("上次切换到 " + cut.version + " 没有完成，看 kernel-cutover.log。", "err");
		}
		function KernelWatchSection() {
			useShellPulse();
			const snapHook = React.useState(null);
			const errHook = React.useState("");
			const busyHook = React.useState(false);
			const armHook = useArm();
			function pull(force) {
				const opt = force
					? { method: "POST", headers: { "content-type": "application/json" }, body: "{\"action\":\"refresh\"}" }
					: { method: "GET" };
				return fetch("/company/kernel-watch", opt).then(function (res) {
					return res.json().then(function (j) {
						return { ok: res.ok, status: res.status, j: j || {} };
					}, function () { return { ok: false, status: res.status, j: {} }; });
				}, function () { return { ok: false, status: 0, j: {} }; }).then(function (hit) {
					if (!hit.ok || !hit.j || hit.j.ok === false) {
						errHook[1](hit.status === 403 ? "只有管理员能查网页内核。" : "内核口没接通。关掉 TDHarness 再打开一次。");
						return;
					}
					snapHook[1](hit.j);
					pulse();
				});
			}
			React.useEffect(function () {
				let stop = false;
				function tick() {
					if (stop) return;
					pull(false);
				}
				tick();
				const timer = setInterval(tick, 4000);
				return function () {
					stop = true;
					clearInterval(timer);
				};
			}, []);
			function post(body) {
				return fetch("/company/kernel-watch", {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(body)
				}).then(function (res) {
					return res.json().then(function (j) { return { ok: res.ok, j: j || {} }; }, function () { return { ok: false, j: {} }; });
				}, function () { return { ok: false, j: {} }; });
			}
			function upgrade(target) {
				if (busyHook[0] || !target) return;
				busyHook[1](true);
				errHook[1]("");
				function started(j) {
					return j && (j.phase || j.next || (j.plug && j.plug.running));
				}
				function finish(hit) {
					busyHook[1](false);
					if (!hit.ok || !hit.j || hit.j.ok === false) {
						errHook[1]((hit.j && hit.j.error) ? String(hit.j.error) : "升级没启动。");
						pulse();
						return;
					}
					// The plug note below follows progress; a fixed "installing" line
					// here outlived the attempt it described.
					errHook[1]("");
					pull(true);
				}
				post({ action: "upgrade", version: target }).then(function (hit) {
					// Only an older server that does not know "upgrade" gets the
					// plug-only fallback; any other refusal is shown as it is, so a
					// failed switch no longer looks like a passed plug-in.
					const unknown = !hit.ok && hit.j && /unknown|action/i.test(String(hit.j.error || "")) && !hit.j.phase;
					if (!unknown) {
						if (hit.ok && hit.j && started(hit.j)) { finish(hit); return; }
						busyHook[1](false);
						errHook[1](upgradeWhy(hit.j && hit.j.error, hit.j));
						pull(true);
						return;
					}
					return post({ action: "plug", version: target }).then(finish);
				});
			}
			function cutover(version) {
				if (!version || busyHook[0]) return;
				busyHook[1](true);
				errHook[1]("");
				post({ action: "cutover", version: version }).then(function (hit) {
					busyHook[1](false);
					if (!hit.ok || !hit.j || !hit.j.ok) {
						const code = hit.j && hit.j.error;
						errHook[1](code === "selftest-failed-reverted"
							? "这个版本用这台的配置试启动没通过，已经自动换回原来的版本，桌面不受影响。"
							: ((hit.j && (hit.j.error || hit.j.log)) ? String(hit.j.error || hit.j.log) : "没换上。"));
						pulse();
						return;
					}
					errHook[1](hit.j.next || ("已换成 " + version));
					if (hit.j.phase !== "switching") pull(true);
				});
			}
			function publish() {
				if (busyHook[0]) return;
				busyHook[1](true);
				errHook[1]("");
				post({ action: "publish" }).then(function (hit) {
					busyHook[1](false);
					if (!hit.ok || !hit.j || hit.j.ok === false) {
						errHook[1]((hit.j && hit.j.error) ? String(hit.j.error) : "发版没启动。关掉 TDHarness 再打开一次。");
						pulse();
						return;
					}
					errHook[1](hit.j.next || "正在发版");
					pull(true);
				});
			}
			const snap = snapHook[0] || {};
			const stored = (snap.stored && snap.stored.length) ? snap.stored : (snap.prefixes || []).map(function (row) {
				return { version: row.version, dir: row.dir, sha: "—", size: "—", onNpm: true, local: true };
			});
			const found = (snap.found && snap.found.length) ? snap.found : (snap.githubTag ? [{
				version: String(snap.githubTag).replace(/^dsh-v/, ""),
				tag: snap.githubTag,
				onNpm: true
			}] : []);
			const have = {};
			const updatable = [];
			stored.forEach(function (row) {
				have[row.version] = 1;
				updatable.push({ version: row.version, size: row.size || "", local: true, tag: "dsh-v" + row.version });
			});
			found.forEach(function (row) {
				if (have[row.version]) return;
				updatable.push({ version: row.version, size: "", local: false, tag: row.tag || ("dsh-v" + row.version) });
			});
			const plug = snap.plug;
			const busy = busyHook[0] || !!(plug && plug.running);
			const running = snap.live || snap.pin || "";
			// alpha / beta are previews: listed, never offered as the one-click target.
			function isPreview(v) { return /-(alpha|beta)/i.test(String(v || "")); }
			function minorOf(v) { const m = /^(\d+)\.(\d+)\./.exec(String(v || "")); return m ? m[1] + "." + m[2] : ""; }
			const stable = found.filter(function (r) { return !isPreview(r.version); });
			const newest = (stable[0] && stable[0].version) || (snap.behindNpm && !isPreview(snap.npm) ? snap.npm : "");
			// The company plugins are built for one kernel line (0.2.x now). Going
			// back across lines would start a kernel they do not fit, so that
			// rollback is not offered.
			const rollbackOk = !!(snap.rollback && minorOf(snap.rollback) === minorOf(running));
			function verKey(v) {
				const m = /^(\d+)\.(\d+)\.(\d+)(?:-([A-Za-z]+)\.?(\d+)?)?/.exec(String(v || ""));
				if (!m) return [0, 0, 0, 0, 0];
				const rank = { alpha: 1, beta: 2, rc: 3 };
				return [+m[1], +m[2], +m[3], m[4] ? (rank[m[4]] || 0) : 9, m[5] ? +m[5] : 0];
			}
			function olderThan(a, b) {
				const pa = verKey(a);
				const pb = verKey(b);
				for (let i = 0; i < pa.length; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i];
				return false;
			}
			const armed = armHook[0];
			function twoStep(key, run) {
				if (armed === key) {
					armHook[1]("");
					run();
				} else {
					armHook[1](key);
				}
			}
			let armText = "";
			if (armed === "rollback") armText = "再点一次「确认回滚」：换回 " + snap.rollback + "，关掉 TDHarness 再打开才生效。";
			else if (armed === "publish") armText = "再点一次「确认发版」：Win 和 Mac 安装包换上 8443，员工下次打开才更新。本机要先测过。";
			else if (armed.indexOf("up:") === 0 && olderThan(armed.slice(3), running)) armText = "再点一次「确认退回」：这台换回 " + armed.slice(3) + "，关掉 TDHarness 再打开才生效。";
			else if (armed.indexOf("up:") === 0) armText = (isPreview(armed.slice(3)) ? armed.slice(3) + " 是预览版，公司插件没在上面验证过。" : "") + "再点一次「确认升级」：这台换成 " + armed.slice(3) + "，还没装过的会先装，关掉再打开才生效。";

			const rows = updatable.length ? updatable.map(function (row) {
				const isRunning = row.version === running;
				const isPin = row.version === snap.pin && !isRunning;
				const key = "up:" + row.version;
				return setRow(row.version, {
					title: row.version,
					badges: [
						isRunning ? el("span", { key: "run" }, badge("运行中", "ok", true)) : null,
						isPin ? el("span", { key: "pin" }, badge("登记版本", "warn")) : null,
						isPreview(row.version) ? el("span", { key: "pre" }, badge("预览版")) : null
					],
					desc: el("span", null,
						el("span", { className: "cs-mono" }, row.tag),
						"  ·  ",
						row.local ? (row.size && row.size !== "—" ? row.size : "已下载") : "未下载"
					),
					side: isRunning ? null : (olderThan(row.version, running)
						? (minorOf(row.version) === minorOf(running)
							? btn(armed === key ? "确认退回" : "退回此版", {
								small: true,
								tone: armed === key ? "danger-solid" : "",
								disabled: busy,
								onClick: function () { twoStep(key, function () { cutover(row.version); }); }
							})
							: el("span", { className: "cs-muted", style: { fontSize: "12px" } }, "旧版本，公司插件不兼容"))
						: btn(armed === key ? "确认升级" : "升级", {
							small: true,
							tone: armed === key ? "primary" : "",
							disabled: busy,
							onClick: function () { twoStep(key, function () { upgrade(row.version); }); }
						}))
				});
			}) : setEmpty("none", "还没有检查到可用版本，点「检查更新」。");

			return setPage("版本",
				snap.lan
					? "这台局域网服务器上的 DSH 内核。升级只换这台和本机 8443 下载包，关掉 TDHarness 再打开才生效。"
					: "从 GitHub Release 发现新版本，试打公司补丁，通过才入库。员工机要等发版才会换。",
				setGroup("now", "当前", null, [
					setRow("live", {
						title: "正在运行",
						desc: snap.pin && snap.pin !== running ? "版本登记里写的是 " + snap.pin + "，和正在运行的不同，升级和回滚会按错的版本算。" : null,
						side: el("span", { className: "cs-mono cs-strong" }, running || "—")
					}),
					rollbackOk ? setRow("rollback", {
						title: "回滚",
						desc: "换回上一版 " + snap.rollback,
						side: btn(armed === "rollback" ? "确认回滚" : "回滚", {
							small: true,
							tone: armed === "rollback" ? "danger-solid" : "danger",
							disabled: busy,
							onClick: function () { twoStep("rollback", function () { cutover(snap.rollback); }); }
						})
					}) : null
				]),
				setGroup("list", "可用版本", "上次检查 " + kernelStamp(snap.checkedAt), rows),
				el("div", { className: "cs-set-actions" },
					btn("检查更新", { disabled: busyHook[0], onClick: function () { pull(true); } }),
					newest && newest !== running ? btn(armed === "up:" + newest ? "确认升级到 " + newest : "升级到 " + newest, {
						tone: "primary",
						disabled: busy,
						onClick: function () { twoStep("up:" + newest, function () { upgrade(newest); }); }
					}) : null,
					snap.lan ? null : btn(armed === "publish" ? "确认发版" : "发版", {
						tone: armed === "publish" ? "primary" : "",
						disabled: busyHook[0] || !!(snap.publish && snap.publish.running),
						onClick: function () { twoStep("publish", publish); }
					})
				),
				setNote(armText, "warn"),
				lastCutoverNote(snap.cutover),
				plug ? setNote(plug.running
					? ("正在试插 " + plug.version + "：安装、打补丁、试启动…")
					: ("上次试插 " + plug.version + (plug.ok ? " 已通过。" : " 没通过，没有换上" + (plug.why ? "（" + plugWhy(plug.why) + "）" : "") + "。")), plug.ok || plug.running ? "" : "err") : null,
				snap.publish ? setNote(snap.publish.running ? "正在发版…" : (snap.publish.ok ? "发版已上 8443。员工下次打开才会换。" : ("发版停住。" + (snap.publish.tail || ""))), snap.publish.ok || snap.publish.running ? "" : "err") : null,
				setNote(errHook[0])
			);
		}

		function AccountSection() {
			useShellPulse();
			const noteHook = React.useState("");
			const busyHook = React.useState(false);
			const doneHook = React.useState(false);
			const editHook = React.useState(null);
			// company-self-password-v1: everyone changes their own sign-in password here (people-api
			// action self: the old one is checked, the new one is at least 6 characters). The share
			// account has its own password, so the company drive is not affected.
			const pwHook = React.useState(null);
			const armHook = useArm();
			const fileRef = React.useRef(null);
			React.useEffect(function () {
				peopleApi(null).catch(function () {});
			}, []);
			function logout() {
				if (busyHook[0] || doneHook[0]) return;
				busyHook[1](true);
				noteHook[1]("");
				fetch("/company/logout", {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: "{}"
				}).then(function (res) {
					return res.json().then(function (j) { return { ok: res.ok, j: j }; }, function () {
						return { ok: false, j: {} };
					});
				}).then(function (hit) {
					busyHook[1](false);
					if (!hit.ok || !hit.j || !hit.j.ok) {
						noteHook[1]("退出失败。请完全退出 TDHarness 再打开一次，然后再试。");
						return;
					}
					mailboxLogin = "";
					doneHook[1](true);
					noteHook[1]("已退出，正在回到登录…");
					pulse();
				}, function () {
					busyHook[1](false);
					noteHook[1]("退出失败。请完全退出 TDHarness 再打开一次，然后再试。");
				});
			}
			function saveSelf(body, okNote) {
				if (busyHook[0]) return Promise.resolve(false);
				busyHook[1](true);
				noteHook[1]("");
				return peopleApi(Object.assign({ action: "self" }, body)).then(function () {
					busyHook[1](false);
					noteHook[1](okNote);
					return true;
				}, function (err) {
					busyHook[1](false);
					noteHook[1](peopleErr(err && err.message));
					return false;
				});
			}
			function pickFile(e) {
				const file = e.target.files && e.target.files[0];
				e.target.value = "";
				if (!file) return;
				shrinkAvatar(file).then(function (pic) {
					saveSelf({ avatar: pic }, "头像已更新，同事那边下次刷新就能看到。");
				}, function () {
					noteHook[1](peopleErr("avatar-bad"));
				});
			}
			const me = mailboxLogin;
			const self = personOf(me);
			const name = self && self.name ? self.name : "";
			const pic = self && self.avatar ? self.avatar : "";
			const editing = editHook[0] !== null;
			const armed = armHook[0] === "logout";
			if (!me) {
				return setPage("账号", "你的名字、登录密码和退出登录。", setGroup("me", null, null, [
					setRow("me", { className: "cs-set-row-tall", lead: avatar("?", undefined, true), title: "未登录", desc: "当前没有登录令牌" })
				]), setNote(noteHook[0]));
			}
			return setPage("账号", "你的名字、登录密码和退出登录。",
				setGroup("me", null, null, [
					el("div", { className: "cs-set-row cs-set-row-tall", key: "me" },
						el("button", {
							type: "button",
							className: "cs-avatar-edit",
							title: "更换头像",
							disabled: busyHook[0],
							onClick: function () { if (fileRef.current) fileRef.current.click(); }
						},
							avatar(name || me, undefined, true, pic),
							el("span", { className: "cs-avatar-cam" }, "更换")
						),
						el("input", { ref: fileRef, type: "file", accept: "image/png,image/jpeg,image/webp", style: { display: "none" }, onChange: pickFile }),
						el("div", { className: "cs-set-main" },
							editing
								? el("form", {
									className: "cs-name-edit",
									onSubmit: function (ev) {
										ev.preventDefault();
										saveSelf({ name: editHook[0] }, "显示名已保存。").then(function (ok) { if (ok) editHook[1](null); });
									}
								},
									el("input", {
										className: "cs-input",
										autoFocus: true,
										maxLength: 20,
										value: editHook[0],
										placeholder: "例如 张三",
										onChange: function (e) { editHook[1](e.target.value); },
										onKeyDown: function (e) { if (e.key === "Escape") editHook[1](null); }
									}),
									btn("保存", { submit: true, small: true, tone: "primary", disabled: busyHook[0] }),
									btn("取消", { small: true, tone: "ghost", onClick: function () { editHook[1](null); } })
								)
								: el("div", { className: "cs-set-rt" },
									el("span", null, name || me),
									badge(peopleRoleText(shellRole), shellRole === "admin" ? "brand" : ""),
									btn("改名", { small: true, tone: "ghost", onClick: function () { editHook[1](name); } })
								),
							el("div", { className: "cs-set-rd" }, "登录名 " + me + "  ·  部门 " + deptName(self && self.dept))
						)
					),
					pic ? setRow("pic", {
						title: "头像",
						desc: "会显示在同事、人员页和侧边栏。",
						side: btn("移除头像", { small: true, tone: "ghost", disabled: busyHook[0], onClick: function () { saveSelf({ avatar: "" }, "头像已移除。"); } })
					}) : null,
					pwHook[0] === null ? setRow("password", {
						title: "登录密码",
						desc: "改成只有你自己知道的密码。改完这台电脑不用重新登录，下次登录用新密码。",
						side: btn("修改密码", { small: true, tone: "ghost", disabled: busyHook[0], onClick: function () { noteHook[1](""); pwHook[1]({ old: "", next: "", again: "" }); } })
					}) : el("div", { className: "cs-set-row", key: "password" },
						el("div", { className: "cs-set-main" },
							el("div", { className: "cs-set-rt" }, el("span", null, "修改登录密码")),
							el("form", {
								className: "cs-form",
								"data-mark": "company-self-password-v1",
								style: { marginTop: 8 },
								onSubmit: function (ev) {
									ev.preventDefault();
									const f = pwHook[0];
									if (!f.old) { noteHook[1]("先填旧密码。"); return; }
									if (f.next.length < 6) { noteHook[1]("新密码至少 6 位，现在是 " + f.next.length + " 位。"); return; }
									if (f.next !== f.again) { noteHook[1]("两次输入的新密码不一样。"); return; }
									if (f.next === f.old) { noteHook[1]("新密码和旧密码一样，换一个。"); return; }
									saveSelf({ password_old: f.old, password_new: f.next }, "密码已改好。下次登录用新密码。").then(function (ok) { if (ok) pwHook[1](null); });
								}
							},
								[["old", "旧密码", "current-password"], ["next", "新密码（至少 6 位）", "new-password"], ["again", "再输一次新密码", "new-password"]].map(function (x) {
									return el("label", { className: "cs-field", key: x[0] }, el("span", null, x[1]),
										el("input", {
											className: "cs-input",
											type: "password",
											autoComplete: x[2],
											value: pwHook[0][x[0]],
											disabled: busyHook[0],
											onChange: function (e) { const n = Object.assign({}, pwHook[0]); n[x[0]] = e.target.value; pwHook[1](n); }
										}));
								}),
								el("div", { className: "cs-set-foot", style: { gridColumn: "1 / -1" } },
									el("p", { className: "cs-set-note" }, "忘了旧密码就找管理员在「人员」里重设。"),
									el("div", { style: { display: "flex", gap: 8 } },
										btn("取消", { small: true, tone: "ghost", onClick: function () { pwHook[1](null); noteHook[1](""); } }),
										btn(busyHook[0] ? "正在保存…" : "保存新密码", { submit: true, small: true, tone: "primary", disabled: busyHook[0] })))
							)
						)
					),
					setRow("logout", {
						title: "退出登录",
						desc: "本机账号会立刻清掉，窗口回到登录。",
						side: doneHook[0] ? null : btn(armed ? "确认退出" : "退出登录", {
							small: true,
							tone: armed ? "danger-solid" : "danger",
							disabled: busyHook[0],
							onClick: function () {
								if (armed) {
									armHook[1]("");
									logout();
								} else {
									armHook[1]("logout");
								}
							}
						})
					})
				]),
				setNote(armed ? "再点一次「确认退出」。" : "", "warn"),
				setNote(noteHook[0]),
				setNote("显示名可以用中文；登录名用来登录，不能改。")
			);
		}

		function fetchQuota(fresh) {
			const h = { "Accept": "application/json" };
			if (fresh) h["X-Company-Fresh"] = "1";
			return fetch("/company/grok-quota", {
				credentials: "same-origin",
				headers: h
			}).then(function (res) {
				return res.json().then(function (j) {
					return { ok: !!(res.ok && j && j.ok !== false), j: j || {}, status: res.status };
				}, function () { return { ok: false, j: {}, status: res.status }; });
			}, function () { return { ok: false, j: {}, status: 0 }; });
		}

		function fetchChannels() {
			return fetch("/company/channels", {
				credentials: "same-origin",
				headers: { "Accept": "application/json" }
			}).then(function (res) {
				return res.json().then(function (j) {
					return { ok: !!(res.ok && j && j.ok !== false), j: j || {}, status: res.status };
				}, function () { return { ok: false, j: {}, status: res.status }; });
			}, function () { return { ok: false, j: {}, status: 0 }; });
		}

		function postChannels(body) {
			return fetch("/company/channels", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Accept": "application/json", "Content-Type": "application/json" },
				body: JSON.stringify(body)
			}).then(function (res) {
				return res.json().then(function (j) {
					return { ok: !!(res.ok && j && j.ok !== false), j: j || {}, status: res.status };
				}, function () { return { ok: false, j: {}, status: res.status }; });
			}, function () { return { ok: false, j: {}, status: 0 }; });
		}

		function channelsErr(out) {
			const j = (out && out.j) || {};
			if (j.hint) return String(j.hint);
			if (j.error && j.error.message) return String(j.error.message);
			if (typeof j.error === "string") return j.error;
			return "http-" + ((out && out.status) || 0);
		}

		function quotaWhen(iso) {
			const n = Date.parse(iso || "");
			if (!n) return "";
			try {
				return new Date(n).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
			} catch (err) {
				return "";
			}
		}

		function quotaLine(q) {
			if (!q || !q.loaded) return "正在读额度…";
			if (q.err) return "额度口未接通：" + String(q.err);
			if (q.kind === "key" && q.usedPercent == null && q.remainingPercent == null) {
				return "当前走 API key，没有订阅剩余额度";
			}
			const used = q.usedPercent == null ? "—" : (Number(q.usedPercent).toFixed(0) + "%");
			const left = q.remainingPercent == null ? "—" : (Number(q.remainingPercent).toFixed(0) + "%");
			const kind = q.kind === "weekly" ? "本周" : (q.kind === "monthly" ? "本月" : "本期");
			const when = quotaWhen(q.resetsAt);
			const plan = q.plan ? (String(q.plan) + " · ") : "";
			return plan + kind + "还剩 " + left + "，已用 " + used + (when ? ("，" + when + " 刷新") : "");
		}

		const KEY_PRESETS = {
			custom: { id: "" },
			openai: { id: "gpt" },
			anthropic: { id: "opus" },
			kimi: { id: "kimi" },
			glm: { id: "glm" },
			deepseek: { id: "deepseek" },
			xai: { id: "grok-key" }
		};

		function QuotaBanner() {
			const qHook = React.useState({ loaded: false, usedPercent: null, remainingPercent: null, plan: "", kind: "", resetsAt: "", err: "" });
			React.useEffect(function () {
				fetchQuota().then(function (out) {
					const j = out.j || {};
					if (!out.ok) {
						qHook[1]({ loaded: true, usedPercent: null, remainingPercent: null, plan: "", kind: "", resetsAt: "", err: (j.error && j.error.message) || j.error || ("http-" + out.status) });
						return;
					}
					qHook[1]({
						loaded: true,
						usedPercent: j.usedPercent,
						remainingPercent: j.remainingPercent,
						plan: j.plan || "",
						kind: j.kind || "",
						resetsAt: j.resetsAt || "",
						err: ""
					});
				});
			}, []);
			return React.createElement("p", {
				className: "cs-sub-quota",
				"data-mark": "company-sub-quota-v1"
			}, "订阅剩余额度 " + quotaLine(qHook[0]));
		}

		var PROXY_ROWS = [
			{ id: "grok", label: "Grok", mark: "grok" },
			{ id: "gpt", label: "GPT", mark: "openai" },
			{ id: "claude", label: "Claude", mark: "claude" }
		];
		// Vendor marks from @lobehub/icons-static-svg 1.95.1 (MIT, LobeHub). The
		// marks are their owners' trademarks and are used here only to name the
		// vendor of each subscription.
		const VENDOR_MARKS = {
			grok: { d: "M9.27 15.29l7.978-5.897c.391-.29.95-.177 1.137.272.98 2.369.542 5.215-1.41 7.169-1.951 1.954-4.667 2.382-7.149 1.406l-2.711 1.257c3.889 2.661 8.611 2.003 11.562-.953 2.341-2.344 3.066-5.539 2.388-8.42l.006.007c-.983-4.232.242-5.924 2.75-9.383.06-.082.12-.164.179-.248l-3.301 3.305v-.01L9.267 15.292M7.623 16.723c-2.792-2.67-2.31-6.801.071-9.184 1.761-1.763 4.647-2.483 7.166-1.425l2.705-1.25a7.808 7.808 0 00-1.829-1A8.975 8.975 0 005.984 5.83c-2.533 2.536-3.33 6.436-1.962 9.764 1.022 2.487-.653 4.246-2.34 6.022-.599.63-1.199 1.259-1.682 1.925l7.62-6.815", rule: "evenodd" },
			openai: { d: "M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z", rule: "evenodd" },
			claude: { d: "M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z", fill: "#D97757" }
		};
		function vendorLogo(id) {
			const m = VENDOR_MARKS[id];
			return el("span", { className: "cs-vendor-logo cs-vendor-logo-" + id, "aria-hidden": "true" },
				m ? el("svg", { width: 18, height: 18, viewBox: "0 0 24 24" },
					el("path", { d: m.d, fill: m.fill || "currentColor", fillRule: m.rule || "nonzero" })) : null);
		}

		// company-server-key-v1: the vendor keys live in the server's gateway.env, never on a desk.
		// The desk's own key box is hidden (company-no-add-key); this is where an admin types one.
		// company-key-models-v1: which of a key vendor's models everyone sees. None ticked (the
		// default) = the vendor's whole live list, so a model it adds shows up by itself.
		function KeyModelPicker(props) {
			const vendors = props.vendors || [];
			const curHook = React.useState(vendors[0] ? vendors[0].vendor : "");
			const listHook = React.useState({ loaded: false, rows: [], err: "" });
			const pickHook = React.useState({});
			const allHook = React.useState(true);
			const noteHook = React.useState("");
			const toneHook = React.useState("");
			const busyHook = React.useState(false);
			const cur = vendors.some(function (v) { return v.vendor === curHook[0]; }) ? curHook[0] : (vendors[0] ? vendors[0].vendor : "");
			function load(v) {
				if (!v) return;
				listHook[1]({ loaded: false, rows: [], err: "" });
				noteHook[1]("");
				Promise.all([postChannels({ action: "list-models", vendor: v }), postChannels({ action: "picked-models", vendor: v })]).then(function (r) {
					if (!r[0].ok) { listHook[1]({ loaded: true, rows: [], err: channelsErr(r[0]) }); return; }
					const picked = ((r[1].j && r[1].j.models) || []).map(function (m) { return m && m.id; }).filter(Boolean);
					const bag = {};
					picked.forEach(function (id) { bag[id] = true; });
					pickHook[1](bag);
					allHook[1](!picked.length);
					listHook[1]({ loaded: true, rows: (r[0].j && r[0].j.models) || [], err: "" });
				});
			}
			React.useEffect(function () { load(cur); }, [cur, props.stamp]);
			if (!vendors.length) return null;
			const rows = listHook[0].rows;
			const label = (vendors.filter(function (v) { return v.vendor === cur; })[0] || {}).label || cur;
			function apply() {
				const ids = allHook[0] ? [] : rows.map(function (m) { return m.id; }).filter(function (id) { return pickHook[0][id]; });
				if (!allHook[0] && !ids.length) { toneHook[1]("err"); noteHook[1]("至少勾一个，或者选「全部开放」。"); return; }
				busyHook[1](true);
				postChannels({ action: "apply-models", vendor: cur, models: ids }).then(function (out) {
					busyHook[1](false);
					if (!out.ok) { toneHook[1]("err"); noteHook[1](channelsErr(out)); return; }
					toneHook[1]("");
					noteHook[1]((ids.length ? "已开放 " + ids.length + " 个 " + label + " 模型。" : "已开放 " + label + " 的全部模型，以后它出新模型会自动出现。")
						+ (out.j && out.j.live ? "这台电脑的模型菜单已经更新；" : "") + "其他人下次登录时更新。");
				});
			}
			function toggle(id) {
				const next = Object.assign({}, pickHook[0]);
				if (next[id]) delete next[id]; else next[id] = true;
				pickHook[1](next);
			}
			const list = !listHook[0].loaded
				? el("div", { className: "cs-vendor-msg" }, "正在向 " + label + " 要模型列表…")
				: listHook[0].err
					? el("div", { className: "cs-vendor-msg" }, listHook[0].err)
					: el("div", { className: "cs-mlist" }, rows.map(function (m) {
						const on = allHook[0] || !!pickHook[0][m.id];
						return el("div", { className: "cs-mrow" + (on ? "" : " cs-mrow-off"), key: m.id },
							el("button", {
								type: "button",
								role: "checkbox",
								"aria-checked": on,
								"aria-label": m.id,
								disabled: allHook[0] || busyHook[0],
								className: "cs-tick" + (on ? " is-on" : ""),
								onClick: function () { toggle(m.id); }
							}, TICK_SVG),
							el("div", { className: "cs-mrow-name" }, el("span", null, m.id), m.image ? badge("识图") : null)
						);
					}));
			return el("div", { className: "cs-set-card", "data-mark": "company-key-models-v1", style: { marginTop: 12 } },
				el("div", { className: "cs-form" },
					el("label", { className: "cs-field" }, el("span", null, "开放给大家的模型"),
						selectBox(cur, vendors.map(function (v) { return { value: v.vendor, label: v.label }; }), function (v) { curHook[1](v); }, busyHook[0])),
					el("div", { className: "cs-field" }, el("span", null, "范围"),
						el("div", { style: { display: "flex", gap: 8, flexWrap: "wrap" } },
							el("button", { type: "button", className: "cs-chip" + (allHook[0] ? " is-on" : ""), "aria-pressed": allHook[0], disabled: busyHook[0], onClick: function () { allHook[1](true); } }, "全部开放（跟着厂商更新）"),
							el("button", { type: "button", className: "cs-chip" + (!allHook[0] ? " is-on" : ""), "aria-pressed": !allHook[0], disabled: busyHook[0], onClick: function () {
								if (allHook[0]) { const bag = {}; rows.forEach(function (m) { bag[m.id] = true; }); pickHook[1](bag); }
								allHook[1](false);
							} }, "只开放勾选的"))),
					el("div", { style: { gridColumn: "1 / -1" } }, list),
					el("div", { className: "cs-set-foot", style: { gridColumn: "1 / -1" } },
						el("p", { className: "cs-set-note" }, allHook[0]
							? "模型列表每次从 " + label + " 实时取，它上新模型不用改这里。"
							: "只有勾选的出现在大家的模型菜单里；" + label + " 上的新模型要回来勾上。"),
						btn(busyHook[0] ? "正在保存…" : "保存给全公司", { tone: "primary", disabled: busyHook[0] || !listHook[0].loaded || !!listHook[0].err, onClick: apply }))
				),
				setNote(noteHook[0], toneHook[0])
			);
		}

		function ServerKeyForm() {
			useShellPulse();
			const presetHook = React.useState("deepseek");
			const keyHook = React.useState("");
			const modelsHook = React.useState("");
			const noteHook = React.useState("");
			const toneHook = React.useState("");
			const busyHook = React.useState(false);
			const boundHook = React.useState({});
			const stampHook = React.useState(0);
			function load() {
				fetchChannels().then(function (out) {
					const next = {};
					((out.j && out.j.models) || []).forEach(function (m) { if (m && m.id) next[m.id] = !!m.bound; });
					boundHook[1](next);
				});
			}
			React.useEffect(load, []);
			if (shellRole !== "admin") return null;
			const presets = [
				{ value: "deepseek", label: "DeepSeek", id: "deepseek", vendor: "deepseek" },
				{ value: "openai", label: "OpenAI / GPT（API key）", id: "gpt" },
				{ value: "anthropic", label: "Anthropic / Claude", id: "opus", vendor: "claude" },
				{ value: "kimi", label: "Kimi", id: "kimi", vendor: "kimi" },
				{ value: "glm", label: "智谱 GLM", id: "glm", vendor: "glm" },
				{ value: "xai", label: "xAI / Grok（API key）", id: "grok-key" }
			];
			const cur = presets.filter(function (x) { return x.value === presetHook[0]; })[0] || presets[0];
			function save(ev) {
				ev.preventDefault();
				const key = String(keyHook[0] || "").trim();
				if (key.length < 8) { toneHook[1]("err"); noteHook[1]("先粘贴 API key。"); return; }
				busyHook[1](true);
				noteHook[1]("");
				const body = { action: "add-key", preset: cur.value, key: key };
				if (String(modelsHook[0] || "").trim()) body.models = String(modelsHook[0]).trim();
				postChannels(body).then(function (out) {
					busyHook[1](false);
					if (!out.ok) { toneHook[1]("err"); noteHook[1](channelsErr(out)); return; }
					keyHook[1]("");
					toneHook[1]("");
					noteHook[1]("已存到服务器：" + cur.label + "。" + (out.j && out.j.live ? "这台电脑的模型菜单已经有它的模型，" : "") + "其他人下次登录时就有。要只开放其中几个，在下面选。");
					load();
					stampHook[1](stampHook[0] + 1);
				});
			}
			const stored = presets.filter(function (x) { return boundHook[0][x.id]; }).map(function (x) { return x.label; });
			return el("section", { className: "cs-set-group", "data-mark": "company-server-key-v1" },
				el("div", { className: "cs-set-gh" }, el("span", { className: "cs-set-gl" }, "服务器模型密钥"),
					el("span", { className: "cs-set-gx" }, stored.length ? "已存：" + stored.join("、") : "还没有")),
				el("div", { className: "cs-set-card" },
					el("form", { className: "cs-form", onSubmit: save },
						el("label", { className: "cs-field" }, el("span", null, "提供商"),
							selectBox(presetHook[0], presets.map(function (x) { return { value: x.value, label: x.label }; }), function (v) { presetHook[1](v); }, busyHook[0])),
						el("label", { className: "cs-field" }, el("span", null, "模型名（可空，逗号分隔）"),
							el("input", { className: "cs-input", value: modelsHook[0], disabled: busyHook[0], placeholder: "不填就用提供商的模型列表", onChange: function (e) { modelsHook[1](e.target.value); } })),
						el("label", { className: "cs-field", style: { gridColumn: "1 / -1" } }, el("span", null, "API key（只存在服务器上，界面不回显）"),
							el("input", { className: "cs-input", type: "password", "data-company-key": "1", autoComplete: "off", value: keyHook[0], disabled: busyHook[0], onChange: function (e) { keyHook[1](e.target.value); } })),
						el("div", { className: "cs-set-foot", style: { gridColumn: "1 / -1" } },
							el("p", { className: "cs-set-note" }, "员工电脑不保存任何 key，所有调用都经公司网关。"),
							btn(busyHook[0] ? "正在保存…" : "保存到服务器", { submit: true, tone: "primary", disabled: busyHook[0] }))
					)
				),
				setNote(noteHook[0], toneHook[0]),
				el(KeyModelPicker, { stamp: stampHook[0], vendors: presets.filter(function (x) { return x.vendor && boundHook[0][x.id]; }).map(function (x) { return { vendor: x.vendor, label: x.label }; }) })
			);
		}

		function ProxyFold() {
			const q = useQuota();
			const openHook = React.useState("grok");
			const modeHook = React.useState({ grok: "model", gpt: "sub", claude: "sub" });
			const stateHook = React.useState({});
			const noteHook = React.useState("");
			const catHook = React.useState({ grok: [], api: [] });
			const pickHook = React.useState({ grok: {}, api: {} });
			const applyNote = React.useState("");
			const loadedHook = React.useState({});
			function loadSubs() {
				fetchChannels().then(function (out) {
					const j = out.j || {};
					const next = {};
					(j.subscriptions || []).forEach(function (s) {
						if (!s || !s.id) return;
						const id = s.id === "chatgpt" ? "gpt" : s.id;
						next[id] = { bound: s.bound === true, model: s.model || "", hint: s.hint || "" };
					});
					stateHook[1](next);
					const first = PROXY_ROWS.filter(function (r) { return next[r.id]; })[0];
					if (first && !next[openHook[0]]) openHook[1](first.id);
					const live = next.grok ? "grok" : (first && first.id === "gpt" ? "gpt" : "");
					if (live) loadLive(live);
				});
			}
			React.useEffect(function () {
				loadSubs();
			}, []);
			function setMode(id, mode) {
				const cur = modeHook[0];
				const next = {};
				for (const k in cur) next[k] = cur[k];
				next[id] = mode;
				modeHook[1](next);
				noteHook[1]("");
				if (mode === "model") loadLive(id);
			}
			function loadLive(id) {
				// GPT: the company's list, kept by the gateway (it tries each model once to learn
				// its levels, pictures and tier). Grok: this desk's own list.
				if (id !== "grok" && id !== "gpt") {
					noteHook[1]("这个订阅还没接通，识别不到可调用模型。");
					return;
				}
				postChannels({ action: "list-models", vendor: id }).then(function (out) {
					const j = out.j || {};
					loadedHook[1](function (prev) { const n = Object.assign({}, prev); n[id] = true; return n; });
					if (!out.ok) { noteHook[1](channelsErr(out)); return; }
					const cat = {};
					for (const k in catHook[0]) cat[k] = catHook[0][k];
					cat[id] = Array.isArray(j.models) ? j.models : [];
					catHook[1](cat);
					// Tick what this desk already lists, so the page shows the current
					// choice instead of an empty form that looks like nothing was saved.
					postChannels({ action: "picked-models", vendor: id }).then(function (got) {
						const picked = got.ok && got.j && Array.isArray(got.j.models) ? got.j.models : [];
						if (!picked.length) return;
						const bag = {};
						picked.forEach(function (m) {
							const known = cat[id].find(function (c) { return c.id === m.id; });
							if (!known) return;
							const efforts = {};
							(m.efforts || []).forEach(function (e) { efforts[e] = true; });
							bag[m.id] = { on: true, fast: !!known.fastOn, efforts: efforts, fastEffort: "" };
						});
						putBag(id, bag);
					});
				});
			}
			function bagOf(vendor) {
				return pickHook[0][vendor] || {};
			}
			function putBag(vendor, bag) {
				pickHook[1](function (prev) {
					const pick = {};
					for (const k in prev) pick[k] = prev[k];
					pick[vendor] = bag;
					return pick;
				});
			}
			function editRow(vendor, id, fn) {
				const bag = {};
				const cur = bagOf(vendor);
				for (const k in cur) bag[k] = cur[k];
				const row = bag[id] || { on: true, fast: false, efforts: {}, fastEffort: "" };
				bag[id] = fn({ on: row.on, fast: row.fast, efforts: Object.assign({}, row.efforts || {}), fastEffort: row.fastEffort || "" });
				putBag(vendor, bag);
				applyNote[1]("");
			}
			function toggleModel(vendor, model, on) {
				editRow(vendor, model.id, function () {
					const efforts = {};
					if (on) (model.efforts || []).forEach(function (e) { efforts[e] = true; });
					return { on: on, fast: on && !!model.fastOn, efforts: efforts, fastEffort: "" };
				});
			}
			function toggleEffort(vendor, id, effort, on) {
				editRow(vendor, id, function (row) {
					row.on = true;
					row.efforts[effort] = on;
					return row;
				});
			}
			function toggleFast(vendor, id, on) {
				editRow(vendor, id, function (row) {
					row.on = true;
					row.fast = on;
					return row;
				});
			}
			function pickedCount(vendor) {
				const bag = bagOf(vendor);
				return Object.keys(bag).filter(function (id) { return bag[id] && bag[id].on; }).length;
			}
			function applyVendor(vendor) {
				const models = [];
				const bag = bagOf(vendor);
				Object.keys(bag).forEach(function (id) {
					const row = bag[id];
					if (!row || !row.on) return;
					const efforts = [];
					Object.keys(row.efforts || {}).forEach(function (e) { if (row.efforts[e]) efforts.push(e); });
					const known = (catHook[0][vendor] || []).find(function (c) { return c.id === id; });
					models.push({ id: id, efforts: efforts, fast: !!row.fast, image: !!(known && known.image), context: (known && known.context) || 0 });
				});
				if (!models.length) { applyNote[1]("先勾选要放进对话框的模型。"); return; }
				applyNote[1]("正在写入…");
				postChannels({ action: "apply-models", vendor: vendor, models: models }).then(function (out) {
					if (!out.ok) { applyNote[1](channelsErr(out)); return; }
					const fastNote = out.j && out.j.fast > 0 ? "其中 " + out.j.fast + " 个走加速通道。" : (out.j && out.j.fast < 0 ? "加速没记上，服务器网关需要更新。" : "");
					if (out.j && out.j.company) {
						applyNote[1]("已保存 " + models.length + " 个，全公司生效：" + (out.j.live ? "你这台现在就能选，" : "你这台关掉再打开就能选，") + "其他人下次登录时更新。");
						return;
					}
					applyNote[1]((out.j && out.j.live
						? "已应用 " + models.length + " 个，对话框里现在就能选。"
						: "已写入 " + models.length + " 个。关掉再打开，对话框里就是勾上的。") + fastNote);
				});
			}
			function catalogRows(vendor, models) {
				const bag = bagOf(vendor);
				if (!models || !models.length) {
					return el("div", { className: "cs-vendor-msg" },
						(vendor === "grok" || vendor === "gpt") && !loadedHook[0][vendor]
							? (vendor === "gpt" ? "正在向订阅要模型列表，第一次会逐个试一下每个模型能做什么，约一分钟…" : "正在向订阅要模型列表…")
							: "这个订阅还没接通，没有可识别的模型。");
				}
				return el("div", { className: "cs-mlist" }, models.map(function (model) {
					const row = bag[model.id] || {};
					const on = row.on === true;
					const ctxText = contextText(model.context);
					return el("div", { className: "cs-mrow" + (on ? "" : " cs-mrow-off"), key: model.id },
						el("button", {
							type: "button",
							role: "checkbox",
							"aria-checked": on,
							"aria-label": model.id,
							className: "cs-tick" + (on ? " is-on" : ""),
							onClick: function () { toggleModel(vendor, model, !on); }
						}, TICK_SVG),
						el("div", { className: "cs-mrow-name" },
							el("span", null, model.id),
							model.image ? badge("识图") : null,
							ctxText ? badge(ctxText + " 上下文") : null
						),
						on ? el("div", { className: "cs-mrow-tiers" },
							model.fast ? el("button", {
								type: "button",
								className: "cs-chip cs-chip-fast" + (row.fast ? " is-on" : ""),
								"aria-pressed": !!row.fast,
								title: "走 xAI 加速通道（priority），出字更快",
								onClick: function () { toggleFast(vendor, model.id, !row.fast); }
							}, BOLT_SVG, "加速") : (model.fastModel ? badge("加速模型", "warn") : null),
							(model.efforts || []).map(function (effort) {
								const lit = !!(row.efforts && row.efforts[effort]);
								return el("button", {
									type: "button",
									key: effort,
									className: "cs-chip" + (lit ? " is-on" : ""),
									"aria-pressed": lit,
									onClick: function () { toggleEffort(vendor, model.id, effort, !lit); }
								}, effortText(effort));
							})
						) : null
					);
				}));
			}
			// Only the subscriptions this site offers (SITE_SUBSCRIPTIONS on the server); before the list arrives, none.
			const offered = PROXY_ROWS.filter(function (row) { return Object.prototype.hasOwnProperty.call(stateHook[0], row.id); });
			const cards = offered.map(function (row) {
				const open = openHook[0] === row.id;
				const mode = modeHook[0][row.id] || "sub";
				const st = stateHook[0][row.id] || {};
				const picks = row.id === "grok" || row.id === "gpt";
				const count = picks ? pickedCount(row.id) : 0;
				const body = !open ? null : el("div", { className: "cs-vendor-body" },
					el("div", { className: "cs-vendor-bar" },
						el("div", { className: "cs-seg", role: "tablist" },
							el("button", { type: "button", className: mode === "sub" ? "is-on" : "", onClick: function () { setMode(row.id, "sub"); } }, "登录订阅"),
							el("button", { type: "button", className: mode === "model" ? "is-on" : "", onClick: function () { setMode(row.id, "model"); } }, "选择模型")
						),
						mode === "model" && picks ? el("span", { className: "cs-set-gx" }, "已选 " + count + " 个") : null
					),
					mode === "sub"
						? el("div", { className: "cs-vendor-msg" }, st.bound
							? "订阅已登录，由服务器网关代管登录态，过期会自动续。"
							: "订阅登录要跳到对方账号页，这台还没有这个登录插件。")
						: catalogRows(row.id, catHook[0][row.id] || []),
					mode === "model" && picks ? el("div", { className: "cs-set-foot" },
						el("p", { className: "cs-set-note" }, applyNote[0] || (row.id === "gpt"
							? "勾选的模型和档位给全公司用，员工的模型菜单里只有这些。"
							: "勾选的模型和档位会出现在对话框的模型菜单里。")),
						btn(row.id === "gpt" ? "保存给全公司" : "应用到对话框", { tone: "primary", onClick: function () { applyVendor(row.id); } })
					) : null
				);
				return el("div", { className: "cs-vendor" + (open ? " is-open" : ""), key: row.id },
					el("button", {
						type: "button",
						className: "cs-vendor-head",
						"aria-expanded": open,
						onClick: function () { openHook[1](open ? "" : row.id); }
					},
						vendorLogo(row.mark),
						el("span", { className: "cs-set-main" },
							el("span", { className: "cs-set-rt" }, el("span", null, row.label)),
							el("span", { className: "cs-set-rd", style: { display: "block" } }, st.bound ? "订阅已登录" + (count ? " · 对话框里 " + count + " 个模型" : "") : "未登录")
						),
						st.bound ? badge("已连接", "ok", true) : badge("未连接"),
						el("span", { className: "cs-vendor-chev", "aria-hidden": "true" })
					),
					body
				);
			});
			const pct = quotaPercent(q);
			return el("div", { className: "cs-set", "data-mark": "company-proxy-fold-v1" },
				el("div", { className: "cs-quota" },
					el("div", { className: "cs-quota-main" },
						el("div", { className: "cs-quota-k", style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 } },
							el("span", null, (q.vendor === "gpt" ? "GPT" : "Grok") + " 订阅剩余额度"), quotaRefresh(q)),
						el("div", { className: "cs-quota-v" }, pct == null ? "—" : quotaPctText(q, pct) + "%", el("small", null, quotaSub(q))),
						meter(pct)
					)
				),
				el("section", { className: "cs-set-group" },
					el("div", { className: "cs-set-gh" }, el("span", { className: "cs-set-gl" }, "订阅反代")),
					cards,
					setNote(noteHook[0])
				),
				el(ServerKeyForm, null)
			);
		}

		function ModelsLook() {
			const qHook = React.useState({ loaded: false, usedPercent: null, remainingPercent: null, plan: "", kind: "", resetsAt: "", err: "" });
			const chHook = React.useState({ loaded: false, rows: [] });
			React.useEffect(function () {
				fetchQuota().then(function (out) {
					const j = out.j || {};
					qHook[1]({
						loaded: true,
						usedPercent: out.ok ? j.usedPercent : null,
						remainingPercent: out.ok ? j.remainingPercent : null,
						plan: (out.ok && j.plan) || "",
						kind: (out.ok && j.kind) || "",
						resetsAt: (out.ok && j.resetsAt) || "",
						underOne: !!(out.ok && j.underOne),
						err: out.ok ? "" : ((j.error && j.error.message) || j.error || ("http-" + out.status))
					});
				});
				fetchChannels().then(function (out) {
					const j = out.j || {};
					const rows = [];
					const seen = {};
					function push(id, label) {
						const key = String(id || label || "");
						if (!key || seen[key]) return;
						seen[key] = 1;
						rows.push({ id: key, label: label || key });
					}
					(j.subscriptions || []).forEach(function (s) { push(s.id, s.label || s.id); });
					(j.models || []).forEach(function (m) { push(m.id, m.label || m.id); });
					if (!rows.length) {
						push("deepseek", "DeepSeek");
						push("grok", "Grok");
					}
					chHook[1]({ loaded: true, rows: rows });
				});
			}, []);
			return React.createElement("div", { className: "cs-people", "data-mark": "company-models-look-v1" },
				React.createElement("p", { className: "cs-sub-quota" }, "订阅剩余额度 " + quotaLine(qHook[0])),
				React.createElement("h2", null, "模型"),
				React.createElement("p", null, "外观对齐官方列表。模型经公司反代出去，这里不填 API key。"),
				chHook[0].rows.map(function (row) {
					return React.createElement("div", { className: "cs-model-card", key: row.id },
						React.createElement("span", { className: "cs-model-dot" }),
						React.createElement("span", { className: "cs-model-name" }, row.label),
						React.createElement("span", { className: "cs-model-note" }, "公司反代")
					);
				})
			);
		}

		function SubSection() {
			useShellPulse();
			const stHook = React.useState({ loaded: false, enabled: true, grokBound: false, err: "" });
			const qHook = React.useState({ loaded: false, usedPercent: null, remainingPercent: null, plan: "", kind: "", resetsAt: "", err: "" });
			const chHook = React.useState({ loaded: false, subscriptions: [], models: [], err: "" });
			const formHook = React.useState("");
			const subVendorHook = React.useState("grok");
			const presetHook = React.useState("openai");
			const idHook = React.useState("");
			const upHook = React.useState("");
			const modelsHook = React.useState("");
			const keyHook = React.useState("");
			const noteHook = React.useState("");
			const busyHook = React.useState(false);
			function applyPreset(name) {
				const p = KEY_PRESETS[name] || KEY_PRESETS.custom;
				presetHook[1](name);
				idHook[1](p.id);
				if (name !== "custom") {
					upHook[1]("");
					modelsHook[1]("");
				}
			}
			function loadQuota() {
				qHook[1]({ loaded: false, usedPercent: null, remainingPercent: null, plan: "", kind: "", resetsAt: "", err: "" });
				fetchQuota().then(function (out) {
					const j = out.j || {};
					if (!out.ok) {
						qHook[1]({ loaded: true, usedPercent: null, remainingPercent: null, plan: "", kind: "", resetsAt: "", err: (j.error && j.error.message) || j.error || ("http-" + out.status) });
						pulse();
						return;
					}
					qHook[1]({
						loaded: true,
						usedPercent: j.usedPercent,
						remainingPercent: j.remainingPercent,
						plan: j.plan || "",
						kind: j.kind || "",
						resetsAt: j.resetsAt || "",
						err: ""
					});
					pulse();
				});
			}
			function loadChannels() {
				fetchChannels().then(function (out) {
					const j = out.j || {};
					if (!out.ok) {
						chHook[1]({ loaded: true, subscriptions: [], models: [], err: channelsErr(out) });
						return;
					}
					chHook[1]({
						loaded: true,
						subscriptions: Array.isArray(j.subscriptions) ? j.subscriptions : [],
						models: Array.isArray(j.models) ? j.models : [],
						err: ""
					});
				});
			}
			React.useEffect(function () {
				if (shellRole !== "admin") return;
				fetch("/company/grok-fast", {
					credentials: "same-origin",
					headers: { "Accept": "application/json" }
				}).then(function (res) {
					return res.json().then(function (j) {
						if (!res.ok || !j || j.ok === false) {
							stHook[1]({ loaded: true, enabled: true, grokBound: false, err: (j && (j.error && j.error.message || j.error)) || ("http-" + res.status) });
							return;
						}
						stHook[1]({
							loaded: true,
							enabled: j.enabled !== false,
							grokBound: j.grokBound === true,
							err: ""
						});
					}, function () {
						stHook[1]({ loaded: true, enabled: true, grokBound: false, err: "http-" + res.status });
					});
				}, function () {
					stHook[1]({ loaded: true, enabled: true, grokBound: false, err: "control-down" });
				});
				loadQuota();
				loadChannels();
			}, [shellRole]);
			if (shellRole !== "admin") return null;
			const st = stHook[0];
			const ch = chHook[0];
			const formMode = formHook[0];
			const bound = st.grokBound ? "办公机 OAuth 在线" : "办公机 OAuth 未读到";
			const fast = st.loaded ? (st.enabled ? "Grok Fast 开" : "Grok Fast 关") : "正在读状态…";
			function runJoin(body, okNote) {
				if (busyHook[0]) return;
				busyHook[1](true);
				noteHook[1]("");
				postChannels(body).then(function (out) {
					busyHook[1](false);
					if (!out.ok) {
						noteHook[1](channelsErr(out));
						return;
					}
					keyHook[1]("");
					noteHook[1](okNote);
					loadChannels();
				});
			}
			const joinRow = React.createElement("div", { className: "cs-join-row", "data-mark": "company-join-channels-v1" },
				React.createElement("button", {
					type: "button",
					className: formMode === "sub" ? "is-on" : "",
					disabled: busyHook[0],
					onClick: function () { formHook[1](formMode === "sub" ? "" : "sub"); noteHook[1](""); }
				}, "加入订阅"),
				React.createElement("button", {
					type: "button",
					className: formMode === "key" ? "is-on" : "",
					disabled: busyHook[0],
					onClick: function () { formHook[1](formMode === "key" ? "" : "key"); noteHook[1](""); }
				}, "加入模型")
			);
			const subForm = formMode !== "sub" ? null : React.createElement("form", {
				onSubmit: function (ev) {
					ev.preventDefault();
					const vendor = String(subVendorHook[0] || "grok");
					runJoin({ action: "add-sub", vendor: vendor }, vendor === "grok" ? "已核对 Grok 订阅" : "已记下");
				}
			},
				React.createElement("label", null, "订阅厂家",
					React.createElement("select", {
						value: subVendorHook[0],
						disabled: busyHook[0],
						onChange: function (e) { subVendorHook[1](e.target.value); }
					},
						React.createElement("option", { value: "grok" }, "Grok（办公机 OAuth）"),
						React.createElement("option", { value: "chatgpt" }, "ChatGPT"),
						React.createElement("option", { value: "claude" }, "Claude")
					)
				),
				React.createElement("p", null, "Grok 正本只在办公 Win。ChatGPT / Claude 账号订阅这轮还没接通，请改用加入模型填 API key。钥匙不下发到这台。"),
				React.createElement("button", { type: "submit", disabled: busyHook[0] }, "确认加入")
			);
			const keyForm = formMode !== "key" ? null : React.createElement("form", {
				onSubmit: function (ev) {
					ev.preventDefault();
					const preset = String(presetHook[0] || "custom");
					const body = {
						action: "add-key",
						preset: preset,
						key: String(keyHook[0] || "")
					};
					if (preset === "custom") {
						body.id = String(idHook[0] || "").trim().toLowerCase();
						body.up = String(upHook[0] || "").trim();
						body.models = String(modelsHook[0] || "").trim();
					} else if (String(modelsHook[0] || "").trim()) {
						body.models = String(modelsHook[0] || "").trim();
					}
					runJoin(body, "已加入模型通道");
				}
			},
				React.createElement("label", null, "预设",
					React.createElement("select", {
						value: presetHook[0],
						disabled: busyHook[0],
						onChange: function (e) { applyPreset(e.target.value); }
					},
						React.createElement("option", { value: "deepseek" }, "DeepSeek"),
						React.createElement("option", { value: "openai" }, "OpenAI / GPT"),
						React.createElement("option", { value: "anthropic" }, "Anthropic / Claude"),
						React.createElement("option", { value: "kimi" }, "Kimi"),
						React.createElement("option", { value: "glm" }, "智谱 GLM"),
						React.createElement("option", { value: "xai" }, "xAI / Grok API key"),
						React.createElement("option", { value: "custom" }, "自定义")
					)
				),
				presetHook[0] === "custom" ? React.createElement("label", null, "通道 id",
					React.createElement("input", {
						value: idHook[0],
						disabled: busyHook[0],
						onChange: function (e) { idHook[1](e.target.value); },
						placeholder: "kimi"
					})
				) : null,
				presetHook[0] === "custom" ? React.createElement("label", null, "上游 URL",
					React.createElement("input", {
						value: upHook[0],
						disabled: busyHook[0],
						onChange: function (e) { upHook[1](e.target.value); }
					})
				) : null,
				React.createElement("label", null, "模型名（逗号分隔，可空）",
					React.createElement("input", {
						value: modelsHook[0],
						disabled: busyHook[0],
						onChange: function (e) { modelsHook[1](e.target.value); }
					})
				),
				React.createElement("label", null, "API key（只写 Win，界面不回显）",
					React.createElement("input", {
						type: "password",
						"data-company-key": "1",
						value: keyHook[0],
						disabled: busyHook[0],
						onChange: function (e) { keyHook[1](e.target.value); },
						autoComplete: "off"
					})
				),
				React.createElement("p", null, "员工机仍只打公司网关。key 留在办公 Win。"),
				React.createElement("button", { type: "submit", disabled: busyHook[0] }, "确认加入")
			);
			const channelModels = {
				grok: "grok-4.7, grok-4.6",
				deepseek: "deepseek-v4-pro, deepseek-v4-flash, deepseek-flash"
			};
			function modelCell(id, listed) {
				if (listed && listed.length) return listed.join(", ");
				return channelModels[id] || "—";
			}
			function quotaCell(id) {
				if (id !== "grok") return "无单独额度";
				const q = qHook[0];
				if (!q || !q.loaded) return "正在读…";
				if (q.err) return "未接通";
				const left = q.remainingPercent == null ? "—" : (Number(q.remainingPercent).toFixed(0) + "%");
				const used = q.usedPercent == null ? "—" : (Number(q.usedPercent).toFixed(0) + "%");
				return "剩 " + left + " · 已用 " + used;
			}
			const subRows = (ch.subscriptions || []).map(function (s) {
				return React.createElement("tr", { key: "sub-" + s.id },
					React.createElement("td", null, s.label || s.id),
					React.createElement("td", null, "订阅"),
					React.createElement("td", null, s.bound ? "已接" : "未接"),
					React.createElement("td", null, modelCell(s.id, s.models)),
					React.createElement("td", null, quotaCell(s.id))
				);
			});
			const modelRows = (ch.models || []).map(function (m) {
				const extra = m.id !== "gpt" && m.id !== "opus" && m.id !== "deepseek";
				return React.createElement("tr", { key: "m-" + m.id },
					React.createElement("td", null, m.label || m.id),
					React.createElement("td", null, "key"),
					React.createElement("td", null, m.bound ? "已接" : "未接", extra && m.bound ? React.createElement("button", {
						type: "button",
						className: "cs-kernel-btn",
						disabled: busyHook[0],
						style: { marginLeft: "8px" },
						onClick: function () {
							if (!window.confirm("断开通道 " + m.id + " ？钥匙从办公机去掉。")) return;
							runJoin({ action: "drop-key", id: m.id }, "已断开 " + m.id);
						}
					}, "断开") : null),
					React.createElement("td", null, modelCell(m.id, m.models)),
					React.createElement("td", null, quotaCell(m.id))
				);
			});
			return React.createElement("div", { className: "cs-people" },
				React.createElement("h2", null, "模型"),
				React.createElement("p", null, "Grok 订阅正本只在办公 Win。本机不走 grok.com OAuth，也不装官方订阅插件。钥匙不下发。"),
				React.createElement("p", null, quotaLine(qHook[0])),
				React.createElement("button", {
					type: "button",
					className: "cs-kernel-btn",
					onClick: function () { loadQuota(); }
				}, "刷新额度"),
				React.createElement("p", null, bound + "。 " + fast + "。开关在「快速推理」。"),
				joinRow,
				subForm,
				keyForm,
				noteHook[0] ? React.createElement("p", { className: "cs-people-note" }, noteHook[0]) : null,
				st.err ? React.createElement("p", { className: "cs-people-note" }, "状态口未接通：" + String(st.err)) : null,
				ch.err ? React.createElement("p", { className: "cs-people-note" }, "通道口未接通：" + String(ch.err)) : null,
				React.createElement("div", { className: "cs-sub-wrap" },
					React.createElement("table", { className: "cs-sub-table" },
						React.createElement("thead", null,
							React.createElement("tr", null,
								React.createElement("th", null, "通道"),
								React.createElement("th", null, "种类"),
								React.createElement("th", null, "状态"),
								React.createElement("th", null, "模型"),
								React.createElement("th", null, "额度")
							)
						),
						React.createElement("tbody", null,
							subRows.concat(modelRows).length
								? subRows.concat(modelRows)
								: React.createElement("tr", null, React.createElement("td", { colSpan: 5 }, ch.loaded ? "还没有通道回包" : "正在读通道…"))
						)
					)
				)
			);
		}

		function fmtLoginAt(unix) {
			const n = Number(unix) || 0;
			if (n < 1) return "从未";
			try {
				return new Date(n * 1000).toLocaleString("zh-CN", { hour12: false });
			} catch (err) {
				return String(n);
			}
		}

		function tokText(n) {
			n = Number(n) || 0;
			if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
			if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + "M";
			if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + "K";
			return String(n);
		}
		function FloorSection() {
			useShellPulse();
			const q = useQuota();
			React.useEffect(function () {
				mailboxApi().catch(function () {});
			}, []);
			const rows = floorRows.slice().sort(function (a, b) {
				if (!!b.online !== !!a.online) return a.online ? -1 : 1;
				return (Number(b.tokens_7d) || 0) - (Number(a.tokens_7d) || 0);
			});
			const total = spendSnap && spendSnap.total ? spendSnap.total : { calls: 0, input: 0, output: 0, cached: 0 };
			const totalTokens = spendSnap && typeof spendSnap.total_tokens === "number" ? spendSnap.total_tokens : 0;
			const days = spendSnap && spendSnap.days ? spendSnap.days : 7;
			const online = rows.filter(function (r) { return r.online; }).length;
			const pct = quotaPercent(q);
			const hit = total.input ? Math.round((total.cached || 0) * 100 / total.input) : 0;
			return setPage("同事", "谁在线，最近用了多少。电脑和手机上的 AI 用量都算在内。",
				el("div", { className: "cs-stats" },
					el("div", { className: "cs-stat" },
						el("div", { className: "cs-stat-k", style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 } },
							el("span", null, "AI 额度剩余"), quotaRefresh(q)),
						el("div", { className: "cs-stat-v" }, pct == null ? "—" : quotaPctText(q, pct), pct == null ? null : el("small", null, "%")),
						meter(pct),
						el("div", { className: "cs-stat-s" }, quotaSub(q))
					),
					el("div", { className: "cs-stat" },
						el("div", { className: "cs-stat-k" }, "在线"),
						el("div", { className: "cs-stat-v" }, online, el("small", null, "/ " + rows.length)),
						el("div", { className: "cs-stat-s" }, rows.length ? "按在线、用量排序" : "还没有花名册")
					),
					el("div", { className: "cs-stat" },
						el("div", { className: "cs-stat-k" }, "近 " + days + " 天用量"),
						el("div", { className: "cs-stat-v" }, tokText(totalTokens)),
						el("div", { className: "cs-stat-s" }, (total.calls || 0) + " 次 AI 调用")
					)
				),
				setGroup("people", "成员", rows.length ? rows.length + " 人" : null, rows.length ? rows.map(function (r) {
					const who = personOf(r.login) || r;
					return setRow(r.login, {
						lead: avatar(displayName(who), !!r.online, false, who.avatar),
						title: displayName(who),
						badges: el("span", { key: "role" }, badge(peopleRoleText(r.role), r.role === "admin" ? "brand" : "")),
						desc: (r.online ? "在线" + (r.online_on ? "（" + r.online_on + "）" : "") : "离线") + "  ·  " + deptName(who.dept || r.dept) + "  ·  最后登录 " + (fmtLoginAt(r.last_login_unix) || "—"),
						side: el("span", { className: "cs-num cs-strong", title: (r.calls_7d || 0) + " 次调用" }, tokText(r.tokens_7d) + " tok")
					});
				}) : setEmpty("none", "还没有花名册回包"))
			);
		}


		function PeopleSection() {
			useShellPulse();
			const loginHook = React.useState("");
			const passHook = React.useState("");
			const roleHook = React.useState("employee");
			const deptHook = React.useState("");
			const nameHook = React.useState("");
			const newDeptHook = React.useState("");
			const renameHook = React.useState(null);
			const noteHook = React.useState("");
			const toneHook = React.useState("");   // "err" paints the note red
			const busyHook = React.useState(false);
			const pendingHook = React.useState(null);
			// company-login-sms-v1: each person's mobile number (for 手机验证码登录), admins only; never in the public roster.
			const phonesHook = React.useState({});
			const phoneEditHook = React.useState(null);   // { login, value }
			const newPhoneHook = React.useState("");
			const rowsHook = React.useState(PEOPLE.filter(function (p) { return p && p.login; }));
			const phoneAdmin = shellRole === "admin";
			React.useEffect(function () {
				peopleApi(null).then(function () {
					rowsHook[1](PEOPLE.filter(function (p) { return p && p.login; }));
				}, function (err) {
					noteHook[1](peopleErr(err && err.message));
				});
				if (phoneAdmin) peopleApi({ action: "phones" }).then(function (j) { if (j && j.phones) phonesHook[1](j.phones); }, function () {});
			}, []);
			if (!canManagePeople()) return null;
			function refreshRows() {
				rowsHook[1](PEOPLE.filter(function (p) { return p && p.login; }));
			}
			function runAction(body, okNote) {
				if (busyHook[0]) return;
				busyHook[1](true);
				noteHook[1]("");
				toneHook[1]("");
				pendingHook[1](null);
				peopleApi(body).then(function (j) {
					refreshRows();
					if (j && j.phones && phoneAdmin) phonesHook[1](j.phones);
					busyHook[1](false);
					if (body && body.action === "gw-revoke" && j && typeof j.revoked === "number") {
						noteHook[1](okNote + "（" + j.revoked + " 把）");
					} else {
						noteHook[1](okNote);
					}
				}, function (err) {
					busyHook[1](false);
					toneHook[1]("err");
					noteHook[1](peopleErr(err && err.message));
				});
			}
			function pendingOf(login) {
				const p = pendingHook[0];
				return p && p.login === login ? p.kind : "";
			}
			function deptChoices(current) {
				const list = DEPTS.map(function (d) { return { value: d.id, label: d.name }; });
				if (current && !DEPTS.some(function (d) { return d.id === current; })) list.unshift({ value: current, label: current });
				return list;
			}
			const newDept = deptHook[0] || (DEPTS[0] && DEPTS[0].id) || "";
			function roleChoices() {
				const list = [{ value: "employee", label: "员工" }, { value: "director", label: "总监" }];
				if (shellRole === "admin") list.push({ value: "admin", label: "管理员" });
				return list;
			}
			function groupedRows() {
				const groups = {};
				rowsHook[0].forEach(function (p) {
					const d = p.dept || "";
					if (!groups[d]) groups[d] = [];
					groups[d].push(p);
				});
				const order = DEPTS.map(function (d) { return d.id; });
				return Object.keys(groups).sort(function (a, b) {
					const ia = order.indexOf(a);
					const ib = order.indexOf(b);
					return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
				}).map(function (dept) {
					return { dept: dept, people: groups[dept] };
				});
			}
			function headcount(id) {
				return rowsHook[0].filter(function (p) { return p.dept === id; }).length;
			}
			function personRows(p) {
				const off = p.status === "disabled";
				// The people service marks its seed admin; "boss" is the seed on older servers.
				const seed = p.seed === true || p.login === "boss";
				const pending = pendingOf(p.login);
				const busy = busyHook[0];
				const phone = phonesHook[0][p.login] || "";
				const editing = phoneEditHook[0] && phoneEditHook[0].login === p.login;
				const out = [setRow(p.login, {
					className: off ? "cs-set-row-off" : "",
					lead: personAvatar(p),
					title: displayName(p),
					badges: [
						off ? el("span", { key: "st" }, badge("已停用", "err")) : null,
						seed ? el("span", { key: "seed" }, badge("种子管理员", "brand")) : null
					],
					desc: "登录名 " + p.login + (seed ? "  ·  " + peopleRoleText(p.role) + "  ·  " + deptName(p.dept) : "") +
						(phoneAdmin ? "  ·  " + (phone ? "手机 " + phone : "未登记手机号") : ""),
					side: [
						phoneAdmin ? btn(phone ? "改手机号" : "登记手机号", {
							key: "phone",
							small: true,
							tone: "ghost",
							disabled: busy,
							onClick: function () { phoneEditHook[1]({ login: p.login, value: phone }); }
						}) : null,
						seed ? null : el("span", { key: "role" }, selectBox(p.role || "employee", roleChoices(), function (v) {
							runAction({ action: "set", login: p.login, role: v }, p.login + " → " + peopleRoleText(v));
						}, busy)),
						seed ? null : el("span", { key: "dept" }, selectBox(p.dept || "", deptChoices(p.dept), function (v) {
							runAction({ action: "set", login: p.login, dept: v }, displayName(p) + " → " + deptName(v));
						}, busy)),
						seed ? null : btn(off ? "恢复" : "停用", {
							key: "toggle",
							small: true,
							tone: off ? "" : "danger",
							disabled: busy,
							onClick: function () { pendingHook[1]({ kind: off ? "enable" : "disable", login: p.login }); }
						}),
						seed ? null : btn("吊销令牌", {
							key: "revoke",
							small: true,
							tone: "ghost",
							disabled: busy,
							onClick: function () { pendingHook[1]({ kind: "revoke", login: p.login }); }
						})
					]
				})];
				if (editing) {
					out.push(el("form", {
						className: "cs-set-row",
						key: p.login + "-phone",
						onSubmit: function (ev) {
							ev.preventDefault();
							const v = String(phoneEditHook[0].value || "").trim();
							runAction({ action: "set", login: p.login, phone: v }, v ? displayName(p) + " 的手机号已登记，可以用验证码登录" : "已清除 " + displayName(p) + " 的手机号");
							phoneEditHook[1](null);
						}
					},
						el("input", {
							className: "cs-input",
							autoFocus: true,
							inputMode: "numeric",
							maxLength: 16,
							value: phoneEditHook[0].value,
							placeholder: "11 位手机号，留空就是清除",
							onChange: function (e) { phoneEditHook[1]({ login: p.login, value: e.target.value }); },
							onKeyDown: function (e) { if (e.key === "Escape") phoneEditHook[1](null); }
						}),
						btn("保存", { submit: true, small: true, tone: "primary", disabled: busy }),
						btn("取消", { small: true, tone: "ghost", onClick: function () { phoneEditHook[1](null); } })
					));
				}
				if (pending) {
					let text = "";
					let go = "";
					let body = null;
					let okNote = "";
					if (pending === "disable") {
						text = "停用后 " + p.login + " 不能登录，已登录的电脑和手机立刻下线。";
						go = "确定停用";
						body = { action: "disable", login: p.login };
						okNote = "已停用 " + p.login;
					} else if (pending === "enable") {
						text = "恢复后 " + p.login + " 可以再登录。";
						go = "确定恢复";
						body = { action: "enable", login: p.login };
						okNote = "已恢复 " + p.login;
					} else {
						text = p.login + " 当前的模型令牌立刻失效，下次登录会领新的。";
						go = "确定吊销";
						body = { action: "gw-revoke", login: p.login };
						okNote = "已吊销 " + p.login + " 的网关令牌";
					}
					out.push(el("div", { className: "cs-confirm", key: p.login + "-confirm" },
						el("span", null, text),
						btn("取消", { small: true, tone: "ghost", disabled: busy, onClick: function () { pendingHook[1](null); } }),
						btn(go, { small: true, tone: pending === "enable" ? "primary" : "danger-solid", disabled: busy, onClick: function () { runAction(body, okNote); } })
					));
				}
				return out;
			}
			function submit(ev) {
				ev.preventDefault();
				const login = String(loginHook[0] || "").trim().toLowerCase();
				const password = String(passHook[0] || "");
				// Say which box is wrong: "both are required" read like a bug when only the
				// password was too short (a 6-digit password was refused without saying so).
				toneHook[1]("err");
				if (!login) { noteHook[1]("先填登录名。"); return; }
				if (!/^[a-z0-9][a-z0-9._-]{1,15}$/.test(login)) {
					noteHook[1]("登录名只能用小写字母、数字和 . _ -，2 到 16 位（手机号可以）；中文请填在「显示名」里。");
					return;
				}
				if (password.length < 6) {
					noteHook[1]("初始密码至少 6 位，现在是 " + password.length + " 位。");
					return;
				}
				const phone = String(newPhoneHook[0] || "").trim();
				if (phone && !/^(\+?86)?1[3-9]\d{9}$/.test(phone.replace(/[\s-]/g, ""))) {
					noteHook[1](peopleErr("phone-bad"));
					return;
				}
				toneHook[1]("");
				const body = {
					action: "add",
					login: login,
					role: roleHook[0] || "employee",
					dept: newDept,
					name: String(nameHook[0] || "").trim(),
					password: password
				};
				if (phone && phoneAdmin) body.phone = phone;
				runAction(body, "已发放 " + login);
				passHook[1]("");
				nameHook[1]("");
				newPhoneHook[1]("");
			}
			return setPage("人员", "发放账号，管理部门，调整角色。停用后这个人立刻不能再登录。",
				groupedRows().map(function (g) {
					return setGroup(g.dept || "none", "部门 · " + deptName(g.dept), g.people.length + " 人",
						g.people.reduce(function (acc, p) { return acc.concat(personRows(p)); }, []));
				}),
				setGroup("depts", "部门管理", DEPTS.length + " 个部门", DEPTS.map(function (d) {
					const n = headcount(d.id);
					const renaming = renameHook[0] && renameHook[0].id === d.id;
					if (renaming) {
						return el("form", {
							className: "cs-set-row",
							key: d.id,
							onSubmit: function (ev) {
								ev.preventDefault();
								runAction({ action: "dept-rename", id: d.id, name: renameHook[0].name }, "部门已改名为 " + renameHook[0].name);
								renameHook[1](null);
							}
						},
							el("input", {
								className: "cs-input",
								autoFocus: true,
								maxLength: 20,
								value: renameHook[0].name,
								onChange: function (e) { renameHook[1]({ id: d.id, name: e.target.value }); },
								onKeyDown: function (e) { if (e.key === "Escape") renameHook[1](null); }
							}),
							btn("保存", { submit: true, small: true, tone: "primary", disabled: busyHook[0] }),
							btn("取消", { small: true, tone: "ghost", onClick: function () { renameHook[1](null); } })
						);
					}
					return setRow(d.id, {
						title: d.name,
						desc: n ? n + " 人" : "还没有人",
						side: [
							btn("改名", { key: "rename", small: true, tone: "ghost", disabled: busyHook[0], onClick: function () { renameHook[1]({ id: d.id, name: d.name }); } }),
							btn("删除", {
								key: "remove",
								small: true,
								tone: "danger",
								disabled: busyHook[0] || n > 0 || DEPTS.length <= 1,
								onClick: function () { runAction({ action: "dept-remove", id: d.id }, "已删除部门 " + d.name); }
							})
						]
					});
				}).concat([
					el("form", {
						className: "cs-set-row",
						key: "add",
						onSubmit: function (ev) {
							ev.preventDefault();
							const name = String(newDeptHook[0] || "").trim();
							if (!name) { noteHook[1](peopleErr("dept-name-empty")); return; }
							runAction({ action: "dept-add", name: name }, "已新建部门 " + name);
							newDeptHook[1]("");
						}
					},
						el("input", {
							className: "cs-input",
							maxLength: 20,
							value: newDeptHook[0],
							placeholder: "新部门名称，例如 直播运营",
							onChange: function (e) { newDeptHook[1](e.target.value); }
						}),
						btn("新建部门", { submit: true, small: true, disabled: busyHook[0] })
					)
				])),
				el("section", { className: "cs-set-group" },
					el("div", { className: "cs-set-gh" }, el("span", { className: "cs-set-gl" }, "发放新账号")),
					el("form", { className: "cs-set-card", onSubmit: submit },
						el("div", { className: "cs-form" },
							el("label", { className: "cs-field" }, el("span", null, "显示名（可用中文）"),
								el("input", {
									className: "cs-input",
									value: nameHook[0],
									maxLength: 20,
									autoComplete: "off",
									placeholder: "例如 张三",
									onChange: function (e) { nameHook[1](e.target.value); }
								})),
							el("label", { className: "cs-field" }, el("span", null, "登录名（小写字母或数字）"),
								el("input", {
									className: "cs-input",
									value: loginHook[0],
									autoComplete: "off",
									placeholder: "例如 zhangsan",
									onChange: function (e) { loginHook[1](e.target.value); }
								})),
							el("label", { className: "cs-field" }, el("span", null, "初始密码"),
								el("input", {
									className: "cs-input",
									type: "password",
									value: passHook[0],
									autoComplete: "new-password",
									placeholder: "至少 6 位",
									onChange: function (e) { passHook[1](e.target.value); }
								})),
							phoneAdmin ? el("label", { className: "cs-field" }, el("span", null, "手机号（可选，用来验证码登录）"),
								el("input", {
									className: "cs-input",
									value: newPhoneHook[0],
									inputMode: "numeric",
									maxLength: 16,
									autoComplete: "off",
									placeholder: "11 位手机号",
									onChange: function (e) { newPhoneHook[1](e.target.value); }
								})) : null,
							el("label", { className: "cs-field" }, el("span", null, "角色"),
								selectBox(roleHook[0], roleChoices(), function (v) { roleHook[1](v); })),
							el("label", { className: "cs-field" }, el("span", null, "部门"),
								selectBox(newDept, deptChoices(), function (v) { deptHook[1](v); }))
						),
						el("div", { className: "cs-set-foot" },
							el("p", { className: "cs-set-note" }, "密码只存进 Caddy，这里不保留。"),
							btn("发放账号", { submit: true, tone: "primary", disabled: busyHook[0] })
						)
					)
				),
				setNote(noteHook[0], toneHook[0]),
				setNote("种子管理员不能停用或降权，但可以吊销令牌。总监不能设管理员。登录名发放后不能改，显示名可以随时改。" +
					(phoneAdmin ? "登记了手机号的人可以用短信验证码登录；手机号只有管理员看得到。改手机号、停用、改密码都会让这个人在已记住的电脑上重新登录。" : ""))
			);
		}

		function BrandName() {
			return null;
		}

		const DESK_OFFICIAL_IMG = /\.(png|jpe?g|gif|webp)$/;
		const DESK_SKIP_EXT = /\.(exe|dll|scr|bat|cmd|com|msi|dmg|pkg|app)$/;

		function deskFileIsOfficialImage(file) {
			const type = String(file && file.type || "").toLowerCase();
			const name = String(file && file.name || "").toLowerCase();
			if (type === "image/png" || type === "image/jpeg" || type === "image/webp" || type === "image/gif") return true;
			return DESK_OFFICIAL_IMG.test(name);
		}

		function deskLooksLikeFiles(dt) {
			if (!dt) return false;
			const types = dt.types ? Array.prototype.slice.call(dt.types) : [];
			for (let i = 0; i < types.length; i++) {
				const t = String(types[i] || "").toLowerCase();
				if (t === "files" || t.indexOf("file") >= 0 || t === "text/uri-list" || t === "application/x-tdh-artifact") return true;
			}
			if (dt.items && dt.items.length) {
				for (let i = 0; i < dt.items.length; i++) {
					if (dt.items[i].kind === "file") return true;
				}
			}
			return !!(dt.files && dt.files.length);
		}

		function deskEventFiles(dt) {
			const out = [];
			const seen = {};
			const add = function (file) {
				if (!file) return;
				const key = String(file.name || "") + ":" + String(file.size || 0);
				if (seen[key]) return;
				seen[key] = 1;
				out.push(file);
			};
			if (dt && dt.files) {
				for (let i = 0; i < dt.files.length; i++) add(dt.files[i]);
			}
			if (dt && dt.items) {
				for (let i = 0; i < dt.items.length; i++) {
					if (dt.items[i].kind === "file" && typeof dt.items[i].getAsFile === "function") {
						add(dt.items[i].getAsFile());
					}
				}
			}
			return out;
		}

		function deskSafeName(name) {
			const base = String(name || "file").replace(/\\/g, "/").split("/").pop() || "file";
			return base.replace(/[^\w.\u4e00-\u9fff-]+/g, "_").slice(0, 180) || "file";
		}

		function deskFileMention(rel) {
			const path = String(rel || "");
			if (/[\u0000-\u001f\u007f-\u009f"]/u.test(path)) return "";
			if (/\s/u.test(path)) return '@"' + path + '"';
			return "@" + path;
		}

		function deskComposerBox() {
			return document.querySelector("[data-composer-card] textarea")
				|| document.querySelector("[data-composer-seat] textarea")
				|| document.querySelector("textarea[data-phase]");
		}

		// 0.2.x composer is a rich-text editor, not a textarea. Typing through the
		// browser's own insert command is the one path such an editor accepts as
		// real input; setting its text from outside is ignored or undone.
		function deskInsertRich(chunk) {
			const box = document.querySelector("[data-composer-card] [data-composer-input]")
				|| document.querySelector("[data-composer-input]");
			if (!box || box.getAttribute("contenteditable") !== "true") return false;
			try {
				box.focus();
				const sel = window.getSelection();
				const range = document.createRange();
				range.selectNodeContents(box);
				range.collapse(false);
				sel.removeAllRanges();
				sel.addRange(range);
				const cur = String(box.textContent || "");
				const text = (cur && !/\s$/.test(cur) ? " " : "") + chunk + " ";
				return document.execCommand("insertText", false, text) === true;
			} catch (err) {
				return false;
			}
		}

		function deskInsertComposer(chunk, sessionId) {
			if (insertDeskTextFn(chunk, sessionId)) return true;
			if (deskInsertRich(chunk)) return true;
			const ta = deskComposerBox();
			if (!ta || ta.disabled || ta.readOnly) return false;
			const cur = String(ta.value || "");
			const next = cur && !/\s$/.test(cur) ? (cur + " " + chunk) : (cur + chunk);
			const desc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
			if (desc && desc.set) desc.set.call(ta, next);
			else ta.value = next;
			ta.dispatchEvent(new Event("input", { bubbles: true }));
			return true;
		}

		function deskSessionScope(forcedId) {
			const snap = typeof sessionListFn === "function" ? (sessionListFn() || {}) : {};
			// Never fall back to "the first session in the list": that put files
			// into whichever session happened to sort first.
			const id = forcedId || composerSessionId || snap.current || "";
			if (!id) return null;
			const row = (snap.byId || {})[id] || {};
			let cwd = row.cwd || "";
			if (!cwd && typeof workspaceListFn === "function") {
				const ws = workspaceListFn() || {};
				const wid = ws.current || (ws.ids && ws.ids[0]) || "";
				const wrow = (ws.byId || {})[wid] || {};
				cwd = wrow.path || wrow.cwd || "";
			}
			return { sessionId: id, cwd: cwd };
		}

		function deskInboxDir(cwd) {
			const root = String(cwd || "").replace(/[\\/]+$/, "");
			if (!root) return "";
			const sep = root.indexOf("\\") >= 0 && root.indexOf("/") < 0 ? "\\" : "/";
			return root + sep + "inbox";
		}

		function deskUploadInbox(file, scope, forcedName) {
			const name = forcedName || deskSafeName(file.name);
			const dir = deskInboxDir(scope.cwd);
			if (!dir) return Promise.resolve({ ok: false, name: name, err: "no-cwd" });
			const params = new URLSearchParams({
				sessionId: scope.sessionId,
				dir: dir,
				relativePath: name
			});
			params.set("cwd", scope.cwd);
			return fetch("/sidebar/upload?" + params.toString(), {
				method: "POST",
				headers: { "content-type": "application/octet-stream" },
				body: file,
				credentials: "same-origin"
			}).then(function (res) {
				return res.json().then(function (j) {
					const err = j && j.error && j.error.message ? String(j.error.message) : "";
					return { ok: !!(res.ok && j && j.ok && j.value), name: name, err: err };
				}, function () { return { ok: false, name: name, err: "bad-json" }; });
			}, function () { return { ok: false, name: name, err: "network" }; });
		}

		function deskUniqueName(name, used) {
			let n = deskSafeName(name);
			if (!used[n]) { used[n] = 1; return n; }
			const dot = n.lastIndexOf(".");
			const stem = dot > 0 ? n.slice(0, dot) : n;
			const ext = dot > 0 ? n.slice(dot) : "";
			let i = 2;
			let out = stem + "-" + i + ext;
			while (used[out]) { i += 1; out = stem + "-" + i + ext; }
			used[out] = 1;
			return out;
		}

		// company-native-attachments-v1. 0.2.x has its own attachments: a picture
		// shows as a thumbnail, any other file as a card with its name and type,
		// and the agent is handed the stored file. Give dropped or picked files to
		// that same intake, so they look and behave like the built-in "+ 文件".
		function deskAttachNative(files) {
			const inputs = document.querySelectorAll('input[type="file"]');
			let native = null;
			for (let i = 0; i < inputs.length; i++) {
				if (!inputs[i].closest(".cs-desk-file")) { native = inputs[i]; break; }
			}
			if (!native || typeof DataTransfer !== "function") return false;
			try {
				const dt = new DataTransfer();
				for (let i = 0; i < files.length; i++) dt.items.add(files[i]);
				native.files = dt.files;
				native.dispatchEvent(new Event("change", { bubbles: true }));
				return true;
			} catch (err) {
				return false;
			}
		}

		function landDeskFiles(fileList, sessionId) {
			const files = Array.prototype.slice.call(fileList || []).filter(function (file) {
				const name = String(file && file.name || "").toLowerCase();
				return file && file.size >= 0 && !DESK_SKIP_EXT.test(name);
			});
			if (!files.length) return Promise.resolve(0);
			if (deskAttachNative(files)) return Promise.resolve(files.length);
			const scope = deskSessionScope(sessionId);
			if (!scope) {
				window.alert("文件没写进工作区。先开一个会话再选一次。");
				return Promise.resolve(0);
			}
			if (!deskInboxDir(scope.cwd)) {
				window.alert("当前会话没有工作区路径。新开一个会话再拖。");
				return Promise.resolve(0);
			}
			const used = {};
			const jobs = files.map(function (file) {
				const name = deskUniqueName(file.name, used);
				return deskUploadInbox(file, scope, name).then(function (land) {
					if (land && land.ok) return deskFileMention("inbox/" + land.name);
					return "";
				});
			});
			return Promise.all(jobs).then(function (parts) {
				const body = parts.filter(Boolean).join(" ");
				if (!body) {
					window.alert("文件没写进工作区。再拖一次试试。");
					return 0;
				}
				if (!deskInsertComposer(body, scope.sessionId)) {
					window.alert("文件已放入 inbox/，点一下对话输入框。");
				}
				return parts.filter(Boolean).length;
			});
		}

		function deskSplitDropped(dt) {
			const files = deskEventFiles(dt).filter(function (file) {
				const name = String(file && file.name || "").toLowerCase();
				return file && file.size >= 0 && !DESK_SKIP_EXT.test(name);
			});
			const images = [];
			const extra = [];
			for (let i = 0; i < files.length; i++) {
				if (deskFileIsOfficialImage(files[i])) images.push(files[i]);
				else extra.push(files[i]);
			}
			return { images: images, extra: extra, files: files };
		}

		function deskFilesFromEntry(entry, prefix) {
			if (!entry) return Promise.resolve([]);
			if (entry.isFile) {
				return new Promise(function (resolve) {
					entry.file(function (file) { resolve(file ? [file] : []); }, function () { resolve([]); });
				});
			}
			if (!entry.isDirectory || typeof entry.createReader !== "function") return Promise.resolve([]);
			const reader = entry.createReader();
			const kids = [];
			const drain = function () {
				return new Promise(function (resolve) {
					reader.readEntries(function (batch) { resolve(batch || []); }, function () { resolve([]); });
				}).then(function (batch) {
					if (!batch.length) return kids;
					for (let i = 0; i < batch.length; i++) kids.push(batch[i]);
					return drain();
				});
			};
			return drain().then(function (list) {
				return Promise.all(list.map(function (child) {
					return deskFilesFromEntry(child, prefix + (entry.name || "") + "/");
				})).then(function (parts) {
					const out = [];
					for (let i = 0; i < parts.length; i++) {
						for (let j = 0; j < parts[i].length; j++) out.push(parts[i][j]);
					}
					return out;
				});
			});
		}

		function deskLandFromDrop(dt) {
			// An artifact card from 工件, or a file / picture from 聊天 (company-chat-forward-v1): no file in the drop itself.
			let art = null;
			try { const raw = dt && dt.getData ? dt.getData("application/x-tdh-artifact") : ""; if (raw) art = JSON.parse(raw); } catch (err) { art = null; }
			if (art && art.path) {
				if (artDrag) artDrag.done = true;
				return giveArtifactToAssistant(art);
			}
			let viewId = "";
			try { viewId = dt && dt.getData ? dt.getData("application/x-tdh-file") : ""; } catch (err) { viewId = ""; }
			if (viewId && viewStore.files.has(viewId)) {
				return landDeskFiles([viewStore.files.get(viewId)]).then(function (n) { if (n) csToast("已放进助手对话框，说说要怎么处理它"); return n; });
			}
			if (!(dt && dt.files && dt.files.length) && chatDrag && !chatDrag.done && Date.now() - chatDrag.at < 120000) return landChatDrag();
			const entries = [];
			if (dt && dt.items) {
				for (let i = 0; i < dt.items.length; i++) {
					const item = dt.items[i];
					if (!item || item.kind !== "file") continue;
					if (typeof item.webkitGetAsEntry === "function") {
						const entry = item.webkitGetAsEntry();
						if (entry) entries.push(entry);
					}
				}
			}
			const fallback = deskEventFiles(dt);
			const ready = entries.length
				? Promise.all(entries.map(function (entry) { return deskFilesFromEntry(entry, ""); })).then(function (parts) {
					const out = [];
					for (let i = 0; i < parts.length; i++) {
						for (let j = 0; j < parts[i].length; j++) out.push(parts[i][j]);
					}
					return out.length ? out : fallback;
				})
				: Promise.resolve(fallback);
			return ready.then(function (files) {
				if (!files || !files.length) {
					window.alert("没拿到文件。从访达里直接拖文件进来再试一次。");
					return 0;
				}
				return landDeskFiles(files);
			});
		}

		function ensureDeskDropLayer() {
			if (typeof document === "undefined" || !document.body) return null;
			let el = document.getElementById("cs-desk-drop");
			if (el) return el;
			el = document.createElement("div");
			el.id = "cs-desk-drop";
			el.className = "cs-desk-drop";
			el.setAttribute("aria-hidden", "true");
			const card = document.createElement("div");
			card.className = "cs-desk-drop-card";
			const title = document.createElement("div");
			title.className = "cs-desk-drop-title";
			title.textContent = "放到此处即可添加文件";
			const desc = document.createElement("div");
			desc.className = "cs-desk-drop-desc";
			desc.textContent = "可多选，表格、文档、图片都可以";
			card.appendChild(title);
			card.appendChild(desc);
			el.appendChild(card);
			document.body.appendChild(el);
			return el;
		}

		function showDeskDropLayer(on) {
			const el = ensureDeskDropLayer();
			if (!el) return;
			if (on) el.classList.add("cs-desk-drop-on");
			else el.classList.remove("cs-desk-drop-on");
		}

		function dismissOfficialImageDrop() {
			if (typeof document !== "undefined" && document.querySelectorAll) {
				const masks = document.querySelectorAll(".BInVoG_mask");
				for (let i = 0; i < masks.length; i++) {
					masks[i].style.setProperty("display", "none", "important");
				}
			}
		}

		function installDeskFileDrop() {
			if (typeof document === "undefined") return;
			if (window.__companyDeskDrop >= 10) {
				ensureDeskDropLayer();
				return;
			}
			window.__companyDeskDrop = 10;
			const cap = true;
			const arm = function (event) {
				if (!deskLooksLikeFiles(event.dataTransfer)) return;
				event.preventDefault();
				event.stopPropagation();
				if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
				showDeskDropLayer(true);
			};
			document.addEventListener("dragenter", arm, cap);
			document.addEventListener("dragover", arm, cap);
			document.addEventListener("dragleave", function (event) {
				if (!deskLooksLikeFiles(event.dataTransfer)) return;
				event.stopPropagation();
				const left = event.clientX <= 0 || event.clientY <= 0
					|| event.clientX >= window.innerWidth || event.clientY >= window.innerHeight;
				if (left) showDeskDropLayer(false);
			}, cap);
			document.addEventListener("drop", function (event) {
				if (!deskLooksLikeFiles(event.dataTransfer)) return;
				event.preventDefault();
				event.stopPropagation();
				showDeskDropLayer(false);
				dismissOfficialImageDrop();
				deskLandFromDrop(event.dataTransfer);
			}, cap);
			if (window && typeof window.addEventListener === "function") {
				window.addEventListener("keydown", function (event) {
					if (event.key === "Escape") showDeskDropLayer(false);
				});
				window.addEventListener("dragend", function () { showDeskDropLayer(false); });
				window.addEventListener("mouseup", function () { showDeskDropLayer(false); });
			}
			ensureDeskDropLayer();
		}

		function DeskFileButton(props) {
			const sessionId = props && props.sessionId;
			composerSessionId = sessionId ? String(sessionId) : "";
			// The 文件 button is gone (2026-11-18): dragging a file into the conversation does the
			// same. This slot stays so a drop knows which conversation it lands in.
			return null;
			const inputRef = React.useRef(null);
			const busyHook = React.useState(false);
			return React.createElement("span", { className: "cs-desk-file", title: "添加文件，可多选" },
				React.createElement("button", {
					type: "button",
					className: "cs-desk-file-btn",
					disabled: busyHook[0],
					onClick: function () {
						if (inputRef.current) inputRef.current.click();
					}
				}, "文件"),
				React.createElement("input", {
					ref: inputRef,
					type: "file",
					multiple: true,
					style: { display: "none" },
					onChange: function (e) {
						const files = e.target.files;
						e.target.value = "";
						busyHook[1](true);
						landDeskFiles(files, sessionId).then(function () { busyHook[1](false); }, function () { busyHook[1](false); });
					}
				})
			);
		}

		// company-chat-desk-v1 ------------------------------------------------------------
		const CHAT_PANEL = "company-chat";
		const CHAT_TAB = "company-chat";
		let chatWhere = null;
		function chatUrl() {
			if (!chatWhere) {
				chatWhere = fetch("/company/chat/where", {
					credentials: "same-origin",
					headers: { "Accept": "application/json" }
				}).then(function (res) {
					return res.json().then(function (j) {
						if (res.ok && j && j.ok && j.url) return String(j.url);
						throw new Error("relay");
					});
				}).catch(function (err) {
					chatWhere = null;
					throw err;
				});
			}
			return chatWhere;
		}
		// company-chat-notify-v1: the unread count (badge on 聊天), a popup in the window when a message comes while
		// the chat is not on screen, and the system's notification while the window is in the background. The desk's
		// host watches the chat (chat-relay.js); this page asks it every few seconds.
		let chatSnap = { count: 0, toast: null };
		const chatSubs = new Set();
		const chatStore = {
			subscribe: function (fn) { chatSubs.add(fn); return function () { chatSubs.delete(fn); }; },
			getSnapshot: function () { return chatSnap; }
		};
		function setChatSnap(next) {
			chatSnap = next;
			chatSubs.forEach(function (fn) { fn(); });
		}
		// The chat frames on screen (its column at the right edge, the left panel, an old right-sidebar tab); a hidden
		// kept-mounted tab has no box.
		const chatBoxes = new Set();
		function chatOnScreen() {
			try {
				if (document.visibilityState && document.visibilityState !== "visible") return false;
				let seen = false;
				chatBoxes.forEach(function (el) { if (el && el.isConnected && el.getClientRects().length > 0) seen = true; });
				return seen;
			} catch (err) {
				return false;
			}
		}
		function chatHeaders() {
			return { "Accept": "application/json", "X-TDH-Chat": "1" };
		}
		// company-phone-push-v1: while this desk window (a computer's, not the phone's page) is visible and focused, the
		// kernel is told every 30 s, so an AI answer finished meanwhile does not also ring the person's phone.
		let deskSeenOn = false;
		function startDeskSeen() {
			if (deskSeenOn || PHONE) return;
			deskSeenOn = true;
			function ping() {
				try {
					if (document.visibilityState !== "visible" || !document.hasFocus()) return;
					fetch("/company/desk/seen", { method: "POST", credentials: "same-origin", headers: chatHeaders() }).catch(function () {});
				} catch (err) {}
			}
			try {
				ping();
				setInterval(ping, 30000);
				document.addEventListener("visibilitychange", ping);
				window.addEventListener("focus", ping);
			} catch (err) {}
		}
		let chatPolling = false;
		function startChatPoll() {
			if (chatPolling) return;
			chatPolling = true;
			let since = -1;
			function tick() {
				fetch("/company/chat/unread?since=" + Math.max(0, since), { credentials: "same-origin", headers: chatHeaders() })
					.then(function (res) { return res.json(); })
					.then(function (j) {
						if (!j || !j.ok) return;
						const fresh = since < 0 ? [] : (j.events || []);
						since = Number(j.seq) || 0;
						let toast = chatSnap.toast;
						if (fresh.length) {
							const last = fresh[fresh.length - 1];
							const text = (last.group ? "「" + (last.from || "群聊") + "」有新消息" : (last.from || "同事") + " 发来新消息") +
								(fresh.length > 1 ? "（共 " + fresh.length + " 条）" : "");
							// The chat's own column is always there: its list shows what is new, no popup over it.
							if (!chatOnScreen() && !chatDocked()) toast = { id: last.id, text: text };
							let focused = true;
							try { focused = document.hasFocus(); } catch (err) {}
							if (!focused) {
								fetch("/company/chat/notify", {
									method: "POST",
									credentials: "same-origin",
									headers: Object.assign({ "Content-Type": "application/json" }, chatHeaders()),
									body: JSON.stringify({ title: "TDH 聊天", body: text })
								}).catch(function () {});
							}
						}
						const count = Number(j.count) || 0;
						if (count !== chatSnap.count || toast !== chatSnap.toast) setChatSnap({ count: count, toast: toast });
					})
					.catch(function () {});
			}
			tick();
			setInterval(tick, 4000);
		}
		function ChatIcon(props) {
			const snap = React.useSyncExternalStore(chatStore.subscribe, chatStore.getSnapshot);
			const glyph = React.createElement(ChatGlyph, props);
			const n = snap.count;
			if (!n) return glyph;
			return React.createElement("span", { style: { position: "relative", display: "inline-flex" }, "data-company-chat-unread": String(n) },
				glyph,
				React.createElement("span", {
					style: {
						position: "absolute", top: -6, right: -9, minWidth: 15, height: 15, padding: "0 4px", boxSizing: "border-box",
						borderRadius: 8, background: T.err, color: "#fff", fontSize: 10, lineHeight: "15px", fontWeight: 600,
						textAlign: "center", fontFamily: FONT, pointerEvents: "none"
					}
				}, n > 99 ? "99+" : String(n))
			);
		}
		function ChatToast(props) {
			const snap = React.useSyncExternalStore(chatStore.subscribe, chatStore.getSnapshot);
			const toast = snap.toast;
			React.useEffect(function () {
				if (!toast) return undefined;
				const timer = setTimeout(function () {
					if (chatSnap.toast === toast) setChatSnap({ count: chatSnap.count, toast: null });
				}, 8000);
				return function () { clearTimeout(timer); };
			}, [toast]);
			if (!toast) return null;
			function close() {
				if (chatSnap.toast === toast) setChatSnap({ count: chatSnap.count, toast: null });
			}
			return React.createElement("div", {
				role: "status",
				"data-company-chat-toast": "1",
				style: {
					position: "fixed", right: 20, bottom: 20, zIndex: 1000, display: "flex", alignItems: "center", gap: 10,
					maxWidth: 380, padding: "10px 10px 10px 14px", borderRadius: 10, background: T.base,
					border: "1px solid " + T.border2, boxShadow: "0 6px 24px rgba(0,0,0,.18)", fontFamily: FONT, fontSize: 13, color: T.label
				}
			},
				React.createElement(ChatGlyph, { size: 16 }),
				React.createElement("span", { style: { flex: 1, minWidth: 0 } }, toast.text),
				React.createElement(P.Button, {
					variant: "outline",
					size: "sm",
					type: "button",
					onClick: function () { close(); if (props && props.openChat) props.openChat(); }
				}, "打开"),
				React.createElement("button", {
					type: "button",
					"aria-label": "关闭",
					onClick: close,
					style: { border: 0, background: "transparent", color: T.label2, cursor: "pointer", fontSize: 16, lineHeight: 1, padding: "2px 4px" }
				}, "×")
			);
		}
		function ChatGlyph(props) {
			const size = (props && props.size) || 16;
			return React.createElement("svg", {
				width: size,
				height: size,
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.3,
				strokeLinejoin: "round",
				strokeLinecap: "round",
				"aria-hidden": true
			},
				React.createElement("path", { d: "M2.5 3.5h7a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H6l-2.5 2v-2h-1a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z" }),
				React.createElement("path", { d: "M10.5 6h3a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-1v2l-2.5-2H8a1 1 0 0 1-1-1v-.5" })
			);
		}
		function chatBoxRef(el) {
			// React calls this with the box, then with null when it goes: forget boxes that left the page.
			if (el) chatBoxes.add(el);
			chatBoxes.forEach(function (b) { if (!b.isConnected) chatBoxes.delete(b); });
		}
		// company-chat-theme-v1: the chat page wears the desk's light or dark (body[data-ds-dark-theme], as the
		// artifact frame reads it): in its address when it opens, and as a message whenever the desk changes.
		function deskTheme() {
			try { return document.body && document.body.hasAttribute("data-ds-dark-theme") ? "dark" : "light"; } catch (err) { return "light"; }
		}
		function themed(u) { return u ? u + (u.indexOf("?") < 0 ? "?" : "&") + "theme=" + deskTheme() + "&look=today" : u; }
		function ChatFrame() {
			const [url, setUrl] = React.useState("");
			const frame = React.useRef(null);
			React.useEffect(function () {
				if (!url || typeof MutationObserver === "undefined" || !document.body) return undefined;
				let origin = "*";
				try { origin = new URL(url).origin; } catch (err) {}
				const tell = function () {
					try { if (frame.current && frame.current.contentWindow) frame.current.contentWindow.postMessage({ type: "tdh-theme", theme: deskTheme() }, origin); } catch (err) {}
				};
				const mo = new MutationObserver(tell);
				mo.observe(document.body, { attributes: true, attributeFilter: ["data-ds-dark-theme"] });
				return function () { mo.disconnect(); };
			}, [url]);
			const [failed, setFailed] = React.useState(false);
			const [round, setRound] = React.useState(0);
			React.useEffect(function () {
				let live = true;
				setFailed(false);
				chatUrl().then(function (u) {
					if (live) setUrl(u);
				}, function () {
					if (live) setFailed(true);
				});
				return function () { live = false; };
			}, [round]);
			const box = {
				width: "100%",
				height: "100%",
				minWidth: 0,
				minHeight: 0,
				display: "flex",
				flexDirection: "column",
				overflow: "hidden",
				background: T.base,
				fontFamily: FONT
			};
			if (url) {
				return React.createElement("div", { style: box, "data-company-chat": "1", ref: chatBoxRef },
					React.createElement("iframe", {
						ref: frame,
						src: themed(url),
						title: "聊天",
						style: { flex: 1, width: "100%", minHeight: 0, border: 0, display: "block" },
						allow: "clipboard-read; clipboard-write; microphone; camera; autoplay; fullscreen"
					})
				);
			}
			return React.createElement("div", { style: Object.assign({}, box, { alignItems: "center", justifyContent: "center", gap: 10, color: T.label2, fontSize: 13 }) },
				React.createElement("div", null, failed ? "聊天没打开：本机的聊天转发没起来。" : "正在打开聊天…"),
				failed ? React.createElement(P.Button, {
					variant: "outline",
					size: "sm",
					type: "button",
					onClick: function () { setRound(round + 1); }
				}, "重试") : null
			);
		}
		function ChatPage() {
			return React.createElement(ChatFrame);
		}

		// company-chat-dock-v1 ------------------------------------------------------------
		// 聊天 locked in a column of its own at the window's right edge (the user, 2026-11-20): 工作区 | AI 对话 |
		// 侧边栏 (files, browser, terminal: opened when needed, closed by default) | 聊天, always there. The kernel's
		// frame has three columns and no seat for a fourth, but it lays itself out from its own measured width:
		// #root gives up the chat's width on the right (CSS above), the frame and all its rules (the right
		// sidebar's share, the 400px kept for the conversation, the workspace folding under 1024px) work in the
		// rest, and the chat sits in that strip, a portal on document.body under the kernel's menus and dialogs.
		// It is one chat for the whole desk, whatever session or page is shown, and the only one: while it is
		// there the left column does not list 聊天 and an old right-sidebar 聊天 tab closes itself. A window
		// narrower than CHAT_DOCK_MEDIA has no such column; 聊天 is back in the left column then.
		let chatDockMq;
		let chatDockHolders = 0;
		const chatDockSubs = new Set();
		function chatDockQuery() {
			if (chatDockMq === undefined) {
				chatDockMq = null;
				try {
					if (typeof window.matchMedia === "function") chatDockMq = window.matchMedia(CHAT_DOCK_MEDIA);
				} catch (err) {}
				if (chatDockMq) {
					try {
						if (typeof chatDockMq.addEventListener === "function") chatDockMq.addEventListener("change", chatDockPing);
						else if (typeof chatDockMq.addListener === "function") chatDockMq.addListener(chatDockPing);
					} catch (err) {}
				}
			}
			return chatDockMq;
		}
		function chatDockPing() {
			chatDockSubs.forEach(function (fn) { fn(); });
		}
		function chatDockSubscribe(fn) {
			chatDockQuery();
			chatDockSubs.add(fn);
			return function () { chatDockSubs.delete(fn); };
		}
		// The window is wide enough for the column.
		function chatDockWide() {
			const mq = chatDockQuery();
			return !!(mq && mq.matches) && typeof ReactDOM.createPortal === "function";
		}
		// The column is on screen (wide enough, and drawn).
		function chatDocked() {
			return chatDockHolders > 0 && chatDockWide();
		}
		// The frame folds the workspace away under 1024px of its own width. Take the chat's column out of a 1280px
		// window (the Mac app opens at that size) and the frame is about 950px: the workspace would fold although
		// the window has room for it. So each time the frame goes narrow, once, the shell opens it with the kernel's
		// own toggle (in a narrow frame that is the kernel's "open anyway", which the kernel drops by itself when the
		// right sidebar opens). One the person folded while the frame was wide stays folded; one they fold while
		// it is narrow, too. The kernel collapses it a moment after the frame narrows: a narrow frame that is
		// still open is waited out.
		function workspaceKeeper(toggle) {
			let side = "";
			let wideFolded = false;
			return function (frameWidth, folded) {
				if (!(frameWidth > 0)) return;
				if (frameWidth >= 1024) {
					side = "wide";
					wideFolded = folded;
					return;
				}
				if (side === "narrow" || !folded) return;
				side = "narrow";
				if (!wideFolded && typeof toggle === "function") toggle();
			};
		}
		function keepWorkspaceOpen(toggle) {
			const look = workspaceKeeper(toggle);
			let frame = null;
			let ro = null;
			let mo = null;
			let timer = 0;
			let tries = 0;
			function check() {
				try {
					if (frame && frame.isConnected) look(frame.getBoundingClientRect().width, frame.hasAttribute("data-sidebar-collapsed"));
				} catch (err) {}
			}
			function find() {
				timer = 0;
				// The frame is the element that holds the kernel's overlay layer.
				const overlay = document.querySelector("[data-shell-overlay]");
				frame = overlay ? overlay.parentElement : null;
				if (!frame) {
					if (++tries < 20) timer = setTimeout(find, 250);
					return;
				}
				if (typeof ResizeObserver !== "undefined") {
					ro = new ResizeObserver(check);
					ro.observe(frame);
				}
				if (typeof MutationObserver !== "undefined") {
					mo = new MutationObserver(check);
					mo.observe(frame, { attributes: true, attributeFilter: ["data-sidebar-collapsed"] });
				}
				check();
			}
			find();
			return function () {
				if (timer) clearTimeout(timer);
				if (ro) ro.disconnect();
				if (mo) mo.disconnect();
			};
		}
		// company-dock-art-v1: the kernel's right column, by its own buttons and markers (stable across its builds).
		let lastUserAct = 0;
		try {
			const mark = function () { lastUserAct = Date.now(); };
			window.addEventListener("pointerdown", mark, true);
			window.addEventListener("keydown", mark, true);
		} catch (err) {}
		// The kernel's right-sidebar service (ctx.sidebarRight), for opening the artifact list itself.
		let rightbarService = null;
		// The user (2026-11-24: 「工件直接就放工件列表，不要放侧边栏列表」): 工件 opens dsh-artifact's list tab, not the
		// sidebar's start page; the plain toggle only when that is not possible.
		function rightbarOpenArtifacts() {
			const show = function () {
				try { if (rightbarService && typeof rightbarService.openTab === "function") rightbarService.openTab("artifact"); } catch (err) {}
			};
			// openTab places the tab but does not unfold a folded column: unfold it first, then show the list.
			if (!rightbarOpen()) { rightbarToggle(true); setTimeout(show, 150); } else show();
		}
		const colMaxSubs = new Set();
		function colMaxNow() { try { return document.documentElement.hasAttribute("data-cs-col-max"); } catch (err) { return false; } }
		function colMaxSubscribe(f) { colMaxSubs.add(f); return function () { colMaxSubs.delete(f); }; }
		function colMax(on) {
			try {
				const root = document.documentElement;
				if (!!on === root.hasAttribute("data-cs-col-max")) return;
				if (on) root.setAttribute("data-cs-col-max", "1");
				else root.removeAttribute("data-cs-col-max");
			} catch (err) {}
			colMaxSubs.forEach(function (f) { try { f(); } catch (err) {} });
		}
		// The file the column shows (for 下载 beside 全部工件): {path, name, session}.
		let artCurrent = null;
		// company-no-guide-v1: the column's start page (文件、终端、浏览器…) is never left on screen: once it has been all
		// the column shows for a moment (its last tab closed), the column closes; not while a card here is opening.
		let artOpeningAt = 0;
		let guideSince = 0;
		let guidePrefix = "geFEbW_";
		function guideWatch() {
			// The 开始 tab: its title icon carries the start page's own style prefix (geFEbW_titleIcon beside geFEbW_guide;
			// read again from the start page whenever it is on screen, so a new kernel's prefix follows). Tab ids are
			// used again for the next file opened, so the mark is set and taken off on each look.
			try {
				const gp = document.querySelector("[data-sidebar-right-guide]");
				const m = gp ? /(?:^|\s)([A-Za-z0-9]+_)guide(?:\s|$)/.exec(String(gp.getAttribute("class") || "")) : null;
				if (m) guidePrefix = m[1];
				const tabs = document.querySelectorAll("[data-dockkit-tab]");
				for (let k = 0; k < tabs.length; k++) {
					const want = !!tabs[k].querySelector('svg[class*="' + guidePrefix + 'titleIcon"]');
					if (want && !tabs[k].hasAttribute("data-cs-guide-tab")) tabs[k].setAttribute("data-cs-guide-tab", "1");
					else if (!want && tabs[k].hasAttribute("data-cs-guide-tab")) tabs[k].removeAttribute("data-cs-guide-tab");
				}
			} catch (err) {}
			let g = null;
			try { g = document.querySelector("[data-sidebar-right-guide]"); } catch (err) { g = null; }
			const shown = !!(g && g.offsetParent !== null && g.getBoundingClientRect().width > 0 && rightbarOpen());
			if (!shown) { guideSince = 0; return; }
			if (!guideSince) guideSince = Date.now();
			if (Date.now() - guideSince < 350 || Date.now() - artOpeningAt < 2000) return;
			guideSince = 0;
			colMax(false);
			rightbarToggle(false);
		}
		function rightbarOpen() {
			try { return !!document.querySelector('[data-sidebar-right-open="true"]'); } catch (err) { return false; }
		}
		function rightbarToggle(open) {
			try {
				const b = document.querySelector('button[aria-label="' + (open ? "打开右侧边栏" : "收起右侧边栏") + '"], button[aria-label="' + (open ? "Open right sidebar" : "Collapse right sidebar") + '"]');
				if (b) b.click();
			} catch (err) {}
		}
		// "280px minmax(400px, 1fr) minmax(0px, 471px)" -> its three tracks (spaces inside parentheses kept).
		function gridTracks(text) {
			const out = [];
			let depth = 0;
			let cur = "";
			String(text || "").split("").forEach(function (ch) {
				if (ch === "(") depth++;
				if (ch === ")") depth--;
				if (ch === " " && depth === 0) { if (cur) out.push(cur); cur = ""; return; }
				cur += ch;
			});
			if (cur) out.push(cur);
			return out;
		}
		// company-dock-art-v2 (the user, 2026-11-24: 「工件截面点开是这样的，而不是把过往工件都缓存进来并风格跟我们的整体风格
		// 匹配」「缓存很慢，缓存出来的视觉风格也不对」): 工件 is this plugin's own list, in the column's glass cards. The last
		// list is kept in this browser and shown at once; dsh-artifact's listArtifacts (it reads every file's head on the
		// share, seconds through a relay) refreshes it behind. A card opens that artifact in the kernel's right column,
		// laid over the page under a 「全部工件」 bar.
		let artifactRemoteGet = null;
		const ART_CACHE = "cs-art-cache-v1";
		function artCacheRead() {
			try { const j = JSON.parse(localStorage.getItem(ART_CACHE) || "null"); return Array.isArray(j) ? j : null; } catch (err) { return null; }
		}
		function artCacheWrite(list) {
			try { localStorage.setItem(ART_CACHE, JSON.stringify(list.slice(0, 300))); } catch (err) {}
		}
		function artFetch() {
			let remote = null;
			try { remote = artifactRemoteGet ? artifactRemoteGet() : null; } catch (err) { remote = null; }
			if (!remote || typeof remote.listArtifacts !== "function") return Promise.reject(new Error("no-artifacts"));
			return Promise.resolve(remote.listArtifacts({})).then(function (reply) {
				// The gateway wraps the host's own { ok, value } in one more { ok, value }: unwrap to the business answer.
				let r = reply;
				for (let k = 0; k < 3 && r && r.ok === true && r.value && typeof r.value === "object" && "ok" in r.value; k++) r = r.value;
				if (!r || r.ok !== true) throw new Error((r && r.error && r.error.code) || "list-failed");
				const items = (r.value && Array.isArray(r.value.artifacts)) ? r.value.artifacts : [];
				return items.filter(function (a) { return a && typeof a.path === "string"; }).map(function (a) {
					return { path: a.path, name: String(a.name || ""), title: String(a.title || a.name || ""), modified: Number(a.modified) || 0 };
				});
			}).then(function (mine) {
				return Promise.all([artOthersFetch(), artFilesFetch()]).then(function (got) {
					const seen = new Set();
					return mine.concat(got[0], got[1]).filter(function (a) {
						const k = String(a.path).replace(/\\/g, "/").toLowerCase();
						if (seen.has(k)) return false;
						seen.add(k);
						return true;
					}).sort(function (x, y) { return y.modified - x.modified; });
				});
			});
		}
		// company-art-files-v1 (the user, 2026-11-28: 「工件也看不到这个表格文件」): the files the agent handed over (its
		// present tool: spreadsheets, PDFs, drawings, pictures), from this person's conversations (on an admin's desk
		// everyone's); a card opens the file in the column's own preview, as a file card under a reply does.
		function artFilesFetch() {
			return fetch("/company/presented-files?all=1", { credentials: "same-origin", headers: { "Accept": "application/json" } }).then(function (res) {
				if (!res.ok) return [];
				return res.json().then(function (j) {
					return (j && j.ok === true && Array.isArray(j.files) ? j.files : []).filter(function (f) { return f && typeof f.path === "string"; }).map(function (f) {
						return { path: f.path, name: String(f.name || ""), title: String(f.title || f.name || ""), note: String(f.description || ""),
							modified: Number(f.presented) || Number(f.modified) || 0, file: true, session: String(f.session || ""),
							owner: String(f.owner || ""), ownerName: String(f.ownerName || f.owner || "") };
					});
				});
			}).catch(function () { return []; });
		}
		function artFileAddress(a, sid) {
			const enc = function (s) { return encodeURIComponent(s).replace(/%3A/gi, ":"); };
			const p = String(a.path || "").replace(/\\/g, "/");
			return "dsh-resource://file/session/" + enc(sid || "") + "/" + p.split("/").map(enc).join("/");
		}
		// A file is read, by its full path, through a conversation this desk's kernel has (its file scope is per
		// conversation: 「workspaceFileScope did not resolve the requested identity」 for someone else's, or for one of
		// one's own deleted since): the one on screen, the one last open, the file's own if still here, else any.
		function artOwnSession(fileSession) {
			let byId = {};
			let ids = [];
			try { const snap = sessionListFn() || {}; byId = snap.byId || {}; ids = Array.isArray(snap.ids) ? snap.ids : Object.keys(byId); } catch (err) {}
			const known = function (id) { return !!id && (!!byId[id] || ids.indexOf(id) >= 0); };
			let shown = "";
			try { const el = document.querySelector("[data-conversation-session]"); shown = el ? String(el.getAttribute("data-conversation-session") || "") : ""; } catch (err) {}
			if (known(shown)) return shown;
			if (liveSession && known(liveSession.id)) return liveSession.id;
			if (known(fileSession)) return fileSession;
			return ids[0] || shown || (liveSession && liveSession.id) || fileSession || "";
		}
		// company-art-open-kinds-v1 (the user, 2026-11-29: 「有的工件打不开 有的工件打开又是代码」): what the column previews
		// (pictures, PDF, spreadsheets, plain text) opens there; a .zip shows what is in it; anything else (drawings,
		// 3D models, Office documents, other archives) opens with this computer's own program, else it is downloaded.
		// Plain text the column shows as it is (scripts, pages, settings) stays there too; a STEP model is text as well
		// but is no use as such, so it is not on this list.
		const ART_PREVIEW = /^(png|jpe?g|gif|webp|bmp|svg|pdf|xlsx?|csv|md|txt|json|log|html?|js|mjs|ts|py|ps1|sh|bat|cmd|ya?ml|xml|ini|cfg|conf|toml|sql|css)$/;
		const ART_ARCHIVE = /^(zip|rar|7z|tar|gz|tgz)$/;
		// "" for a name with no dot (a folder, README): those stay with the column.
		function artExt(name) {
			const base = String(name || "").split(/[\\/]/).pop();
			const dot = base.lastIndexOf(".");
			return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
		}
		function artOpenFile(a) {
			const ext = artExt(a.name || a.path);
			if (!ext || ART_PREVIEW.test(ext)) {
				artOpeningAt = Date.now();
				const sid = artOwnSession(a.session);
				// openResource places the file and reveals the column itself: no start page shows in between.
				try { if (rightbarService && typeof rightbarService.openResource === "function") rightbarService.openResource(artFileAddress(a, sid)); } catch (err) {}
				artCurrent = { path: String(a.path || ""), name: a.name || String(a.path || "").split(/[\\/]/).pop(), session: sid };
				return "preview";
			}
			artOpenHere(a);
			return "here";
		}
		function artDownloadUrl(a) {
			const q = new URLSearchParams({ sessionId: a.session && artOwnSession(a.session) === a.session ? a.session : artOwnSession(a.session), path: String(a.path || ""), download: "1" });
			return "/sidebar/file?" + q.toString();
		}
		// company-art-file-share-v1 (BIGDAY, 2026-12-03: 「为什么PDF不能发送给同事或者AI？还有下载！」): a file the agent handed
		// over (a PDF, a spreadsheet, a picture) gets the same 交给助手 / 转发 / 下载 as a page artifact. Its bytes come from
		// the kernel at the address the download uses; the file keeps its own name and type.
		function artFileAsFile(a) {
			const name = String(a.name || String(a.path || "").split(/[\\/]/).pop() || "文件");
			return fetch(artDownloadUrl(a), { credentials: "same-origin" }).then(function (r) {
				if (!r.ok) throw new Error("HTTP " + r.status);
				return r.blob();
			}).then(function (b) { return new File([b], name, { type: b.type || viewMime(name, "") }); });
		}
		function giveArtFileToAssistant(a) {
			return artNewChat().then(function () { return artFileAsFile(a); }).then(function (f) { return landDeskFiles([f]); }).then(function (n) {
				if (n) csToast("已放进助手对话框，说说要怎么处理它");
				return n;
			}, function () { csToast("这个文件没读出来，稍后再试"); return 0; });
		}
		function artDownloadFile(a) {
			try {
				const link = document.createElement("a");
				link.href = artDownloadUrl(a);
				link.download = String(a.name || "");
				link.style.display = "none";
				document.body.appendChild(link);
				link.click();
				link.remove();
				csToast("已开始下载：" + (a.name || "文件"));
			} catch (err) {}
		}
		// This computer's relay (desk-hub-relay.js) opens a company file with its own default program; "none" where
		// there is no relay (a kernel on this computer), "fail" when the computer could not.
		function artLocalOpen(path) {
			return fetch("/_tdh/reveal", {
				method: "POST",
				headers: { "Content-Type": "application/json", "X-TDH-Local": "1" },
				body: JSON.stringify({ path: String(path || ""), open: true })
			}).then(function (r) { return r.json().catch(function () { return null; }); }).then(function (j) {
				if (j && j.tdhLocal === true) return j.ok === true ? "ok" : "fail";
				return "none";
			}, function () { return "none"; });
		}
		// An archive is downloaded, never opened where it lies: a Mac's Archive Utility unpacks next to it, onto the share.
		function artOpenHere(a) {
			if (ART_ARCHIVE.test(artExt(a.name || a.path))) { artDownloadFile(a); return Promise.resolve("download"); }
			return artLocalOpen(a.path).then(function (how) {
				if (how === "ok") { csToast("已用这台电脑的程序打开：" + (a.name || "文件")); return how; }
				artDownloadFile(a);
				return how;
			});
		}
		function artFileKind(name) {
			const ext = artExt(name);
			if (/^(xlsx?|csv|ods)$/.test(ext)) return "sheet";
			if (/^(png|jpe?g|gif|webp|bmp|svg|heic)$/.test(ext)) return "image";
			if (ext === "pdf") return "pdf";
			if (/^(docx?|odt|rtf|md|txt)$/.test(ext)) return "doc";
			if (/^(pptx?|key)$/.test(ext)) return "slides";
			if (/^(dwg|dxf|step|stp|igs|iges|stl|glb|obj|3dm|sldprt|sldasm|x_t|ipt|iam)$/.test(ext)) return "cad";
			if (/^(zip|rar|7z|tar|gz|tgz)$/.test(ext)) return "archive";
			return "file";
		}
		// company-admin-see-all-v1 (the user, 2026-11-27: 「我要求 管理员 可以查看所有人的所有资料！包括工件」): on an admin's
		// desk the list also holds every other person's artifacts (/company/all-artifacts, the kernel reading the share
		// as the admin's own account), each with its owner; they are read through the same route. Anyone else gets 403
		// there and sees only their own, as before.
		const artOthers = new Set();
		function artOthersFetch() {
			return fetch("/company/all-artifacts", { credentials: "same-origin", headers: { "Accept": "application/json" } }).then(function (res) {
				if (!res.ok) return [];
				return res.json().then(function (j) {
					const rows = (j && j.ok === true && Array.isArray(j.artifacts)) ? j.artifacts : [];
					artOthers.clear();
					return rows.filter(function (a) { return a && typeof a.path === "string"; }).map(function (a) {
						artOthers.add(a.path);
						return { path: a.path, name: String(a.name || ""), title: String(a.title || a.name || ""), modified: Number(a.modified) || 0,
							owner: String(a.owner || ""), ownerName: String(a.ownerName || a.owner || "") };
					});
				});
			}).catch(function () { return []; });
		}
		// The user (2026-11-24: 「缓存时间还是好久啊」): the list is fetched in the background from start-up (and every
		// 5 minutes, and on coming back to the window at most once a minute), so 工件 opens on a list already there.
		const artStore = { list: artCacheRead(), busy: false, fail: "", at: 0, subs: new Set() };
		function artEmit() { artStore.snap = { list: artStore.list, busy: artStore.busy, fail: artStore.fail }; artStore.subs.forEach(function (f) { try { f(); } catch (err) {} }); }
		artStore.snap = { list: artStore.list, busy: false, fail: "" };
		function artSubscribe(f) { artStore.subs.add(f); return function () { artStore.subs.delete(f); }; }
		function artSnapshot() { return artStore.snap; }
		function artRefresh() {
			if (artStore.busy) return;
			artStore.busy = true;
			artEmit();
			artFetch().then(function (list) {
				artStore.list = list;
				artStore.fail = "";
				artStore.at = Date.now();
				artCacheWrite(list);
				artPrefetch(list);
			}, function (err) {
				artStore.fail = String((err && err.message) || err);
			}).then(function () { artStore.busy = false; artEmit(); });
		}
		// The user (2026-11-24: 「点开依然是在我们的UI里的，能不能完美融合而不是单独又打开了侧边栏」): an artifact opens in this
		// page — dsh-artifact's readArtifact, the HTML in a sandboxed frame (its scripts run, it cannot reach the desk).
		// company-art-cache-v1 (the user, 2026-11-24: 「工件列表现在出来很快，但是打开还是缓存很久」): every artifact read is
		// kept in this browser (IndexedDB, by path, with the list's modified time), and after each list refresh the
		// newest ones are read ahead, one at a time, so a card opens on a body already here. A kept body is shown at
		// once even when the file has changed since; the new one replaces it when it arrives.
		const artBodies = new Map();
		const ART_DB = "cs-art-bodies";
		const ART_KEEP = 80;
		const ART_AHEAD = 8;
		const ART_BIG = 6 * 1024 * 1024;
		let artDbP = null;
		function artDb() {
			if (artDbP) return artDbP;
			artDbP = new Promise(function (res) {
				try {
					const r = indexedDB.open(ART_DB, 1);
					r.onupgradeneeded = function () { try { r.result.createObjectStore("b", { keyPath: "path" }); } catch (err) {} };
					r.onsuccess = function () { res(r.result); };
					r.onerror = function () { res(null); };
					r.onblocked = function () { res(null); };
				} catch (err) { res(null); }
			});
			return artDbP;
		}
		function artDbGet(path) {
			return artDb().then(function (db) {
				if (!db) return null;
				return new Promise(function (res) {
					try {
						const q = db.transaction("b").objectStore("b").get(path);
						q.onsuccess = function () { res(q.result || null); };
						q.onerror = function () { res(null); };
					} catch (err) { res(null); }
				});
			});
		}
		function artDbPut(rec) {
			if (!rec || rec.content.length > ART_BIG) return;
			artDb().then(function (db) {
				if (!db) return;
				try { db.transaction("b", "readwrite").objectStore("b").put(rec); } catch (err) {}
			});
		}
		function artDbPrune(keep) {
			artDb().then(function (db) {
				if (!db) return;
				try {
					const store = db.transaction("b", "readwrite").objectStore("b");
					const q = store.getAllKeys();
					q.onsuccess = function () { (q.result || []).forEach(function (k) { if (!keep.has(k)) { try { store.delete(k); } catch (err) {} } }); };
				} catch (err) {}
			});
		}
		function artRemote(path, modified) {
			if (artOthers.has(path)) {
				return fetch("/company/all-artifacts?path=" + encodeURIComponent(path), { credentials: "same-origin", headers: { "Accept": "application/json" } }).then(function (res) {
					return res.json().then(function (j) {
						if (!res.ok || !j || j.ok !== true || typeof j.content !== "string") throw new Error((j && j.error) || "read-failed");
						const body = { path: path, modified: Number(modified) || 0, content: j.content, title: String(j.title || ""), at: Date.now() };
						artKeep(body);
						artDbPut(body);
						return body;
					});
				});
			}
			let remote = null;
			try { remote = artifactRemoteGet ? artifactRemoteGet() : null; } catch (err) { remote = null; }
			if (!remote || typeof remote.readArtifact !== "function") return Promise.reject(new Error("no-artifacts"));
			return Promise.resolve(remote.readArtifact({ path: path })).then(function (reply) {
				let r = reply;
				for (let k = 0; k < 3 && r && r.ok === true && r.value && typeof r.value === "object" && "ok" in r.value; k++) r = r.value;
				if (!r || r.ok !== true || !r.value || typeof r.value.content !== "string") throw new Error((r && r.error && r.error.code) || "read-failed");
				const body = { path: path, modified: Number(modified) || 0, content: r.value.content, title: String(r.value.title || ""), at: Date.now() };
				artKeep(body);
				artDbPut(body);
				return body;
			});
		}
		function artKeep(body) {
			artBodies.delete(body.path);
			artBodies.set(body.path, body);
			if (artBodies.size > 30) artBodies.delete(artBodies.keys().next().value);
		}
		// What this browser already has for a path (any age): memory, then IndexedDB.
		function artPeek(path) {
			if (artBodies.has(path)) return Promise.resolve(artBodies.get(path));
			return artDbGet(path).then(function (rec) {
				if (rec && typeof rec.content === "string") { artKeep(rec); return rec; }
				return null;
			});
		}
		function artFresh(body, modified) { return !!body && (!Number(modified) || body.modified === Number(modified)); }
		let artAheadRun = 0;
		function artPrefetch(list) {
			const run = ++artAheadRun;
			const items = (list || []).filter(function (a) { return !a.file; }).slice(0, ART_AHEAD);
			artDbPrune(new Set((list || []).slice(0, ART_KEEP).map(function (a) { return a.path; })));
			let i = 0;
			(function next() {
				if (run !== artAheadRun || i >= items.length) return;
				const a = items[i++];
				artPeek(a.path).then(function (b) {
					if (artFresh(b, a.modified)) return null;
					return artRemote(a.path, a.modified);
				}).catch(function () { return null; }).then(function () { setTimeout(next, 150); });
			})();
		}
		// company-art-dark-v1: put at the top of every artifact's page. It turns the page to dark at night (its own
		// background gives way to the column's gradient, colours inverted, pictures kept as they are) and follows the
		// desk when the theme changes (a message from this page; the frame has no other way in).
		function artThemeShim(dark) {
			return "<style id=\"tdh-art-theme\">html.tdh-dark{background:transparent!important;filter:invert(.92) hue-rotate(180deg)}" +
				"html.tdh-dark body{background:transparent!important}" +
				"html.tdh-dark img,html.tdh-dark video,html.tdh-dark picture,html.tdh-dark canvas,html.tdh-dark iframe,html.tdh-dark [style*=\"background-image\"]{filter:invert(1) hue-rotate(180deg)}" +
				"html.tdh-dark ::-webkit-scrollbar-thumb{background:rgba(0,0,0,.25)}</style>" +
				"<script>(function(){var h=document.documentElement;function s(d){h.classList.toggle(\"tdh-dark\",!!d)}s(" + (dark ? "1" : "0") + ");" +
				"addEventListener(\"message\",function(e){if(e.source===parent&&e.data&&e.data.type===\"tdh-theme\")s(e.data.theme===\"dark\")})})();<\/script>";
		}
		function artWithTheme(content, dark) {
			const shim = artThemeShim(dark);
			const text = String(content || "");
			const at = function (re) { const m = re.exec(text); return m ? m.index + m[0].length : -1; };
			let k = at(/<head\b[^>]*>/i);
			if (k < 0) k = at(/<html\b[^>]*>/i);
			if (k < 0) k = at(/^\s*<!doctype[^>]*>/i);
			return k < 0 ? shim + text : text.slice(0, k) + shim + text.slice(k);
		}
		// company-chat-forward-v1 (the user, 2026-11-25: 「电脑客户端也还没有工件的转发功能」「把刷新按钮改成转发按钮…转发
		// 列表看看怎么样能更便捷有效转发给有效的人」「工件列表可以直接拖拽到对话窗口 聊天界面也可以直接拖拽工件和文件」「从聊天窗口能
		// 直接拖拽文件或者工件到助手对话框 然后可以直接要求比如说把这个工件做成PDF」): an artifact goes into chats as this person
		// (the desk's host uploads it and posts it, chat-relay.js forwardFile), or into the assistant's composer as a file.
		const CHAT_H = { "x-tdh-chat": "1" };
		function chatTopicsGet() {
			return fetch("/company/chat/topics", { headers: CHAT_H, credentials: "same-origin", cache: "no-store" })
				.then(function (r) { return r.json(); })
				.then(function (j) { return { live: !!(j && j.live), topics: (j && j.ok && Array.isArray(j.topics)) ? j.topics : [] }; })
				.catch(function () { return { live: false, topics: [] }; });
		}
		function artBodyFor(a) {
			return artPeek(a.path).then(function (kept) {
				if (kept && artFresh(kept, a.modified)) return kept;
				return artRemote(a.path, a.modified).catch(function (err) { if (kept) return kept; throw err; });
			});
		}
		function artFileName(a, body) {
			let n = String(a.name || "").trim() || String((body && body.title) || a.title || "工件").trim();
			n = n.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").trim().slice(0, 120) || "工件";
			if (!/\.html?$/i.test(n)) n += ".html";
			return n;
		}
		function forwardArtifact(a, topics, note) {
			return artBodyFor(a).then(function (body) {
				return fetch("/company/chat/forward", {
					method: "POST",
					credentials: "same-origin",
					headers: Object.assign({ "content-type": "application/json" }, CHAT_H),
					body: JSON.stringify({ topics: topics, name: artFileName(a, body), mime: "text/html", title: (body && body.title) || a.title || a.name, note: note || "", content: body.content })
				}).then(function (r) { return r.json().catch(function () { return { ok: false, error: "bad-json" }; }); });
			});
		}
		function artifactAsFile(a) {
			return artBodyFor(a).then(function (body) { return new File([body.content], artFileName(a, body), { type: "text/html" }); });
		}
		// Into the conversation as a file card (the same intake as a file dropped there): then 「做成 PDF」「这里怎么改」.
		// company-art-give-new-chat-v1 (the user, 2026-11-26: 「这个功能 我希望电脑端默认打开的是新窗口」): 交给助手 from the
		// artifact's bar opens a new conversation first and puts the artifact into its composer, not into whatever
		// conversation was open. A drag into a composer still lands where it is dropped; the phone keeps its own way.
		function artNewChat() {
			try { startSessionFn(personalWorkspaceId() || undefined); } catch (err) { return Promise.resolve(false); }
			return new Promise(function (resolve) {
				const t0 = Date.now();
				(function wait() {
					const open = document.querySelector("[data-dsh-center-col] [data-conversation-scroll] [data-chat-flow-kind]");
					const input = Array.prototype.some.call(document.querySelectorAll('input[type="file"]'), function (x) { return !x.closest(".cs-desk-file"); });
					if (!open && input) { setTimeout(function () { resolve(true); }, 150); return; }
					if (Date.now() - t0 > 4000) { resolve(false); return; }
					setTimeout(wait, 80);
				})();
			});
		}
		function giveArtifactToAssistant(a, opts) {
			const fresh = !!(opts && opts.fresh) && !PHONE;
			return (fresh ? artNewChat() : Promise.resolve(true)).then(function () { return artifactAsFile(a); }).then(function (f) { return landDeskFiles([f]); }).then(function (n) {
				if (n) csToast("已放进助手对话框，说说要怎么处理它，比如「做成 PDF」");
				return n;
			}, function () { csToast("工件没读出来，稍后再试"); return 0; });
		}
		function csToast(text) {
			try {
				const el = document.createElement("div");
				el.className = "cs-toast";
				el.setAttribute("role", "status");
				el.textContent = text;
				document.body.appendChild(el);
				setTimeout(function () { el.classList.add("is-out"); setTimeout(function () { el.remove(); }, 320); }, 2600);
			} catch (err) {}
		}
		function fwdColor(name) {
			const hues = [212, 262, 330, 18, 150, 190, 40, 280];
			let h = 0;
			for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
			return "hsl(" + hues[h % hues.length] + " 62% 58%)";
		}
		function fwdInitial(name) {
			const t = String(name || "").trim();
			if (!t) return "?";
			const cjk = t.match(/[一-鿿]/g);
			return cjk ? cjk[cjk.length >= 2 ? cjk.length - 2 : 0] + (cjk.length >= 2 ? cjk[cjk.length - 1] : "") : t.slice(0, 1).toUpperCase();
		}
		function fwdNames(list, ids) {
			const names = ids.map(function (id) { const t = list.find(function (x) { return x.topic === id; }); return t ? t.name : ""; }).filter(Boolean);
			return names.length > 3 ? names.slice(0, 3).join("、") + " 等 " + names.length + " 个" : names.join("、");
		}
		function ForwardSheet(props) {
			const a = props.item;
			const [data, setData] = React.useState(null);
			const [q, setQ] = React.useState("");
			const [picked, setPicked] = React.useState([]);
			const [note, setNote] = React.useState("");
			const [busy, setBusy] = React.useState(false);
			const [err, setErr] = React.useState("");
			const search = React.useRef(null);
			React.useEffect(function () {
				let live = true;
				chatTopicsGet().then(function (d) { if (live) setData(d); });
				try { setTimeout(function () { if (search.current) search.current.focus(); }, 60); } catch (e) {}
				const onKey = function (e) { if (e.key === "Escape") props.onClose(); };
				window.addEventListener("keydown", onKey);
				return function () { live = false; window.removeEventListener("keydown", onKey); };
			}, []);
			const all = (data && data.topics) || [];
			const term = q.trim().toLowerCase();
			const rows = term ? all.filter(function (t) { return t.name.toLowerCase().indexOf(term) >= 0; }) : all;
			const toggle = function (id) {
				setErr("");
				setPicked(function (cur) { return cur.indexOf(id) >= 0 ? cur.filter(function (x) { return x !== id; }) : cur.concat([id]); });
			};
			const send = function () {
				if (!picked.length || busy) return;
				setBusy(true);
				setErr("");
				(props.send ? props.send(picked, note) : forwardArtifact(a, picked, note)).then(function (j) {
					setBusy(false);
					if (j && j.ok) {
						const miss = (j.failed || []).length;
						csToast("已转发给 " + fwdNames(all, j.sent || picked) + (miss ? "（" + miss + " 个没发出去）" : ""));
						props.onClose();
					} else {
						setErr("转发没成功：" + ((j && j.error) || "请稍后再试"));
					}
				}, function () { setBusy(false); setErr(props.send ? "文件没读出来，稍后再试" : "工件没读出来，稍后再试"); });
			};
			const el = React.createElement;
			const row = function (t) {
				const on = picked.indexOf(t.topic) >= 0;
				return el("button", { key: t.topic, type: "button", className: "cs-fwd-row" + (on ? " is-on" : ""), onClick: function () { toggle(t.topic); } },
					el("span", { className: "cs-fwd-av" + (t.group ? " is-grp" : ""), style: { background: fwdColor(t.name) } }, fwdInitial(t.name)),
					el("span", { className: "cs-fwd-name" }, t.name),
					t.group ? el("span", { className: "cs-fwd-tag" }, "群") : null,
					el("span", { className: "cs-fwd-tick" }, on ? el("svg", { width: 12, height: 12, viewBox: "0 0 24 24", fill: "none", stroke: "#fff", strokeWidth: 3.2, strokeLinecap: "round", strokeLinejoin: "round" }, el("path", { d: "M5 12l5 5 9-10" })) : null));
			};
			const recent = term ? [] : all.slice(0, 5);
			const rest = term ? rows : all.slice(5);
			const sheet = el("div", { className: "cs-fwd-mask", onMouseDown: function (e) { if (e.target === e.currentTarget) props.onClose(); } },
				el("div", { className: "cs-fwd", role: "dialog", "aria-label": "转发" },
					el("div", { className: "cs-fwd-head" },
						el("b", null, "转发「" + (a.title || a.name) + "」"),
						el("button", { type: "button", className: "cs-fwd-x", "aria-label": "关闭", onClick: props.onClose },
							el("svg", { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round" }, el("path", { d: "M6 6l12 12M18 6L6 18" })))),
					el("input", { ref: search, className: "cs-fwd-search", placeholder: "搜索同事或群", value: q,
						onChange: function (e) { setQ(e.target.value); },
						onKeyDown: function (e) { if (e.key === "Enter" && rows.length === 1) { toggle(rows[0].topic); setQ(""); } } }),
					picked.length ? el("div", { className: "cs-fwd-picked" }, picked.map(function (id) {
						const t = all.find(function (x) { return x.topic === id; });
						return el("button", { key: id, type: "button", className: "cs-fwd-chip", title: "取消", onClick: function () { toggle(id); } }, (t ? t.name : id) + " ×");
					})) : null,
					el("div", { className: "cs-fwd-list" },
						!data ? el("div", { className: "cs-fwd-empty" }, "正在取聊天列表…") :
						!all.length ? el("div", { className: "cs-fwd-empty" }, data.live ? "还没有聊天，先在「聊天」里找同事说句话。" : "聊天还没连上，稍后再试。") :
						el(React.Fragment, null,
							recent.length ? el("div", { className: "cs-fwd-sec" }, "最近聊天") : null,
							recent.map(row),
							rest.length ? el("div", { className: "cs-fwd-sec" }, term ? "搜索结果" : "全部") : null,
							rest.map(row),
							term && !rows.length ? el("div", { className: "cs-fwd-empty" }, "没找到「" + q.trim() + "」") : null)),
					err ? el("div", { className: "cs-fwd-err" }, err) : null,
					el("div", { className: "cs-fwd-foot" },
						el("input", { className: "cs-fwd-note", placeholder: "留言（可不填）", value: note, maxLength: 500,
							onChange: function (e) { setNote(e.target.value); }, onKeyDown: function (e) { if (e.key === "Enter") send(); } }),
						el("button", { type: "button", className: "cs-fwd-send", disabled: !picked.length || busy, onClick: send },
							busy ? "发送中…" : picked.length > 1 ? "发送（" + picked.length + "）" : "发送"))));
			return document.body ? ReactDOM.createPortal(sheet, document.body) : sheet;
		}
		// Dragging an artifact card: into the conversation it lands as a file; onto 聊天 it goes to the chat that is open
		// there. A drop on the chat (another origin's frame) may never reach this page, so where the drag ended decides.
		let artDrag = null;
		let chatTopicNow = "";
		function chatFrameEl() { try { return document.querySelector("[data-company-chat] iframe"); } catch (err) { return null; } }
		function inRect(el, x, y) {
			if (!el) return false;
			const r = el.getBoundingClientRect();
			return r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
		}
		function artDragStart(e, a) {
			artDrag = { a: a, at: Date.now(), done: false };
			try {
				e.dataTransfer.effectAllowed = "copy";
				e.dataTransfer.setData("application/x-tdh-artifact", JSON.stringify({ path: a.path, title: a.title, name: a.name, modified: a.modified }));
				e.dataTransfer.setData("text/plain", a.title || a.name || "工件");
			} catch (err) {}
			try { e.currentTarget.classList.add("is-dragging"); document.documentElement.classList.add("cs-art-dragging"); } catch (err) {}
			try { const f = chatFrameEl(); if (f && f.contentWindow) f.contentWindow.postMessage({ type: "tdh-art-drag", on: true }, "*"); } catch (err) {}
		}
		function artDragEnd(e) {
			try { e.currentTarget.classList.remove("is-dragging"); document.documentElement.classList.remove("cs-art-dragging"); } catch (err) {}
			try { const f = chatFrameEl(); if (f && f.contentWindow) f.contentWindow.postMessage({ type: "tdh-art-drag", on: false }, "*"); } catch (err) {}
			const d = artDrag;
			if (!d || d.done) return;
			const x = e.clientX, y = e.clientY;
			if (inRect(chatFrameEl(), x, y)) { d.done = true; artToOpenChat(d.a); return; }
			// The conversation (the center column) took it only if this page's drop handler ran; otherwise land it now.
			if (inRect(document.querySelector("[data-dsh-center-col]"), x, y)) { d.done = true; giveArtifactToAssistant(d.a); }
		}
		function artToOpenChat(a) {
			if (!chatTopicNow) { csToast("先在聊天里打开一个对话，再把工件拖进去"); return; }
			forwardArtifact(a, [chatTopicNow], "").then(function (j) {
				csToast(j && j.ok ? "已发到当前聊天" : "没发出去：" + ((j && j.error) || "请稍后再试"));
			}, function () { csToast("工件没读出来，稍后再试"); });
		}
		// What the chat page says (chat-relay.js chatDnd): the chat open there, a drag starting from it (a file or a
		// picture, its bytes when only that page can read them), where that drag ended, a drop onto it.
		let chatDrag = null;
		if (typeof window !== "undefined" && window.addEventListener) {
			window.addEventListener("message", function (e) {
				const f = chatFrameEl();
				if (!f || e.source !== f.contentWindow) return;
				const m = e.data || {};
				if (m.type === "tdh-chat-view" && m.buf) { viewOpen(m); return; }
				if (m.type === "tdh-chat-topic") chatTopicNow = /^(usr|grp|p2p)[A-Za-z0-9_-]{2,60}$/.test(String(m.topic || "")) ? String(m.topic) : "";
				else if (m.type === "tdh-chat-drag") chatDrag = { id: m.id, href: String(m.href || ""), name: String(m.name || "文件"), mime: String(m.mime || ""), bytes: null, at: Date.now(), done: false };
				else if (m.type === "tdh-chat-drag-bytes" && chatDrag && chatDrag.id === m.id && m.buf) chatDrag.bytes = m.buf;
				else if (m.type === "tdh-chat-dragend" && chatDrag && chatDrag.id === m.id && !chatDrag.done) {
					const r = f.getBoundingClientRect();
					const x = r.left + Number(m.x || 0), y = r.top + Number(m.y || 0);
					if (!inRect(f, x, y) && inRect(document.querySelector("[data-dsh-center-col]"), x, y)) landChatDrag();
				} else if (m.type === "tdh-chat-drop" && artDrag && !artDrag.done && Date.now() - artDrag.at < 60000) {
					artDrag.done = true;
					if (m.topic) chatTopicNow = String(m.topic);
					artToOpenChat(artDrag.a);
				}
			});
		}
		function chatDragFile() {
			const d = chatDrag;
			if (!d) return Promise.reject(new Error("none"));
			let pathName = "";
			try { pathName = new URL(d.href, "http://x").pathname; } catch (err) {}
			if (/^\/v0\/file\/s\//.test(pathName)) {
				return fetch("/company/chat/file?path=" + encodeURIComponent(pathName), { headers: CHAT_H, credentials: "same-origin", cache: "no-store" }).then(function (r) {
					if (!r.ok) throw new Error("status " + r.status);
					return r.blob();
				}).then(function (b) { return new File([b], d.name, { type: b.type || d.mime || "application/octet-stream" }); });
			}
			if (d.bytes) return Promise.resolve(new File([d.bytes], d.name, { type: d.mime || "application/octet-stream" }));
			return Promise.reject(new Error("no-bytes"));
		}
		function landChatDrag() {
			if (!chatDrag || chatDrag.done || Date.now() - chatDrag.at > 120000) return Promise.resolve(0);
			chatDrag.done = true;
			return chatDragFile().then(function (f) { return landDeskFiles([f]); }).then(function (n) {
				if (n) csToast("已放进助手对话框，说说要怎么处理它");
				return n;
			}, function () { csToast("没拿到这个文件，在聊天里先下载一次再拖"); return 0; });
		}
		// company-chat-view-v1 (the user, 2026-11-25: 「点击以后展开一个子窗口 然后可以查看 像微信那样」「子窗口也有转发按钮
		// 并且可拖拽进助手对话框」「点击不要保存 也不需要保存 只展开就行」): a file clicked in 聊天 (chat-relay.js chatViewer
		// hands its bytes over) opens in a window of its own over the desk — moved by its title bar, the file shown when
		// this page can show it (a page, PDF, picture, text, sound or film), with 转发 and 交给助手; its file chip drags
		// into the conversation.
		const viewStore = { cur: null, subs: new Set(), files: new Map(), seq: 0 };
		function viewSet(v) { viewStore.cur = v; viewStore.subs.forEach(function (f) { try { f(); } catch (err) {} }); }
		function viewSubscribe(f) { viewStore.subs.add(f); return function () { viewStore.subs.delete(f); }; }
		function viewSnapshot() { return viewStore.cur; }
		function viewKind(name, mime) {
			const n = String(name || "").toLowerCase();
			const m = String(mime || "").toLowerCase();
			if (/^image\//.test(m) || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(n)) return "image";
			if (m === "application/pdf" || /\.pdf$/.test(n)) return "pdf";
			if (m === "text/html" || /\.html?$/.test(n)) return "html";
			if (/^video\//.test(m) || /\.(mp4|mov|webm|m4v)$/.test(n)) return "video";
			if (/^audio\//.test(m) || /\.(mp3|m4a|wav|aac|ogg|amr)$/.test(n)) return "audio";
			if (/^text\//.test(m) || /json|xml|csv/.test(m) || /\.(txt|md|csv|json|log|xml|ya?ml|ini|py|js|ts|sql)$/.test(n)) return "text";
			return "other";
		}
		function viewMime(name, mime) {
			if (mime) return mime;
			const k = viewKind(name, "");
			const ext = String(name || "").toLowerCase().split(".").pop();
			if (k === "image") return "image/" + (ext === "jpg" ? "jpeg" : ext === "svg" ? "svg+xml" : ext);
			return k === "pdf" ? "application/pdf" : k === "html" ? "text/html" : k === "text" ? "text/plain" : "application/octet-stream";
		}
		function viewOpen(m) {
			try {
				const name = String(m.name || "文件");
				const mime = viewMime(name, String(m.mime || ""));
				const file = new File([m.buf], name, { type: mime });
				const id = "v" + (++viewStore.seq);
				viewStore.files.set(id, file);
				if (viewStore.files.size > 20) viewStore.files.delete(viewStore.files.keys().next().value);
				const old = viewStore.cur;
				if (old && old.url) { try { URL.revokeObjectURL(old.url); } catch (err) {} }
				viewSet({ id: id, name: name, mime: mime, kind: viewKind(name, mime), file: file, url: URL.createObjectURL(file) });
			} catch (err) { csToast("这个文件打不开"); }
		}
		function bytesToBase64(buf) {
			const b = new Uint8Array(buf);
			let s = "";
			for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
			return btoa(s);
		}
		function forwardFile(file, topics, note) {
			if (file.size > 32 * 1024 * 1024) return Promise.resolve({ ok: false, error: "文件超过 32 MB" });
			return file.arrayBuffer().then(function (buf) {
				return fetch("/company/chat/forward", {
					method: "POST",
					credentials: "same-origin",
					headers: Object.assign({ "content-type": "application/json" }, CHAT_H),
					body: JSON.stringify({ topics: topics, name: file.name, mime: file.type || "application/octet-stream", title: file.name, note: note || "", base64: bytesToBase64(buf) })
				}).then(function (r) { return r.json().catch(function () { return { ok: false, error: "bad-json" }; }); });
			});
		}
		function ViewBody(props) {
			const v = props.v;
			const el = React.createElement;
			const [text, setText] = React.useState(null);
			React.useEffect(function () {
				let live = true;
				setText(null);
				if (v.kind === "html" || v.kind === "text") v.file.text().then(function (t) { if (live) setText(t); });
				return function () { live = false; };
			}, [v.id]);
			if (v.kind === "image") return el("div", { className: "cs-view-media" }, el("img", { src: v.url, alt: v.name, draggable: false }));
			if (v.kind === "pdf") return el("iframe", { className: "cs-view-frame", src: v.url, title: v.name });
			if (v.kind === "video") return el("div", { className: "cs-view-media" }, el("video", { src: v.url, controls: true, autoPlay: false }));
			if (v.kind === "audio") return el("div", { className: "cs-view-media" }, el("audio", { src: v.url, controls: true }));
			if (v.kind === "html") return text == null ? el("div", { className: "cs-view-empty" }, "正在打开…") :
				el("iframe", { className: "cs-view-frame", title: v.name, sandbox: "allow-scripts allow-popups allow-forms allow-modals", srcDoc: text, referrerPolicy: "no-referrer" });
			if (v.kind === "text") return text == null ? el("div", { className: "cs-view-empty" }, "正在打开…") : el("pre", { className: "cs-view-text" }, text.slice(0, 400000));
			return el("div", { className: "cs-view-empty" },
				el("b", null, v.name),
				el("span", null, "这种文件这里看不了。可以「交给助手」让它读，或「转发」给同事。"));
		}
		function ChatViewerHost() {
			const v = React.useSyncExternalStore(viewSubscribe, viewSnapshot);
			const [pos, setPos] = React.useState(null);
			const [fwd, setFwd] = React.useState(false);
			const drag = React.useRef(null);
			React.useEffect(function () {
				if (!v) return undefined;
				const onKey = function (e) { if (e.key === "Escape" && !fwd) viewSet(null); };
				window.addEventListener("keydown", onKey);
				return function () { window.removeEventListener("keydown", onKey); };
			}, [v, fwd]);
			if (!v) return null;
			const el = React.createElement;
			const W = Math.min(620, window.innerWidth - 40);
			const H = Math.min(Math.round(window.innerHeight * 0.68), 720);
			// Beside the chat column and high, so the conversation's composer stays in sight for a drag into it.
			const dock = document.querySelector("aside.cs-chat-dock");
			const dockLeft = dock ? dock.getBoundingClientRect().left : window.innerWidth;
			const at = pos || { x: Math.max(20, Math.round(dockLeft - W - 16)), y: Math.max(16, Math.round(window.innerHeight * 0.07)) };
			const onDown = function (e) {
				if (e.button !== 0 || (e.target && e.target.closest && e.target.closest("button, [draggable='true']"))) return;
				drag.current = { dx: e.clientX - at.x, dy: e.clientY - at.y };
				const move = function (ev) {
					const d = drag.current;
					if (!d) return;
					setPos({ x: Math.min(window.innerWidth - 80, Math.max(-W + 120, ev.clientX - d.dx)), y: Math.min(window.innerHeight - 50, Math.max(0, ev.clientY - d.dy)) });
				};
				const up = function () { drag.current = null; window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); document.documentElement.classList.remove("cs-view-moving"); };
				window.addEventListener("pointermove", move);
				window.addEventListener("pointerup", up);
				document.documentElement.classList.add("cs-view-moving");
			};
			const icon = function (d) {
				return el("svg", { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" },
					d.map(function (x, i) { return el("path", { key: i, d: x }); }));
			};
			const win = el("div", { className: "cs-view", role: "dialog", "aria-label": v.name, style: { left: at.x + "px", top: at.y + "px", width: W + "px", height: H + "px" } },
				el("div", { className: "cs-view-bar", onPointerDown: onDown },
					el("span", { className: "cs-view-chip", draggable: true, title: "拖进对话框，交给助手处理",
						onDragStart: function (e) {
							try {
								e.dataTransfer.effectAllowed = "copy";
								e.dataTransfer.setData("application/x-tdh-file", v.id);
								e.dataTransfer.setData("text/plain", v.name);
							} catch (err) {}
						} },
						el("span", { className: "cs-view-ext" }, (String(v.name).split(".").pop() || "文件").slice(0, 4).toUpperCase()),
						el("span", { className: "cs-view-name" }, v.name)),
					el("button", { type: "button", className: "cs-art-refresh", title: "交给助手（放进对话框，再说要怎么处理）", "aria-label": "交给助手",
						onClick: function () { landDeskFiles([v.file]).then(function (n) { if (n) csToast("已放进助手对话框，说说要怎么处理它"); }); } },
						icon(["M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z", "M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"])),
					el("button", { type: "button", className: "cs-art-refresh", title: "转发到聊天", "aria-label": "转发", onClick: function () { setFwd(true); } },
						icon(["M14 5l7 7-7 7", "M21 12H9a6 6 0 0 0-6 6v1"])),
					el("button", { type: "button", className: "cs-art-refresh", title: "关闭（Esc）", "aria-label": "关闭", onClick: function () { viewSet(null); setPos(null); } },
						icon(["M6 6l12 12", "M18 6L6 18"]))),
				el("div", { className: "cs-view-sheet" }, el(ViewBody, { v: v })));
			return el(React.Fragment, null,
				document.body ? ReactDOM.createPortal(win, document.body) : win,
				fwd ? el(ForwardSheet, { item: { title: v.name, name: v.name }, send: function (topics, note) { return forwardFile(v.file, topics, note); }, onClose: function () { setFwd(false); } }) : null);
		}
		function ArtView(props) {
			const a = props.item;
			const stHook = React.useState(artBodies.get(a.path) || null);
			const failHook = React.useState("");
			const fullHook = React.useState(false);
			const full = fullHook[0];
			const fwdHook = React.useState(false);
			const dark = React.useSyncExternalStore(subscribeBodyDark, bodyDark);
			// The theme the frame was written with; later flips go in as a message, so the page is not reloaded.
			const darkAtLoad = React.useRef(dark);
			const frame = React.useRef(null);
			const load = React.useCallback(function (fresh) {
				let live = true;
				failHook[1]("");
				if (fresh) {
					artRemote(a.path, a.modified).then(function (b) { if (live) stHook[1](b); }, function (err) { if (live) failHook[1](String((err && err.message) || err)); });
					return function () { live = false; };
				}
				artPeek(a.path).then(function (kept) {
					if (!live) return;
					if (kept) stHook[1](kept);
					if (artFresh(kept, a.modified)) return;
					artRemote(a.path, a.modified).then(function (b) { if (live) stHook[1](b); }, function (err) { if (live && !kept) failHook[1](String((err && err.message) || err)); });
				});
				return function () { live = false; };
			}, [a.path, a.modified]);
			React.useEffect(function () { return load(false); }, [load]);
			React.useEffect(function () {
				try { if (frame.current && frame.current.contentWindow) frame.current.contentWindow.postMessage({ type: "tdh-theme", theme: dark ? "dark" : "light" }, "*"); } catch (err) {}
			}, [dark]);
			React.useEffect(function () {
				if (!full) return undefined;
				const onKey = function (e) { if (e.key === "Escape") flowSwap(function () { fullHook[1](false); }); };
				window.addEventListener("keydown", onKey);
				return function () { window.removeEventListener("keydown", onKey); };
			}, [full]);
			const body = stHook[0];
			const srcDoc = React.useMemo(function () { darkAtLoad.current = dark; return body ? artWithTheme(body.content, dark) : ""; }, [body, full]);
			const icon = function (d) {
				return React.createElement("svg", { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" },
					d.map(function (x, i) { return React.createElement("path", { key: i, d: x }); }));
			};
			const view = React.createElement("div", { className: "cs-art-view" },
				React.createElement("div", { className: "cs-art-bar" },
					React.createElement("button", { type: "button", className: "cs-art-bar-back", "aria-label": full ? "退出全屏" : "返回全部工件",
						onClick: full ? function () { flowSwap(function () { fullHook[1](false); }); } : props.onBack },
						React.createElement("svg", { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }, React.createElement("path", { d: "M15 18l-6-6 6-6" }))),
					React.createElement("span", { className: "cs-art-bar-title", title: "拖进对话框交给助手，或拖到聊天里发给对方", draggable: true,
						onDragStart: function (e) { artDragStart(e, a); }, onDragEnd: artDragEnd }, (body && body.title) || a.title),
					React.createElement("button", { type: "button", className: "cs-art-refresh", "aria-label": "交给助手", title: "交给助手（开一个新对话，工件放进对话框，再说要怎么改）", onClick: function () { giveArtifactToAssistant(a, { fresh: true }); } },
						icon(["M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z", "M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"])),
					React.createElement("button", { type: "button", className: "cs-art-refresh", "aria-label": "转发", title: "转发到聊天", onClick: function () { fwdHook[1](true); } },
						icon(["M14 5l7 7-7 7", "M21 12H9a6 6 0 0 0-6 6v1"])),
					React.createElement("button", { type: "button", className: "cs-art-refresh", "aria-label": "下载", title: "下载到本机", disabled: !body,
						onClick: function () { artDownload(a, body); } },
						icon(["M12 4v11", "M7 10l5 5 5-5", "M5 20h14"])),
					React.createElement("button", { type: "button", className: "cs-art-refresh cs-art-full-btn", "aria-label": full ? "退出全屏" : "全屏", title: full ? "退出全屏（Esc）" : "全屏",
						onClick: function () { flowSwap(function () { fullHook[1](!full); }); } },
						full ? icon(["M9 4v5H4", "M15 4v5h5", "M9 20v-5H4", "M15 20v-5h5"]) : icon(["M4 9V4h5", "M20 9V4h-5", "M4 15v5h5", "M20 15v5h-5"]))),
				React.createElement("div", { className: "cs-art-sheet" },
					body ? React.createElement("iframe", { key: a.path + (full ? ":full" : ""), ref: frame, title: a.title, sandbox: "allow-scripts allow-popups allow-forms allow-modals", srcDoc: srcDoc, referrerPolicy: "no-referrer",
						onLoad: function () { if (darkAtLoad.current !== bodyDark()) { try { frame.current.contentWindow.postMessage({ type: "tdh-theme", theme: bodyDark() ? "dark" : "light" }, "*"); } catch (err) {} } } }) :
					failHook[0] ? React.createElement("div", { className: "cs-art-empty" }, React.createElement("b", null, "这个工件没有读出来"), React.createElement("span", null, "公司盘可能还没连上，稍后返回再打开一次。")) :
					React.createElement("div", { className: "cs-art-loading", "data-chat-running": "" },
						React.createElement("span", { className: "cs-art-lava", ref: function (el) { if (el && !el.firstChild) el.appendChild(lavaNode()); } }),
						React.createElement("span", null, "正在打开…"))));
			const fwd = fwdHook[0] ? React.createElement(ForwardSheet, { item: a, onClose: function () { fwdHook[1](false); } }) : null;
			if (!full || !document.body) return fwd ? React.createElement(React.Fragment, null, view, fwd) : view;
			return React.createElement(React.Fragment, null,
				React.createElement("div", { className: "cs-art-empty" }, React.createElement("b", null, "正在全屏查看"), React.createElement("span", null, "按 Esc 或右上角按钮退出全屏。")),
				ReactDOM.createPortal(React.createElement("div", { className: "cs-art-full", role: "dialog", "aria-label": a.title }, view), document.body), fwd);
		}
		// company-art-download-v1 (the user, 2026-11-26: 「工件界面增加一个下载按钮」): the artifact as its file (the page it is,
		// the name it has on the share), saved by this window's own download.
		function artDownload(a, body) {
			if (!body || typeof body.content !== "string") return;
			let name = String((a && a.path) || "").split(/[\\/]/).pop() || "";
			if (!name) name = String((body.title || (a && a.title) || "工件")).replace(/[\\/:*?"<>|]+/g, " ").trim() || "工件";
			if (!/\.[A-Za-z0-9]{1,8}$/.test(name)) name += ".html";
			const url = URL.createObjectURL(new Blob([body.content], { type: "text/html;charset=utf-8" }));
			const link = document.createElement("a");
			link.href = url;
			link.download = name;
			link.style.display = "none";
			document.body.appendChild(link);
			link.click();
			link.remove();
			setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
			try { csToast("已开始下载：" + name); } catch (err) {}
		}
		function artWhen(ms) {
			if (!ms) return "";
			const d = new Date(ms);
			const now = Date.now();
			const mins = Math.floor((now - ms) / 60000);
			if (mins < 1) return "刚刚";
			if (mins < 60) return mins + " 分钟前";
			const today = new Date(); today.setHours(0, 0, 0, 0);
			if (ms >= today.getTime()) return Math.floor(mins / 60) + " 小时前";
			if (ms >= today.getTime() - 86400000) return "昨天 " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
			return (d.getMonth() + 1) + " 月 " + d.getDate() + " 日";
		}
		function artGroup(ms) {
			const today = new Date(); today.setHours(0, 0, 0, 0);
			if (ms >= today.getTime()) return "今天";
			if (ms >= today.getTime() - 86400000) return "昨天";
			if (ms >= today.getTime() - 6 * 86400000) return "最近一周";
			return "更早";
		}
		function artSize(n) {
			n = Number(n) || 0;
			if (n < 1024) return n + " B";
			if (n < 1024 * 1024) return (Math.round(n / 102.4) / 10) + " KB";
			if (n < 1024 * 1024 * 1024) return (Math.round(n / 104857.6) / 10) + " MB";
			return (Math.round(n / 107374182.4) / 10) + " GB";
		}
		// company-art-archive-v1: what is in a .zip, by folder, with the archive's 下载 (never opened on the share: unpacking would write there).
		function ArtZip(props) {
			const a = props.item;
			const stHook = React.useState(null);
			React.useEffect(function () {
				let live = true;
				fetch("/company/archive-list?path=" + encodeURIComponent(a.path), { credentials: "same-origin", headers: { "Accept": "application/json" } })
					.then(function (r) { return r.json(); })
					.then(function (j) { if (live) stHook[1](j || { ok: false }); }, function () { if (live) stHook[1]({ ok: false }); });
				return function () { live = false; };
			}, [a.path]);
			const st = stHook[0];
			const files = st && st.ok ? (st.entries || []).filter(function (e) { return !e.dir; }) : [];
			const groups = [];
			files.forEach(function (e) {
				const cut = e.name.lastIndexOf("/");
				const dir = cut > 0 ? e.name.slice(0, cut) : "";
				let g = groups.find(function (x) { return x.dir === dir; });
				if (!g) { g = { dir: dir, items: [] }; groups.push(g); }
				g.items.push({ name: e.name.slice(cut + 1), size: e.size });
			});
			groups.sort(function (x, y) { return x.dir < y.dir ? -1 : (x.dir > y.dir ? 1 : 0); });
			const total = files.reduce(function (n, e) { return n + (Number(e.size) || 0); }, 0);
			const back = React.createElement("svg", { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }, React.createElement("path", { d: "M15 18l-6-6 6-6" }));
			return React.createElement("div", { className: "cs-art-view cs-zip", "data-mark": "company-art-archive-v1" },
				React.createElement("div", { className: "cs-art-bar" },
					React.createElement("button", { type: "button", className: "cs-art-bar-back", "aria-label": "返回全部工件", title: "返回全部工件", onClick: props.onBack }, back),
					React.createElement("span", { className: "cs-art-bar-title", title: a.path }, a.title || a.name)),
				React.createElement("div", { className: "cs-zip-head" },
					React.createElement("span", { className: "cs-zip-sum" }, !st ? "正在读取压缩包…" : (st.ok ? files.length + " 个文件 · 解压后约 " + artSize(total) + " · 压缩包 " + artSize(st.size) + (st.more ? "（只列出前 " + files.length + " 个）" : "") : "这个压缩包读不出来")),
					React.createElement("button", { type: "button", className: "cs-chip", onClick: function () { artDownloadFile(a); } }, "下载")),
				React.createElement("div", { className: "cs-zip-list" },
					groups.map(function (g) {
						return React.createElement("div", { key: g.dir || "/", className: "cs-zip-group" },
							React.createElement("div", { className: "cs-zip-dir" }, g.dir ? g.dir + "/" : "（根目录）"),
							g.items.map(function (f, i) {
								return React.createElement("div", { key: g.dir + "/" + f.name + i, className: "cs-zip-row", "data-kind": artFileKind(f.name) },
									React.createElement("span", { className: "cs-zip-ext" }, (artExt(f.name) || "").slice(0, 4).toUpperCase()),
									React.createElement("span", { className: "cs-zip-name", title: f.name }, f.name),
									React.createElement("span", { className: "cs-zip-size" }, artSize(f.size)));
							}));
					})));
		}
		function ArtPane() {
			const snap = React.useSyncExternalStore(artSubscribe, artSnapshot);
			const openHook = React.useState(null);
			const refresh = artRefresh;
			React.useEffect(function () { if (Date.now() - artStore.at > 60000) artRefresh(); }, []);
			const whoHook = React.useState("");
			const zipHook = React.useState(null);
			const owners = [];
			(snap.list || []).forEach(function (a) {
				if (a.owner && !owners.some(function (o) { return o.id === a.owner; })) owners.push({ id: a.owner, name: a.ownerName || a.owner });
			});
			const who = owners.length && (whoHook[0] === "" || whoHook[0] === "me" || owners.some(function (o) { return o.id === whoHook[0]; })) ? whoHook[0] : "";
			const list = snap.list && who ? snap.list.filter(function (a) { return who === "me" ? !a.owner : a.owner === who; }) : snap.list;
			const busy = snap.busy;
			const failHook = [snap.fail];
			const groups = [];
			(list || []).forEach(function (a) {
				const g = artGroup(a.modified);
				let row = groups.find(function (x) { return x.name === g; });
				if (!row) { row = { name: g, items: [] }; groups.push(row); }
				row.items.push(a);
			});
			if (openHook[0]) return React.createElement(ArtView, { item: openHook[0], onBack: function () { flowSwap(function () { openHook[1](null); }); } });
			if (zipHook[0]) return React.createElement(ArtZip, { item: zipHook[0], onBack: function () { flowSwap(function () { zipHook[1](null); }); } });
			return React.createElement("div", { className: "cs-art" },
				React.createElement("div", { className: "cs-art-head" },
					React.createElement("b", null, "全部工件"),
					list ? React.createElement("small", null, list.length + " 个") : null,
					React.createElement("button", { type: "button", className: "cs-art-refresh" + (busy ? " is-busy" : ""), "aria-label": "刷新工件", title: "刷新", onClick: refresh },
						React.createElement("svg", { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" },
							React.createElement("path", { d: "M20 11a8 8 0 1 0-2.3 5.7" }), React.createElement("path", { d: "M20 4v7h-7" })))),
				owners.length ? React.createElement("div", { className: "cs-art-who", role: "tablist", "aria-label": "按人查看" },
					[{ id: "", name: "全部" }, { id: "me", name: "我的" }].concat(owners).map(function (o) {
						return React.createElement("button", { key: o.id || "all", type: "button", role: "tab", "aria-selected": who === o.id,
							className: "cs-art-who-chip" + (who === o.id ? " is-on" : ""), onClick: function () { whoHook[1](o.id); } }, o.name);
					})) : null,
				!list && busy ? React.createElement("div", { className: "cs-art-list" },
					[0, 1, 2, 3].map(function (i) { return React.createElement("div", { key: i, className: "cs-art-card is-ghost" }, React.createElement("i"), React.createElement("i")); })) : null,
				list && list.length === 0 && !busy ? React.createElement("div", { className: "cs-art-empty" },
					React.createElement("b", null, "还没有工件"),
					React.createElement("span", null, "让助手做一份报告、表格或图表，它会出现在这里。")) : null,
				!list && !busy && failHook[0] ? React.createElement("div", { className: "cs-art-empty" },
					React.createElement("b", null, "工件没有读出来"),
					React.createElement("span", null, "公司盘可能还没连上，稍后点右上角刷新。")) : null,
				list && list.length ? React.createElement("div", { className: "cs-art-list" },
					groups.map(function (g) {
						return React.createElement(React.Fragment, { key: g.name },
							React.createElement("div", { className: "cs-art-group" }, g.name),
							g.items.map(function (a) {
								if (a.file) {
									return React.createElement("button", { key: a.path, type: "button", className: "cs-art-card is-file", title: (a.note || a.name) + "\n" + a.path,
										"data-kind": artFileKind(a.name), onClick: function () {
											if (artExt(a.name) === "zip") flowSwap(function () { zipHook[1](a); });
											else artOpenFile(a);
										} },
										React.createElement("span", { className: "cs-art-icon", "aria-hidden": "true" }, React.createElement("b", null, (String(a.name).split(".").pop() || "").slice(0, 4).toUpperCase())),
										React.createElement("span", { className: "cs-art-text" },
											React.createElement("b", null, a.title),
											React.createElement("small", null, (a.owner ? (a.ownerName || a.owner) + " · " : "") + (a.note || a.name))),
										React.createElement("span", { className: "cs-art-when" }, artWhen(a.modified)));
								}
								return React.createElement("button", { key: a.path, type: "button", className: "cs-art-card", title: a.title + "（可拖进对话框或聊天）", draggable: true,
									onDragStart: function (e) { artDragStart(e, a); }, onDragEnd: artDragEnd,
									onClick: function () { flowSwap(function () { openHook[1](a); }); } },
									React.createElement("span", { className: "cs-art-icon", "aria-hidden": "true" },
										React.createElement("svg", { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" },
											React.createElement("path", { d: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" }), React.createElement("path", { d: "M14 3v5h5M9 13h6M9 17h4" }))),
									React.createElement("span", { className: "cs-art-text" },
										React.createElement("b", null, a.title),
										React.createElement("small", null, a.owner ? (a.ownerName || a.owner) + " · " + a.name : a.name)),
									React.createElement("span", { className: "cs-art-when" }, artWhen(a.modified)));
							}));
					})) : null);
		}
		function ChatDock(props) {
			const wide = React.useSyncExternalStore(chatDockSubscribe, chatDockWide);
			const maxed = React.useSyncExternalStore(colMaxSubscribe, colMaxNow);
			React.useEffect(function () {
				if (!wide) return undefined;
				const root = document.documentElement;
				chatDockHolders++;
				root.setAttribute("data-company-chat-dock", "1");
				chatDockPing();
				// The chat is in its column now: the same chat in the main area would be a second one.
				try {
					if (props.panelInfo && props.panelInfo.getSnapshot().activePanelId === CHAT_PANEL && props.selectPanel) props.selectPanel(null);
				} catch (err) {}
				const stopKeeping = keepWorkspaceOpen(props.toggleSidebar);
				return function () {
					stopKeeping();
					chatDockHolders = Math.max(0, chatDockHolders - 1);
					if (!chatDockHolders) root.removeAttribute("data-company-chat-dock");
					chatDockPing();
				};
			}, [wide]);
			const pageHook = React.useState("today");
			const page = pageHook[0];
			const pageRef = React.useRef(page);
			pageRef.current = page;
			// company-dock-art-v1 (the user, 2026-11-24: 「任务就不展开了，如果有工件，展开在今天 / 聊天 / 工件这边」「deepseek
			// harness 底层那个侧边栏默认再也不打开」): the kernel's right column (files, artifacts, browser, terminal) is the
			// column's third page, 工件, laid over it (CSS: [data-rightbar-col]); it no longer takes a column of its own.
			// Going to 工件 opens it; leaving closes it. When the kernel opens it right after a click or a key (an artifact
			// link), the column turns to 工件; when it opens by itself (a restored session, a job), it is closed again.
			const artHook = React.useState(rightbarOpen());
			const artFwdHook = React.useState(null);
			React.useEffect(function () {
				if (!wide) return undefined;
				const root = document.documentElement;
				root.setAttribute("data-cs-dock-page", page);
				if (page !== "art" && rightbarOpen()) rightbarToggle(false);
				return function () { root.removeAttribute("data-cs-dock-page"); };
			}, [wide, page]);
			React.useEffect(function () {
				if (!wide || typeof MutationObserver === "undefined" || !document.body) return undefined;
				let was = rightbarOpen();
				const mo = new MutationObserver(function () {
					const now = rightbarOpen();
					if (now === was) return;
					was = now;
					artHook[1](now);
					if (!now) colMax(false);
					if (!now || pageRef.current === "art") return;
					if (Date.now() - lastUserAct < 1500) flowSwap(function () { pageHook[1]("art"); });
					else rightbarToggle(false);
				});
				mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-sidebar-right-open"] });
				// The artifact list, fetched before anyone asks for it.
				const first = setTimeout(artRefresh, 2500);
				const every = setInterval(artRefresh, 5 * 60000);
				const onFocus = function () { if (Date.now() - artStore.at > 60000) artRefresh(); };
				window.addEventListener("focus", onFocus);
				// The frame keeps no column for it: its third track is set to nothing whenever the kernel writes it.
				let frame = null;
				let fmo = null;
				function squeeze() {
					const f = document.querySelector('[class*="_frame"]');
					if (f !== frame) {
						if (fmo) fmo.disconnect();
						frame = f;
						fmo = f ? new MutationObserver(squeeze) : null;
						if (fmo) fmo.observe(f, { attributes: true, attributeFilter: ["style"] });
					}
					if (!f || !document.documentElement.hasAttribute("data-company-chat-dock")) return;
					const tracks = gridTracks(f.style.gridTemplateColumns);
					if (tracks.length === 3 && tracks[2] !== "0px") f.style.gridTemplateColumns = tracks[0] + " minmax(0px, 1fr) 0px";
				}
				squeeze();
				const tick = setInterval(squeeze, 1500);
				// company-dock-max-v1: the column's 全屏 button is this page's: it lays the column over the window and back
				// (the kernel's own fullscreen cannot widen the dock's fixed column). Esc, closing the column or leaving
				// 工件 puts it back.
				const onMaxClick = function (e) {
					const b = e.target && e.target.closest ? e.target.closest("[data-rightbar-col] button[data-sidebar-right-mode]") : null;
					if (!b || !document.documentElement.hasAttribute("data-company-chat-dock")) return;
					e.preventDefault();
					e.stopPropagation();
					colMax(!document.documentElement.hasAttribute("data-cs-col-max"));
				};
				const onMaxKey = function (e) { if (e.key === "Escape" && document.documentElement.hasAttribute("data-cs-col-max")) colMax(false); };
				document.addEventListener("click", onMaxClick, true);
				document.addEventListener("keydown", onMaxKey, true);
				return function () {
					mo.disconnect(); if (fmo) fmo.disconnect(); clearInterval(tick); clearTimeout(first); clearInterval(every); window.removeEventListener("focus", onFocus);
					document.removeEventListener("click", onMaxClick, true);
					document.removeEventListener("keydown", onMaxKey, true);
					colMax(false);
				};
			}, [wide]);
			React.useEffect(function () { if (page !== "art") colMax(false); }, [page]);
			const segBox = React.useRef(null);
			const segThumb = React.useRef(null);
			React.useLayoutEffect(function () {
				const b = segBox.current;
				const th = segThumb.current;
				if (!b || !th) return;
				const el = b.querySelector('[data-page="' + page + '"]');
				if (!el) return;
				th.style.left = el.offsetLeft + "px";
				th.style.width = el.offsetWidth + "px";
			});
			// company-dock-grip-v1 (the user, 2026-11-24: 「工件页面能不能拖拽拉开，我希望左侧可以拖拽拉开，否则很多工件看不完整」):
			// the column's width is the person's, kept in this browser; the kernel's columns give way to it.
			React.useEffect(function () {
				const root = document.documentElement;
				if (!wide || !root || !root.style || typeof window.addEventListener !== "function") return undefined;
				let saved = 0;
				try { saved = Number(localStorage.getItem(DOCK_W_KEY)) || 0; } catch (err) {}
				if (saved) root.style.setProperty("--company-chat-dock-width", dockClamp(saved) + "px");
				const onResize = function () {
					const cur = parseFloat(root.style.getPropertyValue("--company-chat-dock-width")) || 0;
					if (cur) root.style.setProperty("--company-chat-dock-width", dockClamp(cur) + "px");
				};
				window.addEventListener("resize", onResize);
				return function () { window.removeEventListener("resize", onResize); root.style.removeProperty("--company-chat-dock-width"); };
			}, [wide]);
			const onGrip = React.useCallback(function (e) {
				if (e.button !== 0) return;
				e.preventDefault();
				const root = document.documentElement;
				const grip = e.currentTarget;
				try { grip.setPointerCapture(e.pointerId); } catch (err) {}
				root.classList.add("cs-dock-dragging");
				let w = 0;
				let raf = 0;
				const move = function (ev) {
					w = dockClamp(window.innerWidth - 10 - ev.clientX);
					if (raf) return;
					raf = requestAnimationFrame(function () { raf = 0; root.style.setProperty("--company-chat-dock-width", w + "px"); });
				};
				const up = function () {
					grip.removeEventListener("pointermove", move);
					grip.removeEventListener("pointerup", up);
					grip.removeEventListener("pointercancel", up);
					root.classList.remove("cs-dock-dragging");
					if (w) { try { localStorage.setItem(DOCK_W_KEY, String(w)); } catch (err) {} }
					window.dispatchEvent(new Event("resize"));
				};
				grip.addEventListener("pointermove", move);
				grip.addEventListener("pointerup", up);
				grip.addEventListener("pointercancel", up);
			}, []);
			const onGripReset = React.useCallback(function () {
				document.documentElement.style.removeProperty("--company-chat-dock-width");
				try { localStorage.removeItem(DOCK_W_KEY); } catch (err) {}
				window.dispatchEvent(new Event("resize"));
			}, []);
			const unread = React.useSyncExternalStore(chatStore.subscribe, chatStore.getSnapshot).count;
			if (!wide || !document.body) return null;
			// company-look-today-v1: the column is a page of its own (the gradient), with 今天 and 聊天; the chat stays
			// mounted under 今天, so it keeps its place and keeps ringing.
			return ReactDOM.createPortal(
				React.createElement("aside", { className: "cs-chat-dock cs-look-dock", "data-company-chat-dock": "1", "aria-label": "聊天" },
					React.createElement("div", { className: "cs-dock-grip", role: "separator", "aria-orientation": "vertical", "aria-label": "拖动调整宽度，双击还原", title: "拖动调整宽度，双击还原",
						onPointerDown: onGrip, onDoubleClick: onGripReset }),
					React.createElement("div", { className: "cs-dock-head" },
						React.createElement("div", { className: "cs-dock-seg", ref: segBox, role: "tablist" },
							React.createElement("span", { className: "cs-dock-thumb", ref: segThumb, "aria-hidden": "true" }),
							[["today", "今天"], ["chat", "聊天"], ["art", "工件"]].map(function (x) {
								return React.createElement("button", {
									key: x[0], type: "button", role: "tab", "data-page": x[0], "aria-selected": page === x[0],
									className: "cs-dock-tab" + (page === x[0] ? " is-on" : ""),
									onClick: function () { if (page !== x[0]) flowSwap(function () { pageHook[1](x[0]); }); }
								}, x[0] === "today" ? React.createElement(SchedTabLabel) : x[1], x[0] === "chat" && unread > 0 && page !== "chat" ? React.createElement("i", { className: "cs-dock-dot" }) : null);
							}))),
					React.createElement("div", { className: "cs-dock-body" + (page === "today" ? " is-today" : "") },
						page === "today" ? React.createElement(TodayPane) : null,
						page === "art" ? React.createElement(ArtPane) : null,
						// company-art-bare-v1 (the user, 2026-11-29: 「能不能不展示这一块 只展示工件」): the column shows the file alone
						// (its tab row and path row are hidden); 全屏 and 下载 live here, beside 全部工件.
						page === "art" && artHook[0] ? React.createElement("div", { className: "cs-art-back" },
							React.createElement("button", { type: "button", className: "cs-art-back-go", onClick: function () { colMax(false); rightbarToggle(false); } },
								React.createElement("svg", { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }, React.createElement("path", { d: "M15 18l-6-6 6-6" })),
								"全部工件"),
							artCurrent ? React.createElement("button", { type: "button", className: "cs-art-back-act", title: "交给助手（开一个新对话，文件放进对话框，再说要怎么处理）", "aria-label": "交给助手", onClick: function () { giveArtFileToAssistant(artCurrent); } },
								React.createElement("svg", { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" }, React.createElement("path", { d: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" }), React.createElement("path", { d: "M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" }))) : null,
							artCurrent ? React.createElement("button", { type: "button", className: "cs-art-back-act", title: "转发到聊天", "aria-label": "转发", onClick: function () { artFwdHook[1](Object.assign({}, artCurrent)); } },
								React.createElement("svg", { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" }, React.createElement("path", { d: "M14 5l7 7-7 7" }), React.createElement("path", { d: "M21 12H9a6 6 0 0 0-6 6v1" }))) : null,
							artCurrent ? React.createElement("button", { type: "button", className: "cs-art-back-act", title: "下载这个文件", "aria-label": "下载", onClick: function () { artDownloadFile(artCurrent); } },
								React.createElement("svg", { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" }, React.createElement("path", { d: "M12 4v11M7 10l5 5 5-5M5 20h14" }))) : null,
							React.createElement("button", { type: "button", className: "cs-art-back-act", title: "全屏（Esc 退出）", "aria-label": "全屏", onClick: function () { colMax(true); } },
								React.createElement("svg", { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" }, React.createElement("path", { d: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" })))) : null,
						React.createElement("div", { className: "cs-dock-chat", style: page === "chat" ? null : { visibility: "hidden" } }, React.createElement(ChatFrame)),
						maxed ? ReactDOM.createPortal(React.createElement("button", { type: "button", className: "cs-max-exit", title: "退出全屏（Esc）", onClick: function () { colMax(false); } },
							React.createElement("svg", { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" }, React.createElement("path", { d: "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" })),
							"退出全屏"), document.body) : null,
						artFwdHook[0] ? React.createElement(ForwardSheet, { item: { title: artFwdHook[0].name, name: artFwdHook[0].name },
							send: function (topics, note) { const a = artFwdHook[0]; return artFileAsFile(a).then(function (f) { return forwardFile(f, topics, note); }); },
							onClose: function () { artFwdHook[1](null); } }) : null)
				),
				document.body
			);
		}

		// company-erp-desk-v1: ERPNext (on the company server, the tailnet only) under 聊天 in the left column.
		// company-erp-desk-v2 (the user, 2026-11-21: "能不能直接在TDH里打开"): in this page, through this desk's host's
		// relay (erp-relay.js, as the chat's): the relay's address for a one-time link that logs the person in with
		// their TDH account. No button for the browser (the user, same day: "不要这个按钮").
		const ERP_PANEL = "company-erp";
		const ERP_WHY = {
			"erp-off": "ERPNext 还没接好，请找管理员。",
			"bad-token": "TDH 的登录过期了，请重新打开 TDH 再试。",
			"header": "这个页面不能打开 ERPNext。",
			"relay": "本机的 ERPNext 转发没起来，请重启 TDH 再试。",
		};
		function erpWhere() {
			return fetch("/company/erp/where", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Accept": "application/json", "X-TDH-ERP": "1" }
			}).then(function (res) {
				return res.json().then(function (j) {
					if (res.ok && j && j.ok && j.url) return String(j.url);
					throw new Error((j && j.error) || "open");
				});
			});
		}
		function erpOpen() {
			return fetch("/company/erp/open", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Accept": "application/json", "X-TDH-ERP": "1" }
			}).then(function (res) {
				return res.json().then(function (j) {
					if (res.ok && j && j.ok) return true;
					throw new Error((j && j.error) || "open");
				});
			});
		}
		function ErpGlyph(props) {
			const size = (props && props.size) || 16;
			return React.createElement("svg", {
				width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.3,
				strokeLinejoin: "round", strokeLinecap: "round", "aria-hidden": true
			},
				React.createElement("rect", { x: 2, y: 2.5, width: 12, height: 11, rx: 1.5 }),
				React.createElement("path", { d: "M2 6h12M6 6v7.5M8.5 8.5h3M8.5 11h3" })
			);
		}
		function ErpPage() {
			const [url, setUrl] = React.useState("");
			const [why, setWhy] = React.useState("");
			const [round, setRound] = React.useState(0);
			// company-erp-dark-v1: ERPNext wears the desk's day or night (erp-relay.js THEME_SHIM takes the message).
			const dark = React.useSyncExternalStore(subscribeBodyDark, bodyDark);
			const erpFrame = React.useRef(null);
			const tellErp = function () {
				try { if (erpFrame.current && erpFrame.current.contentWindow) erpFrame.current.contentWindow.postMessage({ type: "tdh-theme", theme: bodyDark() ? "dark" : "light" }, "*"); } catch (err) {}
			};
			React.useEffect(function () {
				// The frame's load event waits for all of ERPNext; its first lines listen much earlier, so say it a few times.
				tellErp();
				const ts = [400, 1200, 2500, 5000].map(function (ms) { return setTimeout(tellErp, ms); });
				return function () { ts.forEach(clearTimeout); };
			}, [dark, url]);
			React.useEffect(function () {
				let live = true;
				setUrl("");
				setWhy("");
				erpWhere().then(function (u) {
					if (live) setUrl(u);
				}, function (err) {
					if (live) setWhy(ERP_WHY[String((err && err.message) || "")] || "没打开：这台电脑连不上公司服务器，或 ERPNext 没在运行。");
				});
				return function () { live = false; };
			}, [round]);
			const bar = React.createElement("div", {
				style: {
					height: 36, flex: "none", display: "flex", alignItems: "center", gap: 8, padding: "0 10px",
					borderBottom: "0.5px solid " + T.border1, color: T.label2, fontSize: 12, boxSizing: "border-box"
				}
			},
				React.createElement(ErpGlyph, { size: 14 }),
				React.createElement("span", { style: { color: T.label, fontWeight: 600, fontSize: 13 } }, "ERPNext"),
				React.createElement("span", { style: { flex: 1 } }),
				React.createElement(P.Button, { variant: "outline", size: "sm", type: "button", onClick: function () { setRound(round + 1); } }, "重新打开")
			);
			const box = { width: "100%", height: "100%", minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden",
				background: T.base, fontFamily: FONT };
			return React.createElement("div", { "data-company-erp": url ? "framed" : why ? "failed" : "opening", style: box },
				bar,
				url ? React.createElement("iframe", {
					key: url,
					src: url,
					ref: erpFrame,
					onLoad: tellErp,
					title: "ERPNext",
					style: { flex: 1, width: "100%", minHeight: 0, border: 0, display: "block", background: dark ? "transparent" : "#fff" },
					allow: "clipboard-read; clipboard-write; fullscreen"
				}) : React.createElement("div", {
					style: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12,
						color: T.label2, fontSize: 13, textAlign: "center", padding: 24, boxSizing: "border-box" }
				},
					React.createElement(ErpGlyph, { size: 28 }),
					React.createElement("div", null, why || "正在用你的 TDH 账号打开 ERPNext…"),
					why ? React.createElement(P.Button, { variant: "outline", size: "sm", type: "button", onClick: function () { setRound(round + 1); } }, "重试") : null
				)
			);
		}
		// company-workbench-v1 (the user, 2026-12-03: 「做到结构的1比1复刻 然后审美字体排版配色可以根据你的理解和审美做一档提升」
		// 「我们要内嵌在TDH里 它肯定不应该是一个全屏的界面 而且配色审美要跟我们的皮肤匹配才行……只能是白色中间这个区域才行」「1180太宽了
		// 只能760」): 工作台 in the ERP tab and 案例 in a tab of its own, in the middle's white pane only. The menus, page tabs,
		// columns, preset filters and words are the site's (runtime/workbench.json through server/workbench_api.py); the
		// colours are the look's (--look-*) and the design system's (T), so day and night follow the desk. The orders are
		// the company's bookings (档期): a step moved here is on 今天 too. All through this desk's host
		// (/company/workbench/call, its own header; pictures at /company/workbench/img).
		const WB_PANEL = "company-workbench";
		const CASE_PANEL = "company-cases";
		let wbErpFn = null;
		const WB_CSS = [
			".wb-root { --ink: var(--look-ink); --ink2: var(--look-ink2); --ink3: var(--look-ink3); --soft: var(--look-soft); --thumb: var(--look-thumb);",
			"  --accent: var(--look-accent); --red: var(--look-red, #ff453a); --orange: #ff9f0a; --green: #34a853; --violet: #8e7cc3; --base: var(--look-card); --b1: " + T.border1 + "; --b2: " + T.border2 + ";",
			"  --brand: var(--look-ink); --brand-ink: #fff; width: 100%; height: 100%; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden;",
			"  background: transparent; color: var(--ink); font: 13px/1.5 " + FONT + "; container-type: inline-size; container-name: wbpane; position: relative; padding: 2px 2px 10px; gap: 10px; }",
			/* the user (2026-12-03: 「背景色要求跟皮肤颜色统一！」): no white sheet; the wash shows through, the parts sit on the look's glass and cards */
			".wb-glass { background: var(--look-glass); border: 1px solid var(--look-glass-line); box-shadow: var(--look-shadow); -webkit-backdrop-filter: blur(30px) saturate(1.6); backdrop-filter: blur(30px) saturate(1.6); }",
			".wb-panel { flex: 1; min-height: 0; display: flex; flex-direction: column; position: relative; overflow: hidden; border-radius: 22px; background: var(--look-card); border: 1px solid var(--look-glass-line); box-shadow: var(--look-shadow); }",
			".wb-panel.is-home { background: transparent; border: 0; box-shadow: none; overflow: visible; }",
			".wb-panel.is-home > .wb-scroll { border-radius: 22px; }",
			"body[data-ds-dark-theme] .wb-root { --red: #ff6961; --orange: #ffb340; --green: #5fd38a; --brand-ink: #1c1c1e; }",
			".wb-root *, .wb-root *::before, .wb-root *::after { box-sizing: border-box; }",
			".wb-root :where(button) { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; padding: 0; }",
			".wb-root :where(input, select, textarea) { font: inherit; color: var(--ink); }",
			".wb-num { font-variant-numeric: tabular-nums; }",
			".wb-i { width: 16px; height: 16px; flex: none; stroke: currentColor; fill: none; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }",
			".wb-pnav { flex: none; display: flex; align-items: center; padding: 6px; border-radius: 16px; overflow-x: auto; scrollbar-width: none; background: var(--look-glass); border: 1px solid var(--look-glass-line);",
			"  box-shadow: var(--look-shadow); -webkit-backdrop-filter: blur(30px) saturate(1.6); backdrop-filter: blur(30px) saturate(1.6); }",
			".wb-pnav::-webkit-scrollbar { display: none; }",
			".wb-pnav > button { display: inline-flex; align-items: center; gap: 3px; padding: 5px 7px; border-radius: 8px; color: var(--ink2); white-space: nowrap; font-size: 12.5px; }",
			".wb-pnav > button:hover { background: var(--soft); } .wb-pnav > button.on { background: var(--look-card); color: var(--ink); font-weight: 600; box-shadow: var(--look-shadow); }",
			".wb-pnav .lk { color: var(--ink3); width: 13px; height: 13px; }",
			".wb-badge { min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: var(--red); color: #fff; font-size: 10.5px; display: inline-grid; place-items: center; }",
			".wb-pnav .end { margin-left: auto; display: flex; align-items: center; padding-left: 4px; position: relative; }",
			".wb-ibtn { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; color: var(--ink2); } .wb-ibtn:hover { background: var(--soft); }",
			".wb-menu { position: absolute; right: 0; top: 32px; z-index: 30; min-width: 168px; background: var(--base); border: .5px solid var(--b2); border-radius: 10px; padding: 4px;",
			"  box-shadow: 0 8px 24px rgba(0,0,0,.12); } .wb-menu button { display: block; width: 100%; text-align: left; padding: 7px 10px; border-radius: 7px; font-size: 12.5px; }",
			".wb-menu button:hover { background: var(--soft); }",
			".wb-scroll { flex: 1; min-height: 0; overflow: auto; }",
			".wb-chip { border: .5px solid var(--b2); border-radius: 999px; padding: 3px 10px; font-size: 12px; color: var(--ink); white-space: nowrap; display: inline-flex; align-items: center; gap: 5px; }",
			".wb-chip.on { background: color-mix(in srgb, var(--brand) 10%, transparent); border-color: var(--brand); } .wb-chip i { font-style: normal; color: var(--ink2); font-size: 11px; }",
			".wb-btn { border: .5px solid var(--b2); border-radius: 8px; padding: 5px 10px; font-size: 12.5px; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; color: var(--ink); }",
			".wb-btn:hover { background: var(--soft); } .wb-btn.main { background: var(--brand); border-color: var(--brand); color: var(--brand-ink); } .wb-btn.main:hover { opacity: .88; }",
			".wb-btn.danger { color: var(--red); } .wb-btn:disabled { opacity: .45; cursor: default; }",
			".wb-sel { border: .5px solid var(--b2); border-radius: 8px; padding: 4px 22px 4px 9px; font-size: 12.5px; height: 28px; background: transparent; appearance: none; -webkit-appearance: none;",
			"  background-image: linear-gradient(45deg, transparent 50%, var(--ink2) 50%), linear-gradient(135deg, var(--ink2) 50%, transparent 50%);",
			"  background-position: calc(100% - 11px) 12px, calc(100% - 7px) 12px; background-size: 4px 4px; background-repeat: no-repeat; max-width: 150px; }",
			".wb-sel option { color: #1c1c1e; }",
			".wb-seg { display: inline-flex; background: var(--soft); border-radius: 8px; padding: 2px; flex: none; }",
			".wb-seg > button { padding: 3px 10px; border-radius: 6px; font-size: 12px; color: var(--ink2); display: inline-flex; align-items: center; }",
			".wb-seg > button.on { background: var(--base); color: var(--ink); box-shadow: 0 0 0 .5px var(--b2); }",
			".wb-search { border: .5px solid var(--b2); border-radius: 8px; padding: 0 10px; height: 28px; display: inline-flex; align-items: center; gap: 6px; color: var(--ink3); min-width: 0; }",
			".wb-search input { border: 0; outline: none; background: transparent; min-width: 0; flex: 1; font-size: 12.5px; color: var(--ink); }",
			".wb-h { font-size: 14px; font-weight: 600; margin: 0; } .wb-muted { color: var(--ink2); }",
			".wb-dot { width: 6px; height: 6px; border-radius: 50%; display: inline-block; flex: none; }",
			".wb-empty { padding: 48px 20px; text-align: center; color: var(--ink2); font-size: 13px; display: flex; flex-direction: column; align-items: center; gap: 10px; }",
			".wb-empty .wb-i { width: 30px; height: 30px; color: var(--ink3); stroke-width: 1.3; } .wb-empty b { color: var(--ink); font-weight: 600; font-size: 14px; }",
			".wb-empty small { color: var(--ink3); max-width: 380px; line-height: 1.6; }",
			".wb-err { margin: 10px 16px; padding: 8px 12px; border-radius: 8px; background: color-mix(in srgb, var(--red) 10%, transparent); color: var(--red); font-size: 12.5px; }",
			/* 工作台首页 */
			".wb-home { padding: 0; display: grid; grid-template-columns: minmax(0,1.55fr) minmax(0,1fr); gap: 10px; }",
			"@container wbpane (max-width: 860px) { .wb-home { grid-template-columns: 1fr; } }",
			".wb-box { border: 1px solid var(--look-glass-line); border-radius: 22px; background: var(--look-glass); box-shadow: var(--look-shadow); -webkit-backdrop-filter: blur(30px) saturate(1.6); backdrop-filter: blur(30px) saturate(1.6); }",
			".wb-today { padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; } .wb-today .top { display: flex; align-items: center; gap: 12px; }",
			".wb-date { font-size: 30px; font-weight: 300; letter-spacing: -.01em; line-height: 1; }",
			".wb-lunar { color: var(--ink2); font-size: 12px; line-height: 1.5; border-left: .5px solid var(--b2); padding-left: 10px; } .wb-today .top .wb-seg { margin-left: auto; }",
			".wb-st4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }",
			".wb-st { background: var(--look-card); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 2px; text-align: left; }",
			".wb-st:hover { background: var(--thumb); } .wb-st .k { font-size: 12px; color: var(--ink2); display: flex; align-items: center; gap: 6px; }",
			".wb-st .v { font-size: 22px; font-weight: 500; } .wb-st.late .v { color: var(--red); }",
			".wb-today .foot { display: flex; align-items: center; gap: 8px; } .wb-pdots { margin-left: auto; display: flex; gap: 4px; }",
			".wb-pdots button { width: 14px; height: 3px; border-radius: 2px; background: var(--b2); } .wb-pdots button.on { background: var(--ink); }",
			".wb-s2 { display: flex; flex-wrap: wrap; gap: 6px; }",
			".wb-brief { padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; } .wb-brief .r { display: flex; align-items: center; justify-content: space-between; }",
			".wb-kv { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 14px; }",
			".wb-kv > div { display: flex; justify-content: space-between; align-items: baseline; padding: 4px 0; border-bottom: .5px solid var(--b1); }",
			".wb-kv span { color: var(--ink2); font-size: 12px; } .wb-kv b { font-weight: 500; font-size: 15px; } .wb-kv b.red { color: var(--red); } .wb-kv b.na { color: var(--ink3); }",
			".wb-goods { grid-column: 1 / -1; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; } .wb-goods .r { display: flex; align-items: center; justify-content: space-between; }",
			".wb-ggrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 10px; }",
			".wb-g { text-align: left; min-width: 0; } .wb-g .ph { aspect-ratio: 1 / 1; border-radius: 8px; overflow: hidden; background: var(--soft); }",
			".wb-g img { width: 100%; height: 100%; object-fit: cover; display: block; }",
			".wb-g .t { font-size: 12px; margin-top: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .wb-g .c { font-size: 11px; color: var(--ink3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
			/* 二级标签、待处理、列表 */
			".wb-stabs { flex: none; display: flex; align-items: stretch; gap: 20px; padding: 0 16px; border-bottom: .5px solid var(--b1); height: 40px; overflow-x: auto; scrollbar-width: none; }",
			".wb-stabs > button { display: flex; align-items: center; gap: 4px; color: var(--ink2); font-size: 13px; position: relative; white-space: nowrap; }",
			".wb-stabs > button.on { color: var(--ink); font-weight: 600; }",
			".wb-stabs > button.on::after { content: ''; position: absolute; left: 0; right: 0; bottom: -.5px; height: 2px; border-radius: 2px; background: var(--ink); }",
			".wb-stabs sup { font-size: 11px; color: var(--ink3); font-weight: 400; } .wb-stabs .rd { width: 5px; height: 5px; border-radius: 50%; background: var(--red); margin-left: 1px; align-self: flex-start; margin-top: 12px; }",
			".wb-stabs .end { margin-left: auto; display: flex; align-items: center; gap: 12px; color: var(--ink2); font-size: 12px; white-space: nowrap; }",
			".wb-pending { flex: none; display: flex; align-items: center; gap: 14px; padding: 7px 16px; font-size: 12px; color: var(--ink2); background: color-mix(in srgb, var(--orange) 9%, transparent); border-bottom: .5px solid var(--b1); }",
			".wb-pending b { color: var(--ink); font-weight: 600; } .wb-pending .wb-num { color: var(--red); } .wb-pending button:hover { text-decoration: underline; }",
			".wb-sale { flex: 1; min-height: 0; display: flex; }",
			".wb-presets { width: 184px; flex: none; border-right: .5px solid var(--b1); padding: 8px 6px; overflow: auto; display: flex; flex-direction: column; gap: 1px; }",
			".wb-presets > button { display: flex; justify-content: space-between; gap: 6px; padding: 5px 8px 5px 14px; border-radius: 7px; color: var(--ink2); font-size: 12.5px; position: relative; white-space: nowrap; text-align: left; }",
			".wb-presets > button .wb-num { color: var(--ink3); font-size: 11.5px; } .wb-presets > button:hover { background: var(--soft); }",
			".wb-presets > button.w::before { content: ''; position: absolute; left: 5px; top: 50%; margin-top: -2.5px; width: 5px; height: 5px; border-radius: 50%; background: var(--red); }",
			".wb-presets > button.on { background: var(--soft); color: var(--ink); font-weight: 600; }",
			".wb-presets .grp { font-size: 11px; color: var(--ink3); padding: 8px 8px 2px 14px; }",
			".wb-presetpick { display: none; }",
			"@container wbpane (max-width: 1000px) { .wb-presets { display: none; } .wb-presetpick { display: inline-flex; } }",
			".wb-list { flex: 1; min-width: 0; display: flex; flex-direction: column; }",
			".wb-filters { flex: none; display: flex; flex-direction: column; gap: 8px; padding: 10px 14px; border-bottom: .5px solid var(--b1); }",
			".wb-filters .r1 { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; } .wb-filters .r1 .end { margin-left: auto; display: flex; gap: 6px; align-items: center; position: relative; }",
			".wb-adv { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; padding: 8px 10px; border-radius: 8px; background: var(--soft); font-size: 12px; color: var(--ink2); }",
			".wb-adv label { display: inline-flex; align-items: center; gap: 6px; } .wb-adv input[type=date] { border: .5px solid var(--b2); border-radius: 7px; height: 26px; padding: 0 6px; background: var(--base); }",
			".wb-result { flex: none; padding: 7px 14px; color: var(--ink3); font-size: 12px; } .wb-result b { color: var(--ink); font-weight: 500; }",
			".wb-tbl { flex: 1; min-height: 0; overflow: auto; padding: 0 8px; }",
			".wb-tbl table { width: 100%; border-collapse: collapse; font-size: 12.5px; }",
			".wb-tbl th { position: sticky; top: 0; z-index: 1; background: var(--base); font-weight: 500; color: var(--ink3); text-align: left; font-size: 11.5px; padding: 7px 5px; border-bottom: .5px solid var(--b1); white-space: nowrap; }",
			".wb-tbl td { padding: 7px 5px; border-bottom: .5px solid var(--b1); white-space: nowrap; vertical-align: middle; line-height: 1.35; }",
			".wb-tbl tbody tr { cursor: pointer; } .wb-tbl tbody tr:hover td { background: var(--soft); }",
			".wb-tbl td .sub { color: var(--ink3); font-size: 11px; } .wb-tbl td.idx { color: var(--ink3); }",
			".wb-ell { max-width: 96px; overflow: hidden; text-overflow: ellipsis; } .wb-ell2 { max-width: 74px; overflow: hidden; text-overflow: ellipsis; } .wb-ell3 { max-width: 160px; overflow: hidden; text-overflow: ellipsis; }",
			".wb-cb { width: 13px; height: 13px; border: 1px solid var(--b2); border-radius: 3px; display: inline-block; vertical-align: middle; }",
			".wb-cls { display: inline-flex; align-items: center; gap: 5px; } .wb-cls::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--red); }",
			".wb-tag { color: var(--ink3); border: .5px solid var(--b2); border-radius: 4px; padding: 0 6px; font-size: 11.5px; } .wb-tag.on { color: var(--ink); }",
			".wb-over { color: var(--red); } .wb-emptyc { color: var(--ink3); }",
			".wb-state { display: inline-flex; align-items: center; gap: 5px; } .wb-state::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--ink3); }",
			".wb-state.s-open::before { background: var(--accent); } .wb-state.s-won::before { background: var(--green); } .wb-state.s-lost::before { background: var(--red); } .wb-state.s-new::before { background: var(--orange); }",
			".wb-pager { flex: none; display: flex; align-items: center; justify-content: flex-end; gap: 4px; padding: 8px 14px; border-top: .5px solid var(--b1); color: var(--ink2); font-size: 12px; flex-wrap: wrap; }",
			".wb-pager .p { min-width: 26px; height: 26px; border-radius: 7px; display: grid; place-items: center; } .wb-pager .p:hover { background: var(--soft); }",
			".wb-pager .p.on { background: var(--brand); color: var(--brand-ink); } .wb-pager .p:disabled { opacity: .35; }",
			".wb-pager input { width: 42px; height: 26px; border: .5px solid var(--b2); border-radius: 7px; text-align: center; background: transparent; }",
			".wb-pop { position: absolute; right: 0; top: 32px; z-index: 30; width: 260px; max-height: 340px; overflow: auto; background: var(--base); border: .5px solid var(--b2); border-radius: 10px;",
			"  padding: 10px 12px; box-shadow: 0 8px 24px rgba(0,0,0,.12); font-size: 12.5px; } .wb-pop h4 { margin: 4px 0 6px; font-size: 12px; color: var(--ink2); font-weight: 500; }",
			".wb-pop label { display: flex; align-items: center; gap: 8px; padding: 3px 0; } .wb-pop .row { display: flex; justify-content: space-between; padding: 3px 0; border-bottom: .5px solid var(--b1); }",
			".wb-group { padding: 6px 6px 2px; font-size: 12px; color: var(--ink2); font-weight: 600; position: sticky; top: 0; background: var(--base); }",
			/* 订单 */
			".wb-flow { flex: none; display: flex; gap: 6px; padding: 10px 14px; overflow-x: auto; border-bottom: .5px solid var(--b1); scrollbar-width: thin; }",
			".wb-flow > button { flex: none; display: flex; flex-direction: column; align-items: flex-start; gap: 1px; padding: 6px 10px; border-radius: 8px; background: var(--soft); min-width: 74px; text-align: left; position: relative; }",
			".wb-flow > button span { font-size: 11.5px; color: var(--ink2); white-space: nowrap; } .wb-flow > button b { font-size: 16px; font-weight: 500; }",
			".wb-flow > button.on { background: var(--brand); color: var(--brand-ink); } .wb-flow > button.on span { color: inherit; opacity: .8; }",
			".wb-flow > button.zero b { color: var(--ink3); } .wb-flow > button.on.zero b { color: inherit; }",
			".wb-cells { display: flex; gap: 2px; margin-top: 3px; } .wb-cells i { width: 8px; height: 4px; border-radius: 2px; background: var(--thumb); }",
			".wb-cells i.d { background: var(--green); } .wb-cells i.n { background: var(--accent); } .wb-cells i.l { background: var(--red); }",
			/* 详情 / 表单 */
			".wb-sheet { position: absolute; inset: 0; z-index: 20; background: var(--base); display: flex; flex-direction: column; border-radius: 22px; overflow: hidden; border: 1px solid var(--look-glass-line); }",
			".wb-sheet-h { flex: none; display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-bottom: .5px solid var(--b1); }",
			".wb-sheet-h .t { font-size: 14px; font-weight: 600; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".wb-sheet-b { flex: 1; min-height: 0; overflow: auto; padding: 14px 16px 24px; display: flex; flex-direction: column; gap: 14px; }",
			".wb-sec { display: flex; flex-direction: column; gap: 8px; } .wb-sec > .hd { display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; font-weight: 600; }",
			".wb-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 18px; }",
			"@container wbpane (max-width: 560px) { .wb-fields { grid-template-columns: 1fr; } }",
			".wb-fields > div { display: flex; gap: 10px; padding: 6px 0; border-bottom: .5px solid var(--b1); font-size: 12.5px; min-width: 0; }",
			".wb-fields > div > span { width: 92px; flex: none; color: var(--ink2); } .wb-fields > div > b { font-weight: 400; min-width: 0; overflow-wrap: anywhere; }",
			".wb-fields > div.wide { grid-column: 1 / -1; }",
			".wb-fields .wb-ell, .wb-fields .wb-ell2, .wb-fields .wb-ell3 { max-width: none; overflow: visible; white-space: normal; }",
			".wb-fields b > div { display: inline; } .wb-fields b > div + div { margin-left: 6px; } .wb-fields b .sub { font-size: inherit; color: var(--ink2); }",
			".wb-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 14px; } @container wbpane (max-width: 560px) { .wb-form { grid-template-columns: 1fr; } }",
			".wb-form label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--ink2); min-width: 0; } .wb-form label.wide { grid-column: 1 / -1; }",
			".wb-form input, .wb-form select, .wb-form textarea { border: .5px solid var(--b2); border-radius: 8px; height: 30px; padding: 0 9px; background: var(--base); font-size: 13px; outline: none; width: 100%; }",
			".wb-form textarea { height: 64px; padding: 6px 9px; resize: vertical; } .wb-form input:focus, .wb-form select:focus, .wb-form textarea:focus { border-color: var(--accent); }",
			".wb-acts { display: flex; flex-wrap: wrap; gap: 8px; }",
			".wb-notes { display: flex; flex-direction: column; gap: 0; } .wb-notes > div { padding: 8px 0; border-bottom: .5px solid var(--b1); font-size: 12.5px; }",
			".wb-notes small { display: block; color: var(--ink3); font-size: 11px; margin-bottom: 2px; }",
			".wb-steps { display: flex; flex-direction: column; } .wb-steps > div { display: flex; align-items: center; gap: 10px; padding: 7px 0; border-bottom: .5px solid var(--b1); font-size: 12.5px; }",
			".wb-steps .mk { width: 16px; height: 16px; border-radius: 50%; border: 1.5px solid var(--ink3); flex: none; }",
			".wb-steps .d .mk { background: var(--green); border-color: var(--green); } .wb-steps .n .mk { border-color: var(--accent); box-shadow: inset 0 0 0 3px var(--accent); }",
			".wb-steps .n { font-weight: 600; } .wb-steps .t { color: var(--ink2); } .wb-steps .due { margin-left: auto; color: var(--ink3); font-size: 11.5px; } .wb-steps .due.late { color: var(--red); }",
			".wb-photo { border-radius: 10px; overflow: hidden; background: var(--soft); max-height: 360px; display: grid; place-items: center; } .wb-photo img { max-width: 100%; max-height: 360px; display: block; }",
			/* 日历 */
			".wb-cal { padding: 10px 14px 16px; display: flex; flex-direction: column; gap: 8px; } .wb-calhd { display: flex; align-items: center; gap: 8px; }",
			".wb-calhd .m { font-size: 15px; font-weight: 600; min-width: 92px; text-align: center; }",
			".wb-calg { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); border-top: .5px solid var(--b1); border-left: .5px solid var(--b1); }",
			".wb-calg > .w { font-size: 11.5px; color: var(--ink3); padding: 5px 6px; border-right: .5px solid var(--b1); border-bottom: .5px solid var(--b1); }",
			".wb-calg > .c { min-height: 86px; padding: 4px; border-right: .5px solid var(--b1); border-bottom: .5px solid var(--b1); display: flex; flex-direction: column; gap: 2px; min-width: 0; }",
			".wb-calg > .c.o { background: color-mix(in srgb, var(--soft) 50%, transparent); } .wb-calg > .c.o .n { color: var(--ink3); }",
			".wb-calg .n { font-size: 11.5px; color: var(--ink2); } .wb-calg .c.td .n { color: #fff; background: var(--accent); border-radius: 9px; padding: 0 5px; align-self: flex-start; }",
			".wb-ev { font-size: 11px; line-height: 1.3; border-radius: 4px; padding: 1px 4px; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; width: 100%;",
			"  background: color-mix(in srgb, var(--green) 14%, transparent); color: var(--ink); } .wb-ev.opp { background: color-mix(in srgb, var(--orange) 16%, transparent); }",
			".wb-ev.past { background: var(--soft); color: var(--ink2); } .wb-ev.lost { text-decoration: line-through; color: var(--ink3); background: var(--soft); }",
			".wb-legend { display: flex; gap: 12px; font-size: 11.5px; color: var(--ink2); align-items: center; }",
			/* 仓库 */
			".wb-store { flex: 1; min-height: 0; display: flex; }",
			".wb-tree { width: 188px; flex: none; border-right: .5px solid var(--b1); padding: 8px 6px; overflow: auto; display: flex; flex-direction: column; gap: 1px; }",
			".wb-tree > button { display: flex; justify-content: space-between; gap: 6px; padding: 4px 8px; border-radius: 7px; color: var(--ink2); font-size: 12.5px; text-align: left; white-space: nowrap; }",
			".wb-tree > button:hover { background: var(--soft); } .wb-tree > button.on { background: var(--soft); color: var(--ink); font-weight: 600; } .wb-tree .wb-num { color: var(--ink3); font-size: 11px; }",
			".wb-treepick { display: none; } @container wbpane (max-width: 1000px) { .wb-tree { display: none; } .wb-treepick { display: inline-flex; } }",
			".wb-igrid { padding: 12px 14px 18px; display: grid; grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); gap: 12px 10px; }",
			/* 案例 */
			".wb-cwrap { flex: 1; min-height: 0; display: flex; } .wb-cmain { flex: 1; min-width: 0; display: flex; flex-direction: column; }",
			".wb-ctool { flex: none; display: flex; align-items: center; gap: 8px; padding: 10px 16px 6px; } .wb-ctool .wb-search { flex: 0 1 280px; }",
			".wb-ctool .cnt { margin-left: auto; display: flex; gap: 12px; font-size: 12.5px; color: var(--ink2); white-space: nowrap; } .wb-ctool .cnt b { color: var(--ink); font-weight: 500; }",
			".wb-ctool .cnt button.on { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }",
			".wb-facets { flex: none; display: flex; flex-direction: column; gap: 6px; padding: 4px 16px 10px; border-bottom: .5px solid var(--b1); position: relative; z-index: 4; }",
			".wb-facet { display: flex; align-items: center; gap: 6px; flex-wrap: nowrap; position: relative; min-width: 0; } .wb-facet .k { width: 56px; flex: none; color: var(--ink2); font-size: 12px; }",
			".wb-facet > .wb-chip, .wb-facet > .wb-dd { flex: none; } .wb-facet > .wb-dd { margin-left: auto; } .wb-facet .wb-dd .wb-menu { max-height: 320px; overflow: auto; }",
			".wb-facet .meas { position: absolute; left: 0; top: 0; height: 0; overflow: hidden; visibility: hidden; pointer-events: none; display: flex; gap: 6px; white-space: nowrap; } .wb-facet .meas > * { flex: none; }",
			".wb-facetopt { display: inline-flex; align-items: center; gap: 6px; } .wb-facetopt.on { font-weight: 600; } .wb-facetopt.on::after { content: '✓'; margin-left: 4px; }",
			".wb-facet .mo { color: var(--ink2); font-size: 12px; } .wb-facet .mo.on { color: var(--ink); } .wb-sw { width: 9px; height: 9px; border-radius: 50%; display: inline-block; border: .5px solid rgba(0,0,0,.12); }",
			".wb-cgrid { padding: 12px 16px 20px; display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 14px 12px; }",
			".wb-case { text-align: left; min-width: 0; } .wb-case .ph { aspect-ratio: 4 / 3; border-radius: 10px; overflow: hidden; background: var(--soft); display: grid; place-items: center; color: var(--ink3); }",
			".wb-case img { width: 100%; height: 100%; object-fit: cover; display: block; } .wb-case .t { display: flex; align-items: center; gap: 6px; margin-top: 7px; }",
			".wb-case .t b { font-weight: 500; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .wb-case .t span { margin-left: auto; display: flex; gap: 4px; color: var(--ink3); }",
			".wb-case .t span .on { color: var(--red); } .wb-case .s { font-size: 11.5px; color: var(--ink3); }",
			".wb-crail { width: 58px; flex: none; border-left: .5px solid var(--b1); display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 0; }",
			".wb-crail > button { width: 48px; padding: 7px 0; border-radius: 8px; display: flex; flex-direction: column; align-items: center; gap: 3px; font-size: 11px; color: var(--ink2); position: relative; }",
			".wb-crail > button:hover, .wb-crail > button.on { background: var(--soft); color: var(--ink); }",
			".wb-lock { margin: 40px auto; max-width: 420px; padding: 28px 24px; border-radius: 12px; border: .5px solid var(--b1); text-align: center; display: flex; flex-direction: column; gap: 10px; align-items: center; }",
			".wb-lock .wb-i { width: 28px; height: 28px; color: var(--ink3); } .wb-lock b { font-size: 15px; } .wb-lock p { margin: 0; color: var(--ink2); font-size: 12.5px; line-height: 1.7; }",
			".wb-bars { display: flex; align-items: flex-end; gap: 3px; height: 80px; padding-top: 6px; } .wb-bars > div { flex: 1; background: var(--accent); border-radius: 3px 3px 0 0; min-height: 2px; opacity: .75; position: relative; }",
			".wb-bars > div:hover { opacity: 1; }",
			".wb-stat4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; } .wb-stat4 > div { background: var(--soft); border-radius: 8px; padding: 10px 12px; }",
			".wb-stat4 span { display: block; font-size: 12px; color: var(--ink2); } .wb-stat4 b { font-size: 20px; font-weight: 500; }",
			".wb-mini { width: 100%; border-collapse: collapse; font-size: 12.5px; } .wb-mini td, .wb-mini th { padding: 5px 4px; border-bottom: .5px solid var(--b1); text-align: left; font-weight: 400; }",
			".wb-mini th { color: var(--ink3); font-size: 11.5px; } .wb-mini td.n, .wb-mini th.n { text-align: right; font-variant-numeric: tabular-nums; }"
		].join("\n");
		function wbStyle() {
			if (document.getElementById("company-workbench-v1")) return;
			const st = document.createElement("style");
			st.id = "company-workbench-v1";
			st.textContent = WB_CSS;
			document.head.appendChild(st);
		}
		// company-library-v2 (BIGDAY B2 / B3, 2026-12-04: 「切到素材库白屏」「显示这台电脑连不上公司的服务器」): a release restarts the
		// server desk (and the hub the Mac's relay goes through) for about a minute; meanwhile a page's call gets no answer or
		// the relay's plain-text 「连不上公司服务器（ECONNRESET）」, never the route. Such a call is tried again (1.5 s, 3 s, 6 s)
		// and then reported as transient, so a page keeps what it shows and reconnects instead of emptying itself.
		function deskPost(url, hdr, route, body, tries) {
			const n = tries || 0;
			const again = function (fail) {
				if (n >= 3) return fail;
				return new Promise(function (r) { setTimeout(r, 1500 * Math.pow(2, n)); }).then(function () { return deskPost(url, hdr, route, body, n + 1); });
			};
			return fetch(url, {
				method: "POST",
				credentials: "same-origin",
				headers: Object.assign({ "Accept": "application/json", "Content-Type": "application/json" }, hdr),
				body: JSON.stringify({ route: "/" + route, body: body || {} })
			}).then(function (res) {
				return res.text().then(function (t) {
					let j = null;
					try { j = JSON.parse(t); } catch (err) { j = null; }
					if (j && typeof j === "object") { j.httpStatus = res.status; return j; }
					return again({ ok: false, transient: true, httpStatus: res.status, error: "TDH 工作台正在重启或重连（发新版时会这样，一般一分钟内好），会自动再试。" });
				});
			}, function () { return again({ ok: false, transient: true, httpStatus: 0, error: "连不上本机的 TDH 工作台，正在重连…" }); });
		}
		function wbCall(route, body) {
			return deskPost("/company/workbench/call", { "X-TDH-Workbench": "1" }, route, body).then(function (j) {
				j = j || { ok: false, error: "没有回答" };
				if (j.error === "bad-token") j.error = "TDH 的登录过期了，请重新打开 TDH。";
				if (j.error === "header") j.error = "这个页面不能打开工作台。";
				return j;
			});
		}
		// ver (the record's modified time): a picture changed since shows at once, not the copy the browser kept for a day
		function wbImg(kind, name, size, ver) { return "/company/workbench/img?k=" + kind + "&n=" + encodeURIComponent(name) + "&s=" + (size === "f" ? "f" : "t") + (ver ? "&v=" + String(ver).replace(/\D/g, "").slice(-14) : ""); }
		const WB_ICONS = {
			lock: "M6 10.5h12v9H6z|M9 10.5V8a3 3 0 0 1 6 0v2.5", down: "M7 10l5 5 5-5", left: "M14.5 6l-6 6 6 6", right: "M9.5 6l6 6-6 6",
			gear: "M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4L18 18M6 18l1.6-1.6M16.4 7.6L18 6|C12 12 3",
			search: "M20 20l-4.5-4.5|C11 11 6", filter: "M4 6h16l-6 7v5l-4 2v-7z", plus: "M12 5v14M5 12h14", chart: "M5 19V9M10 19V5M15 19v-7M20 19H4",
			exp: "M12 4v11M8 11l4 4 4-4M5 19h14", link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1|M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
			eye: "M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z|C12 12 2.5", heart: "M12 19s-7-4.3-7-9.2A3.8 3.8 0 0 1 12 7a3.8 3.8 0 0 1 7 2.8C19 14.7 12 19 12 19z",
			folder: "M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z", upload: "M12 15V5M8 9l4-4 4 4|M5 15v4h14v-4",
			stack: "M12 4l8 4-8 4-8-4z|M4 12l8 4 8-4M4 16l8 4 8-4", sort: "M8 5v14M5 8l3-3 3 3M16 19V5M13 16l3 3 3-3", msg: "M5 6h14v10H10l-4 3v-3H5z",
			tiles: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z", star: "M12 4l2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7L9.6 9z",
			cal: "M4 5.5h16v14H4z|M4 10h16M8.5 3.5v4M15.5 3.5v4", expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", close: "M6 6l12 12M18 6L6 18",
			box: "M4 7.5l8-4 8 4v9l-8 4-8-4z|M4 7.5l8 4 8-4M12 11.5v9", doc: "M6 3.5h8l4 4v13H6z|M14 3.5v4h4M9 12h6M9 15.5h6", people: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19c.6-3 2.8-5 5.5-5s4.9 2 5.5 5|M16 6a3 3 0 0 1 0 5.6M17.5 14.2c1.6.6 2.7 2.4 3 4.8",
			bell: "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"
		};
		function wbI(name, size, cls) {
			const parts = String(WB_ICONS[name] || "").split("|");
			return React.createElement("svg", { className: "wb-i" + (cls ? " " + cls : ""), viewBox: "0 0 24 24", "aria-hidden": true, style: size ? { width: size, height: size } : undefined },
				parts.map(function (d, i) {
					if (d.charAt(0) === "C") {
						const n = d.slice(1).trim().split(/\s+/).map(Number);
						return React.createElement("circle", { key: i, cx: n[0], cy: n[1], r: n[2] });
					}
					return React.createElement("path", { key: i, d: d });
				}));
		}
		const wbCfg = { cfg: null, err: "", code: "", at: 0, busy: null };
		const wbWatch = new Set();
		function wbLoadCfg(force) {
			if (wbCfg.busy) return wbCfg.busy;
			if (!force && wbCfg.cfg && Date.now() - wbCfg.at < 10 * 60 * 1000) return Promise.resolve(wbCfg.cfg);
			wbCfg.busy = wbCall("config", {}).then(function (j) {
				wbCfg.busy = null;
				wbCfg.at = Date.now();
				if (j.ok) { wbCfg.cfg = j; wbCfg.err = ""; wbCfg.code = ""; try { localStorage.setItem("wb-tab-labels", JSON.stringify({ tab: j.tab || "", cases: j.cases_tab || "" })); } catch (err) {} }
				else { wbCfg.err = j.error || "工作台没有回答。"; wbCfg.code = j.code || ""; }
				wbWatch.forEach(function (fn) { fn(); });
				return wbCfg.cfg;
			});
			return wbCfg.busy;
		}
		function useWbCfg() {
			const hook = React.useState(0);
			React.useEffect(function () {
				wbStyle();
				const fn = function () { hook[1](function (n) { return n + 1; }); };
				wbWatch.add(fn);
				wbLoadCfg(false);
				return function () { wbWatch.delete(fn); };
			}, []);
			return wbCfg;
		}
		function wbTabLabel(which) {
			try {
				const j = JSON.parse(localStorage.getItem("wb-tab-labels") || "{}");
				if (j[which]) return String(j[which]);
			} catch (err) {}
			return which === "cases" ? "案例" : "ERP";
		}
		function wbKeep(key, init) {
			const hook = React.useState(function () { try { const v = localStorage.getItem("wb-" + key); return v == null ? init : JSON.parse(v); } catch (err) { return init; } });
			const set = function (v) { hook[1](v); try { localStorage.setItem("wb-" + key, JSON.stringify(v)); } catch (err) {} };
			return [hook[0], set];
		}
		const WB_LUNAR_DAYS = ["初一", "初二", "初三", "初四", "初五", "初六", "初七", "初八", "初九", "初十", "十一", "十二", "十三", "十四", "十五", "十六", "十七", "十八", "十九", "二十",
			"廿一", "廿二", "廿三", "廿四", "廿五", "廿六", "廿七", "廿八", "廿九", "三十"];
		function wbLunar(d) {
			try {
				const parts = new Intl.DateTimeFormat("zh-CN-u-ca-chinese", { month: "long", day: "numeric" }).formatToParts(d);
				const m = (parts.find(function (p) { return p.type === "month"; }) || {}).value || "";
				const n = parseInt((parts.find(function (p) { return p.type === "day"; }) || {}).value || "", 10);
				return m && n ? "农历" + m + (WB_LUNAR_DAYS[n - 1] || "") : "";
			} catch (err) { return ""; }
		}
		function wbL(cfg, key, dflt) { return ((cfg && cfg.labels) || {})[key] || dflt || key.split(".").pop(); }
		function wbDT(s) {
			const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(s || ""));
			return m ? { d: m[1] + "/" + m[2] + "/" + m[3], t: m[4] ? m[4] + ":" + m[5] : "" } : null;
		}
		function wbIsPast(s) { const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?/.exec(String(s || "")); return !!m && new Date(m[1] + "T" + (m[2] || "00:00")) < new Date(); }
		function wbStateCls(cfg, kind, st) {
			const s = (cfg && cfg[kind + "_states"]) || {};
			if (st === s.won || st === s.converted) return "s-won";
			if (st === s.lost || st === s.review) return "s-lost";
			if (st === s["new"]) return "s-new";
			return (s.open || []).indexOf(st) >= 0 ? "s-open" : "";
		}
		function wbToast(text) { try { csToast(text); } catch (err) {} }
		function WbEmpty(props) {
			return React.createElement("div", { className: "wb-empty" }, wbI(props.icon || "box"), React.createElement("b", null, props.title),
				props.note ? React.createElement("small", null, props.note) : null, props.children || null);
		}
		function WbSheet(props) {
			return React.createElement("div", { className: "wb-sheet", role: "dialog", "aria-label": props.title },
				React.createElement("div", { className: "wb-sheet-h" },
					React.createElement("button", { type: "button", className: "wb-ibtn", "aria-label": "返回", onClick: props.close }, wbI("left")),
					React.createElement("span", { className: "t" }, props.title), props.tools || null),
				React.createElement("div", { className: "wb-sheet-b" }, props.children));
		}
		function WbPager(props) {
			const pages = Math.max(1, Math.ceil((props.total || 0) / (props.size || 15)));
			const p = props.page || 1;
			const nums = [];
			const add = function (n) { if (nums.indexOf(n) < 0 && n >= 1 && n <= pages) nums.push(n); };
			add(1); for (let i = p - 1; i <= p + 1; i++) add(i); add(pages);
			nums.sort(function (a, b) { return a - b; });
			const out = [];
			nums.forEach(function (n, i) {
				if (i && n - nums[i - 1] > 1) out.push(React.createElement("span", { key: "g" + n, className: "p" }, "…"));
				out.push(React.createElement("button", { key: n, type: "button", className: "p wb-num" + (n === p ? " on" : ""), onClick: function () { props.go(n); } }, String(n)));
			});
			return React.createElement("div", { className: "wb-pager" },
				"共 ", React.createElement("span", { className: "wb-num" }, String(props.total || 0)), " 条",
				props.sizes ? React.createElement("select", { className: "wb-sel", style: { margin: "0 6px" }, value: props.size, onChange: function (e) { props.resize(Number(e.target.value)); } },
					props.sizes.map(function (s) { return React.createElement("option", { key: s, value: s }, s + " 条/页"); })) : null,
				React.createElement("button", { type: "button", className: "p", disabled: p <= 1, "aria-label": "上一页", onClick: function () { props.go(p - 1); } }, wbI("left", 13)),
				out,
				React.createElement("button", { type: "button", className: "p", disabled: p >= pages, "aria-label": "下一页", onClick: function () { props.go(p + 1); } }, wbI("right", 13)),
				" 前往 ", React.createElement("input", { className: "wb-num", defaultValue: p, key: p, onKeyDown: function (e) { if (e.key === "Enter") { const n = parseInt(e.target.value, 10); if (n >= 1 && n <= pages) props.go(n); } } }), " 页");
		}

		const WB_CSS2 = [
			".wb-dotc { width: 6px; height: 6px; border-radius: 50%; display: inline-block; flex: none; margin-right: 6px; background: var(--ink3); }",
			".wb-dotc.blue { background: var(--accent); } .wb-dotc.red { background: var(--red); } .wb-dotc.orange { background: var(--orange); } .wb-dotc.green { background: var(--green); }",
			".wb-presets > button { padding-left: 8px; } .wb-presets > button > span:first-child { display: inline-flex; align-items: center; overflow: hidden; text-overflow: ellipsis; }",
			".wb-presets .foot { margin-top: 6px; padding: 6px 8px; font-size: 12px; color: var(--ink2); border-top: .5px solid var(--b1); display: flex; align-items: center; gap: 5px; }",
			".wb-pending button { color: var(--orange); } .wb-pending button .wb-num { color: var(--orange); }",
			".wb-dd { position: relative; display: inline-flex; } .wb-dd .wb-menu { top: 32px; right: 0; }",
			".wb-board { flex: 1; min-height: 0; display: flex; gap: 10px; overflow-x: auto; padding: 10px 14px 14px; }",
			".wb-bcol { width: 240px; flex: none; display: flex; flex-direction: column; min-height: 0; background: var(--soft); border-radius: 10px; }",
			".wb-bcol .hd { flex: none; display: flex; align-items: center; gap: 6px; padding: 8px 10px; border-radius: 10px 10px 0 0; color: #fff; font-size: 12.5px; font-weight: 600; }",
			".wb-bcol .hd i { font-style: normal; background: rgba(255,255,255,.25); border-radius: 8px; padding: 0 6px; font-size: 11px; font-weight: 500; }",
			".wb-bcol .bd { flex: 1; min-height: 0; overflow: auto; padding: 8px; display: flex; flex-direction: column; gap: 8px; }",
			".wb-card { background: var(--base); border-radius: 8px; padding: 8px 10px; text-align: left; font-size: 12px; color: var(--ink2); display: flex; flex-direction: column; gap: 2px; box-shadow: 0 0 0 .5px var(--b1); }",
			".wb-card:hover { box-shadow: 0 0 0 .5px var(--b2), 0 2px 8px rgba(0,0,0,.06); } .wb-card .t { display: flex; gap: 6px; align-items: center; color: var(--ink); font-size: 12.5px; font-weight: 500; }",
			".wb-card .t b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }",
			".wb-pill { font-size: 11px; padding: 0 6px; border-radius: 4px; background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--accent); white-space: nowrap; }",
			".wb-pill.red { background: var(--red); color: #fff; } .wb-pill.grey { background: var(--soft); color: var(--ink2); }",
			".wb-bempty { color: var(--ink3); font-size: 12px; text-align: center; padding: 24px 0; }",
			".wb-infobar { display: flex; flex-wrap: wrap; gap: 4px 0; align-items: center; padding: 8px 12px; border-radius: 8px; background: color-mix(in srgb, var(--accent) 7%, transparent); font-size: 12.5px; }",
			".wb-infobar > span + span::before { content: '|'; color: var(--ink3); margin: 0 8px; } .wb-infobar .blue { color: var(--accent); } .wb-infobar .orange { color: var(--orange); } .wb-infobar .red { color: var(--red); }",
			".wb-headcard { background: var(--soft); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }",
			".wb-headcard .nm { font-size: 17px; font-weight: 600; } .wb-headcard .nm.na { color: var(--ink3); font-weight: 500; }",
			".wb-headcard .ln { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; font-size: 12px; color: var(--ink2); }",
			".wb-ptabs { display: flex; gap: 16px; border-bottom: .5px solid var(--b1); } .wb-ptabs > button { padding: 6px 0; font-size: 12.5px; color: var(--ink2); position: relative; }",
			".wb-ptabs > button.on { color: var(--ink); font-weight: 600; } .wb-ptabs > button.on::after { content: ''; position: absolute; left: 0; right: 0; bottom: -.5px; height: 2px; background: var(--ink); border-radius: 2px; }",
			".wb-tl { display: flex; flex-direction: column; } .wb-tl > div { display: flex; gap: 10px; padding: 10px 0; border-bottom: .5px solid var(--b1); }",
			".wb-tl .av { width: 28px; height: 28px; border-radius: 50%; background: var(--thumb); display: grid; place-items: center; font-size: 12px; font-weight: 600; flex: none; }",
			".wb-tl .bx { flex: 1; min-width: 0; } .wb-tl .who { font-size: 12px; color: var(--ink2); display: flex; gap: 8px; align-items: center; } .wb-tl .who b { color: var(--ink); font-weight: 500; }",
			".wb-tl .tx { margin-top: 4px; padding: 8px 10px; background: var(--soft); border-radius: 8px; font-size: 12.5px; white-space: pre-wrap; overflow-wrap: anywhere; }",
			".wb-types { display: flex; flex-wrap: wrap; gap: 5px; } .wb-types > button { border: .5px solid var(--b2); border-radius: 999px; padding: 2px 9px; font-size: 11.5px; color: var(--ink2); }",
			".wb-types > button.on { border-color: var(--accent); color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent); }",
			".wb-plan { border: .5px solid var(--b1); border-radius: 8px; padding: 10px 12px; font-size: 12.5px; display: flex; flex-direction: column; gap: 3px; }",
			".wb-plan small { color: var(--ink3); } .wb-plan.late { border-color: color-mix(in srgb, var(--red) 40%, transparent); }",
			".wb-money { border-radius: 10px; padding: 12px 14px; background: linear-gradient(135deg, color-mix(in srgb, var(--orange) 16%, transparent), color-mix(in srgb, var(--orange) 5%, transparent)); display: flex; flex-direction: column; gap: 8px; }",
			".wb-money .big { font-size: 22px; font-weight: 500; } .wb-money .row3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; font-size: 12px; color: var(--ink2); } .wb-money .row3 b { display: block; color: var(--ink); font-size: 14px; font-weight: 500; }",
			".wb-quick { display: flex; flex-wrap: wrap; gap: 4px 12px; padding: 8px 14px; font-size: 12.5px; color: var(--ink2); border-bottom: .5px solid var(--b1); }",
			".wb-quick > button { color: var(--ink2); } .wb-quick > button.on { color: var(--accent); font-weight: 600; } .wb-quick > button b { font-weight: 500; margin-left: 2px; color: var(--ink3); } .wb-quick > button.on b { color: inherit; }",
			".wb-quick .lead { color: var(--ink); font-weight: 600; }",
			".wb-gcard .ph { position: relative; } .wb-gcard .ov { position: absolute; left: 6px; right: 6px; bottom: 6px; display: flex; gap: 4px; flex-wrap: wrap; }",
			".wb-gcard .ov span { font-size: 10.5px; padding: 1px 6px; border-radius: 4px; background: rgba(0,0,0,.55); color: #fff; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".wb-gcard .t { font-weight: 500; }",
			".wb-cards4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; padding: 10px 14px 0; } @container wbpane (max-width: 820px) { .wb-cards4 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }",
			".wb-cards4 > div { border-radius: 10px; padding: 10px 12px; background: var(--soft); font-size: 12px; color: var(--ink2); display: flex; flex-direction: column; gap: 4px; min-width: 0; }",
			".wb-cards4 > div b { color: var(--ink); font-size: 13px; } .wb-cards4 .red { color: var(--red); font-weight: 600; }",
			".wb-cards4 > div:first-child { background: color-mix(in srgb, var(--accent) 9%, transparent); }",
			".wb-calg2 { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); border-top: .5px solid var(--b1); border-left: .5px solid var(--b1); }",
			".wb-calg2 > .w { font-size: 11.5px; color: var(--ink3); padding: 5px 6px; border-right: .5px solid var(--b1); border-bottom: .5px solid var(--b1); }",
			".wb-calg2 > button { min-height: 70px; padding: 4px 5px; border-right: .5px solid var(--b1); border-bottom: .5px solid var(--b1); display: flex; flex-direction: column; gap: 1px; text-align: left; min-width: 0; }",
			".wb-calg2 > button:hover { background: var(--soft); } .wb-calg2 > button.o { color: var(--ink3); } .wb-calg2 > button.sel { box-shadow: inset 0 0 0 1.5px var(--accent); }",
			".wb-calg2 .n { font-size: 12px; } .wb-calg2 .n small { color: var(--ink3); margin-left: 4px; font-size: 10.5px; } .wb-calg2 .td .n b { color: #fff; background: var(--accent); border-radius: 9px; padding: 0 5px; font-weight: 500; }",
			".wb-calg2 .k { font-size: 11px; color: var(--ink2); display: flex; align-items: center; white-space: nowrap; overflow: hidden; } .wb-calg2 .k .wb-dotc { width: 5px; height: 5px; margin-right: 4px; }",
			".wb-layers { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; font-size: 12px; color: var(--ink2); } .wb-layers label { display: inline-flex; align-items: center; gap: 4px; }",
			".wb-dayd { border-top: .5px solid var(--b1); padding-top: 10px; display: flex; flex-direction: column; gap: 8px; } .wb-dayd .hd { font-size: 16px; font-weight: 600; } .wb-dayd .hd small { color: var(--ink2); font-weight: 400; font-size: 12px; margin-left: 4px; }",
			".wb-dayd .grp { font-size: 12px; color: var(--ink2); display: flex; align-items: center; margin-top: 4px; }",
			".wb-dayd .it { background: var(--soft); border-radius: 8px; padding: 7px 10px; font-size: 12.5px; text-align: left; display: flex; flex-direction: column; gap: 1px; } .wb-dayd .it small { color: var(--ink2); }",
			".wb-veil { position: relative; flex: 1; min-height: 0; overflow: hidden; } .wb-veil > .under { opacity: .35; filter: grayscale(1); pointer-events: none; padding: 14px 16px; display: flex; flex-direction: column; gap: 14px; }",
			".wb-veil > .over { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; color: var(--accent); text-align: center; padding: 20px; }",
			".wb-veil .lockc { width: 84px; height: 84px; border-radius: 50%; background: var(--accent); color: #fff; display: grid; place-items: center; } .wb-veil .lockc .wb-i { width: 34px; height: 34px; color: #fff; }",
			".wb-veil .over b { font-size: 15px; } .wb-veil .over small { color: var(--ink2); max-width: 380px; line-height: 1.7; font-size: 12.5px; }",
			".wb-secs { display: flex; flex-direction: column; gap: 6px; } .wb-secs .ttl { font-size: 13px; font-weight: 600; border-left: 3px solid var(--accent); padding-left: 8px; }",
			".wb-secs .row { display: flex; gap: 8px; flex-wrap: wrap; } .wb-secs .row > div { flex: 1; min-width: 150px; border: .5px solid var(--b1); border-radius: 8px; padding: 10px; font-size: 12px; color: var(--ink2); }",
			".wb-secs .row > div b { display: block; color: var(--ink); font-size: 13px; margin-bottom: 4px; }",
			".wb-feat { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; } @container wbpane (max-width: 620px) { .wb-feat { grid-template-columns: 1fr; } }",
			".wb-feat > div { border: .5px solid var(--b1); border-radius: 10px; padding: 12px; font-size: 12px; color: var(--ink2); display: flex; flex-direction: column; gap: 6px; } .wb-feat b { color: var(--ink); font-size: 13px; }",
			".wb-split { flex: 1; min-height: 0; display: flex; } .wb-split > .l { width: 168px; flex: none; border-right: .5px solid var(--b1); padding: 8px 6px; display: flex; flex-direction: column; gap: 1px; overflow: auto; }",
			".wb-split > .l > button { text-align: left; padding: 6px 8px; border-radius: 7px; font-size: 12.5px; color: var(--ink2); } .wb-split > .l > button.on { background: var(--soft); color: var(--ink); font-weight: 600; }",
			".wb-split > .r { flex: 1; min-width: 0; display: flex; flex-direction: column; }",
			".wb-drawer-kpi { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; } .wb-drawer-kpi > div { background: var(--soft); border-radius: 8px; padding: 10px 12px; }",
			".wb-drawer-kpi span { display: block; font-size: 12px; color: var(--ink2); } .wb-drawer-kpi b { font-size: 20px; font-weight: 500; }",
			".wb-mini td.dim { color: var(--ink2); vertical-align: top; width: 84px; }",
			// company-workbench-store-v2: 仓库管理 at 760 (one thing a row; one bar for the mode, 新增物品 and ⋯; one line instead of 4 cards).
			".wb-storebar { flex: none; display: flex; align-items: center; gap: 8px; padding: 8px 14px; border-bottom: .5px solid var(--b1); position: relative; z-index: 6; }",
			".wb-storebar .end { margin-left: auto; display: flex; align-items: center; gap: 6px; } .wb-more { padding: 5px 9px; letter-spacing: 1px; }",
			".wb-storeline { flex: none; padding: 7px 14px; font-size: 12px; color: var(--ink3); border-bottom: .5px solid var(--b1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .wb-storeline b { color: var(--ink2); font-weight: 500; }",
			".wb-stabs .wb-dd { align-self: center; } .wb-stabmore { color: var(--ink2); font-size: 13px; white-space: nowrap; padding: 0; } .wb-stabmore.on { color: var(--ink); font-weight: 600; }",
			".wb-irows { padding: 0 8px 14px; display: flex; flex-direction: column; }",
			".wb-irow { display: grid; grid-template-columns: 52px minmax(0, 1fr) 72px 80px; align-items: center; gap: 12px; padding: 6px; border-bottom: .5px solid var(--b1); border-radius: 0; }",
			".wb-irow:not(.hd):hover { background: var(--soft); border-radius: 10px; border-bottom-color: transparent; }",
			".wb-irow.hd { padding-top: 8px; padding-bottom: 6px; font-size: 11.5px; color: var(--ink3); position: sticky; top: 0; z-index: 1; background: var(--base); }",
			".wb-irow .ph { width: 52px; height: 52px; border-radius: 9px; overflow: hidden; background: var(--soft); display: grid; place-items: center; color: var(--ink3); cursor: zoom-in; padding: 0; }",
			".wb-irow .ph:disabled { cursor: default; } .wb-irow .ph img { width: 100%; height: 100%; object-fit: cover; display: block; }",
			".wb-irow .tx { text-align: left; min-width: 0; display: flex; flex-direction: column; gap: 3px; padding: 0; }",
			".wb-irow .tx b { font-weight: 500; font-size: 13px; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: flex; align-items: center; gap: 5px; }",
			".wb-irow .tx span { font-size: 11.5px; color: var(--ink3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
			".wb-irow .pin { font-style: normal; font-size: 10.5px; font-weight: 600; padding: 0 5px; border-radius: 4px; background: var(--red); color: #fff; flex: none; }",
			".wb-irow .q, .wb-irow .p { text-align: right; font-size: 13px; color: var(--ink); white-space: nowrap; } .wb-irow .p.none { color: var(--ink3); } .wb-irow small { font-size: 11px; color: var(--ink3); margin-left: 2px; }",
			".wb-gcard > button { display: block; width: 100%; text-align: left; padding: 0; } .wb-gcard > .ph { cursor: zoom-in; } .wb-gcard > .tx { margin-top: 0; }",
			"button.wb-photo { width: 100%; padding: 0; cursor: zoom-in; } .wb-case button.ph { padding: 0; cursor: zoom-in; }",
			// company-workbench-cases-v4: the detail's pictures, rows of one height, each at its proportions (fitted, never cut)
			".wb-jrows { display: flex; flex-direction: column; gap: 6px; width: 100%; } .wb-jrow { display: flex; flex: none; }",
			".wb-jpic { flex: none; padding: 0; border-radius: 8px; overflow: hidden; background: var(--soft); cursor: zoom-in; }",
			".wb-jpic img { width: 100%; height: 100%; object-fit: contain; display: block; }",
			// company-workbench-crm-v1: 客户跟进 (a row a customer, its step), 按人统计, a photo picked with a new thing
			".wb-crm td .sub { font-size: 11.5px; color: var(--ink3); margin-top: 2px; } .wb-crm td { vertical-align: top; }",
			".wb-crm-st { display: inline-flex; flex-direction: column; gap: 4px; white-space: nowrap; } .wb-crm-st .dots { display: inline-flex; gap: 3px; }",
			".wb-crm-st .dots i { width: 13px; height: 4px; border-radius: 2px; background: var(--b2); } .wb-crm-st .dots i.d { background: color-mix(in srgb, var(--accent) 55%, transparent); } .wb-crm-st .dots i.n { background: var(--accent); }",
			".wb-crm-st b { font-weight: 500; font-size: 12.5px; } .wb-crm-st b.won { color: var(--green); } .wb-crm-st b.new { color: var(--red); }",
			".wb-crm-lost { display: inline-flex; flex-direction: column; gap: 2px; color: var(--red); } .wb-crm-lost b { font-weight: 500; font-size: 12.5px; } .wb-crm-lost small { color: var(--ink2); font-size: 11.5px; max-width: 160px; white-space: normal; }",
			".wb-pending button.on { text-decoration: underline; font-weight: 600; }",
			".wb-link { border: 0; background: none; padding: 0; color: var(--accent); font: inherit; font-size: 12.5px; cursor: pointer; }",
			".wb-team-sum { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 18px; padding: 10px 16px; font-size: 12.5px; color: var(--ink2); border-bottom: .5px solid var(--b1); }",
			".wb-team-sum b { color: var(--ink); font-size: 15px; font-weight: 600; margin-left: 2px; } .wb-team-sum .wb-muted { flex-basis: 100%; font-size: 12px; }",
			".wb-team td { white-space: nowrap; } .wb-team tr.on > td { background: var(--soft); } .wb-team td .sub { font-size: 11px; color: var(--ink3); }",
			".wb-team-bar { display: inline-flex; width: 120px; height: 8px; border-radius: 4px; background: var(--soft); overflow: hidden; vertical-align: middle; }",
			".wb-team-bar i { height: 100%; } .wb-team-bar i.c { background: var(--accent); } .wb-team-bar i.o { background: var(--green); }",
			".wb-team-sub > td { background: var(--soft); padding: 10px 14px !important; cursor: default; } .wb-team-sub .cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; white-space: normal; }",
			".wb-team-sub .hd { display: flex; align-items: center; gap: 8px; justify-content: space-between; font-weight: 600; font-size: 12.5px; margin-bottom: 6px; }",
			".wb-team-sub .it { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 8px; width: 100%; text-align: left; padding: 5px 6px; border-radius: 7px; font-size: 12.5px; }",
			".wb-team-sub .it:hover { background: var(--base); } .wb-team-sub .it .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .wb-team-sub .it .st { color: var(--ink2); } .wb-team-sub .it .dt { color: var(--ink3); }",
			".wb-photo-pick { display: flex; align-items: center; gap: 12px; padding: 10px; border: .5px dashed var(--b2); border-radius: 12px; cursor: pointer; }",
			".wb-photo-pick img, .wb-photo-pick .ph { width: 88px; height: 66px; border-radius: 8px; object-fit: cover; flex: none; }",
			".wb-photo-pick .ph { display: grid; place-items: center; align-content: center; gap: 4px; background: var(--soft); color: var(--ink2); font-size: 11.5px; }",
			".wb-photo-pick .tx { display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: var(--ink2); min-width: 0; } .wb-photo-pick .tx b { color: var(--ink); font-size: 13px; }",
			// company-workbench-hotels-v1: the halls' small table in the form, photos to sort out
			".wb-halls td { padding: 4px 4px !important; } .wb-halls input { height: 28px; border: .5px solid var(--b2); border-radius: 7px; padding: 0 6px; background: var(--base); color: var(--ink); font: inherit; font-size: 12.5px; }",
			".wb-tidy { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; } .wb-tidy > div { display: flex; flex-direction: column; gap: 4px; }",
			".wb-tidy img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 8px; } .wb-tidy .a { display: flex; gap: 10px; align-items: center; font-size: 12px; }",
			".wb-imp-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; } .wb-imp-sum { font-size: 13px; padding: 10px 12px; border-radius: 10px; background: var(--soft); }",
			".wb-imp-bad { font-size: 12.5px; color: var(--red); padding: 8px 12px; border-radius: 10px; border: .5px solid color-mix(in srgb, var(--red) 35%, transparent); display: grid; gap: 3px; }",
			".wb-hotel .t .wb-pill { margin-left: auto; } .wb-hotel .s { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.45; }",
		].join("\n");
		function wbStyle2() {
			if (document.getElementById("company-workbench-v1b")) return;
			const st = document.createElement("style");
			st.id = "company-workbench-v1b";
			st.textContent = WB_CSS2;
			document.head.appendChild(st);
		}
		const WB_DOT = { blue: "blue", red: "red", orange: "orange", green: "green" };
		function wbAgo(s) {
			const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?/.exec(String(s || ""));
			if (!m) return null;
			const ms = Date.now() - new Date(m[1] + "T" + (m[2] || "00:00")).getTime();
			if (ms < 0) return null;
			const d = Math.floor(ms / 864e5), hh = Math.floor((ms % 864e5) / 36e5), mm = Math.floor((ms % 36e5) / 6e4);
			return { d: d, h: hh, m: mm, text: d + "天" + hh + "时" + mm + "分" };
		}
		function wbVisit(s) {
			const m = /访问(\d+)次[；;，,]?\s*停留(\d+)秒/.exec(String(s || ""));
			if (!m) return s ? String(s) : "";
			const sec = Number(m[2]);
			return m[1] + "次，共计" + String(Math.floor(sec / 60)).padStart(2, "0") + "分" + String(sec % 60).padStart(2, "0") + "秒";
		}
		function wbYmd(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
		function WbDropdown(props) {
			const [open, setOpen] = React.useState(false);
			const h = React.createElement;
			return h("span", { className: "wb-dd", onMouseLeave: function () { setOpen(false); } },
				h("button", { type: "button", className: props.className || "wb-btn", onClick: function () { setOpen(!open); } }, props.label),
				open ? h("div", { className: "wb-menu", style: { left: props.left ? 0 : "auto", right: props.left ? "auto" : 0 } }, props.items.map(function (x, i) {
					return h("button", { key: i, type: "button", disabled: !!x.disabled, style: x.disabled ? { color: "var(--ink3)" } : null, title: x.title || "",
						onClick: function () { setOpen(false); if (!x.disabled && x.pick) x.pick(); } }, x.label);
				})) : null);
		}

		// company-workbench-store-v2: a picture opens large in the 素材库's viewer (LibViewer: zoom, drag, ‹ ›, Esc), the
		// others in the same list one arrow away. Its styles are the 素材库's, put in while it is open.
		// company-workbench-cases-v4 (the user, 2026-12-04: the big picture as in 素材库): the same side as the 素材库's — 交给助手
		// (a new chat with the picture in its box), 转发 (to colleagues or a chat), 下载 — and which one of how many, its size.
		// company-meet-v1 (BIGDAY, 2026-12-04: 「放大图片之后 图片得是全屏的 … 我不要右边有一个他们的主题」): `full` (the
		// cases' viewer) asks for the screen (Fullscreen API; TDH's Windows window follows it, AppHost.cs), leaves the side
		// column out (the picture takes the whole width) and hides the desk's own columns (聊天, 今天, 工件) while it is
		// open; its buttons float over the picture on glass and fade away when the mouse rests. Leaving fullscreen (Esc)
		// closes it. `track`: while a meeting is on, the picture shown, and a zoom into it, are noted.
		function WbViewer(props) {
			const h = React.createElement;
			const [fwd, setFwd] = React.useState(false);
			const [idle, setIdle] = React.useState(false);
			const fwdOpen = React.useRef(false);
			fwdOpen.current = fwd;
			const closeRef = React.useRef(props.close);
			closeRef.current = props.close;
			React.useEffect(function () {
				const st = document.createElement("style");
				st.textContent = LIB_CSS;
				document.head.appendChild(st);
				return function () { st.remove(); };
			}, []);
			React.useEffect(function () {
				if (!props.full) return undefined;
				const de = document.documentElement;
				de.setAttribute("data-cs-view-full", "1");
				let mine = false;
				let gone = false;
				try {
					if (!document.fullscreenElement && de.requestFullscreen) {
						const pr = de.requestFullscreen({ navigationUI: "hide" });
						if (pr && pr.then) pr.then(function () { mine = true; if (gone && document.fullscreenElement && document.exitFullscreen) { mine = false; document.exitFullscreen().catch(function () {}); } }, function () {});
					}
				} catch (err) {}
				const onFs = function () { if (mine && !document.fullscreenElement) { mine = false; closeRef.current(); } };
				document.addEventListener("fullscreenchange", onFs);
				return function () {
					gone = true;
					de.removeAttribute("data-cs-view-full");
					document.removeEventListener("fullscreenchange", onFs);
					if (mine && document.fullscreenElement && document.exitFullscreen) { mine = false; document.exitFullscreen().catch(function () {}); }
				};
			}, []);
			const idleT = React.useRef(0);
			const wake = function () {
				if (!props.full) return;
				setIdle(false);
				clearTimeout(idleT.current);
				idleT.current = setTimeout(function () { setIdle(true); }, 2600);
			};
			React.useEffect(function () { wake(); return function () { clearTimeout(idleT.current); }; }, []);
			const items = props.items || [];
			const at = items.findIndex(function (x) { return x.key === props.cur; });
			const zoomed = React.useRef(false);
			React.useEffect(function () {
				if (!props.track || at < 0) return undefined;
				zoomed.current = false;
				meetMark("pic_open", { case: props.track.case, title: props.track.title, idx: at });
				return function () { meetMark("pic_close", { case: props.track.case, idx: at }); };
			}, [props.cur]);
			const onZoom = props.track ? function (rel) {
				if (rel > 1.3 && !zoomed.current) { zoomed.current = true; meetMark("zoom", { case: props.track.case, idx: at, n: rel }); }
			} : null;
			const it = items[at];
			if (!it) return null;
			const go = function (d) { const n = items[at + d]; if (n) props.pick(n.key); };
			const fileName = function () { return String(it.name || it.alt || "图片").replace(/[\\/:*?"<>|\s&]+/g, "").slice(0, 40) + (items.length > 1 ? "-" + (at + 1) : "") + ".jpg"; };
			const asFile = function () {
				return fetch(it.src, { credentials: "same-origin" }).then(function (res) {
					if (!res.ok) throw new Error("HTTP " + res.status);
					return res.blob();
				}).then(function (b) { return new File([b], fileName(), { type: b.type || "image/jpeg" }); });
			};
			const give = function () {
				if (!libGiveFn) { wbToast("助手还没准备好，稍后再试"); return; }
				asFile().then(function (f) { props.close(); return libGiveFn(f); }, function () { wbToast("这张图没读出来，稍后再试"); });
			};
			const download = function () {
				const a = document.createElement("a");
				a.href = it.src;
				a.download = fileName();
				a.style.display = "none";
				document.body.appendChild(a);
				a.click();
				a.remove();
			};
			const tools = h(React.Fragment, null,
				h("button", { className: "tl-btn main", title: "开一个新对话，把这张图放进输入框", onClick: give }, "交给助手"),
				h("button", { className: "tl-btn", title: "发给同事或群聊", onClick: function () { setFwd(true); } }, "转发"),
				h("button", { className: "tl-btn", title: "下载这张图", onClick: download }, "下载"));
			return h(React.Fragment, null, ReactDOM.createPortal(h("div", { className: "tl-view" + (props.full ? " wb-full" + (idle && !fwd ? " idle" : "") : ""), "data-tdh-no-media-bar": "1", "data-wb-viewer": props.full ? "full" : "1",
					role: "dialog", "aria-label": it.alt || "大图", onMouseMove: wake, onMouseDown: wake },
				h(LibViewer, { src: it.src, alt: it.alt || "", hasPrev: at > 0, hasNext: at < items.length - 1, onPrev: function () { go(-1); }, onNext: function () { go(1); }, onClose: props.close,
					busy: function () { return fwdOpen.current; }, onZoom: onZoom }),
				props.full ? h("div", { className: "wb-fv-bar" },
					h("b", { className: "t" }, it.alt || "图片"),
					h("span", { className: "n" }, (at + 1) + " / " + items.length + (it.w && it.h ? " · " + it.w + "×" + it.h : "")),
					tools,
					h("button", { className: "tl-btn", "aria-label": "关闭", title: "关闭（Esc）", onClick: props.close }, "✕")) : null,
				props.full ? null : h("div", { className: "tl-side" },
					h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 } },
						h("b", { style: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, it.alt || "图片"),
						h("button", { className: "tl-btn", onClick: props.close }, "关闭")),
					h("div", { className: "tl-row" }, tools),
					h("div", { className: "tl-note" }, "第 " + (at + 1) + " / " + items.length + " 张" + (it.w && it.h ? " · " + it.w + "×" + it.h : "")))), document.body),
				fwd ? h(ForwardSheet, { item: { title: fileName(), name: fileName() }, send: function (topics, note) { return asFile().then(function (f) { return forwardFile(f, topics, note); }); },
					onClose: function () { setFwd(false); } }) : null);
		}
		// company-workbench-cases-v4: rows of the same height that fill the width (the user, 2026-12-04: 「横构图预览横着竖构图预览竖着」):
		// each picture at its own proportions (the import measured them), so nothing is cut and nothing jumps while they
		// load; a row is closed when it reaches the width at the aimed height, then scaled to fit it exactly; the last row
		// keeps the aimed height. A picture without a size counts as 4:3 (and is fitted, not cut).
		function wbJustify(list, width, aim, gap) {
			const rows = [];
			let cur = [];
			let sum = 0;
			const close = function (last) {
				const h = last ? aim : (width - gap * (cur.length - 1)) / sum;
				let used = 0;
				rows.push({ h: Math.round(h * 10) / 10, items: cur.map(function (x, i) {
					const w = last || i < cur.length - 1 ? Math.floor(x.ar * h) : width - used;
					used += w + gap;
					return { it: x.it, w: Math.max(1, w), ar: x.ar };
				}) });
				cur = [];
				sum = 0;
			};
			list.forEach(function (it) {
				const ar = it.width > 0 && it.height > 0 ? it.width / it.height : 4 / 3;
				cur.push({ it: it, ar: ar });
				sum += ar;
				if (sum * aim + gap * (cur.length - 1) >= width) close(false);
			});
			if (cur.length) close(true);
			return rows;
		}
		function WbJustified(props) {
			const h = React.createElement;
			const box = React.useRef(null);
			const [width, setWidth] = React.useState(0);
			React.useLayoutEffect(function () {
				const el = box.current;
				if (!el) return undefined;
				const read = function () { setWidth(el.clientWidth); };
				read();
				const ro = typeof ResizeObserver === "function" ? new ResizeObserver(read) : null;
				if (ro) ro.observe(el);
				return function () { if (ro) ro.disconnect(); };
			}, []);
			const w = width || 700;                     // before it is measured (and where nothing is laid out)
			const gap = 6;
			const aim = w < 520 ? 180 : 270;           // 760 wide: two to four in a row (four upright, or one landscape and two upright)
			const rows = wbJustify(props.items, w, aim, gap);
			return h("div", { className: "wb-jrows", ref: box }, rows.map(function (row, i) {
				return h("div", { key: i, className: "wb-jrow", style: { height: row.h + "px", gap: gap + "px" } }, row.items.map(function (x) {
					return h("button", { key: x.it.key, type: "button", className: "wb-jpic", "aria-label": "看大图", "data-ar": x.ar.toFixed(3), style: { width: x.w + "px", height: row.h + "px" },
						onClick: function () { props.open(x.it.key); } }, h("img", { alt: x.it.alt || "", loading: "lazy", src: x.it.thumb, width: x.w, height: Math.round(row.h) }));
				}));
			}));
		}

		// ---- 工作台首页 ----
		function WbHome(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const admin = !!(cfg.me && cfg.me.admin);
			const [scope, setScope] = wbKeep("home-scope", "all");
			const [brief, setBrief] = wbKeep("brief-scope", "all");
			const [period, setPeriod] = React.useState({ days: 7 });
			const [custom, setCustom] = React.useState(null);
			const [screen, setScreen] = React.useState(1);
			const [hover, setHover] = React.useState(false);
			const [home, setHome] = React.useState(null);
			const [sales, setSales] = React.useState(null);
			const [sort, setSort] = wbKeep("goods-sort", "recent");
			const [gpage, setGpage] = React.useState(1);
			const [goods, setGoods] = React.useState(null);
			React.useEffect(function () {
				if (hover) return undefined;
				const t = setInterval(function () { setScreen(function (s) { return s === 1 ? 2 : 1; }); }, 5000);
				return function () { clearInterval(t); };
			}, [hover]);
			React.useEffect(function () {
				let live = true;
				wbCall("home", Object.assign({ scope: admin ? scope : "mine" }, period)).then(function (j) { if (live) setHome(j); });
				return function () { live = false; };
			}, [scope, period]);
			React.useEffect(function () {
				let live = true;
				if (brief === scope) { setSales(null); return undefined; }
				wbCall("home", Object.assign({ scope: admin ? brief : "mine" }, period)).then(function (j) { if (live) setSales(j); });
				return function () { live = false; };
			}, [brief, scope, period]);
			React.useEffect(function () {
				let live = true;
				wbCall("item_list", { sort: sort === "price" ? "price" : "recent", size: 10, page: gpage }).then(function (j) { if (live) setGoods(j); });
				return function () { live = false; };
			}, [sort, gpage]);
			const now = new Date();
			const hm = home || {};
			const ex = hm.exec || {};
			const ch = hm.chips || {};
			const sb = (sales || home || {}).sales || {};
			const pd = (sales || home || {}).period || {};
			const n = function (v) { return v == null ? "—" : String(v); };
			const seg = function (val, set) {
				return admin ? h("div", { className: "wb-seg" },
					h("button", { type: "button", className: val === "mine" ? "on" : "", onClick: function () { set("mine"); } }, "我的"),
					h("button", { type: "button", className: val !== "mine" ? "on" : "", onClick: function () { set("all"); } }, "本店")) : null;
			};
			const st = function (key, label, color, cls) {
				return h("button", { type: "button", className: "wb-st" + (cls ? " " + cls : ""), onClick: function () { props.go("orders", { tab: "exec", exec: key }); } },
					h("span", { className: "k" }, h("i", { className: "wb-dot", style: { background: color } }), label),
					h("span", { className: "v wb-num" }, home ? String(ex[key] || 0) : "—"));
			};
			const chip = function (label, v, color, go) {
				return h("button", { type: "button", className: "wb-chip", onClick: go }, h("i", { className: "wb-dot", style: { background: color } }), label, " ", h("i", null, n(v)));
			};
			const idleNote = "旧系统和这里都还没有出入库记录，所以每个物品都算闲置";
			const g = (goods && goods.rows) || [];
			return h("div", { className: "wb-scroll" },
				h("div", { className: "wb-home" },
					h("div", { className: "wb-box wb-today", onMouseEnter: function () { setHover(true); }, onMouseLeave: function () { setHover(false); } },
						h("div", { className: "top" },
							h("div", { className: "wb-date wb-num" }, String(now.getMonth() + 1).padStart(2, "0") + "/" + String(now.getDate()).padStart(2, "0")),
							h("div", { className: "wb-lunar" }, wbLunar(now), h("br"), "星期" + "日一二三四五六".charAt(now.getDay())),
							seg(scope, setScope)),
						screen === 1 ? h("div", { style: { display: "flex", flexDirection: "column", gap: 8 } },
							h("div", { className: "wb-h", style: { fontSize: 13 } }, "当前订单状态执行情况"),
							h("div", { className: "wb-st4" },
								st("doing", "执行中", "var(--accent)"), st("late", "已超期", "var(--red)", "late"), st("soon", "即将超期", "var(--orange)"), st("waiting", "未开始", "var(--ink3)")))
							: h("div", { style: { display: "flex", flexDirection: "column", gap: 8 } },
								h("div", { className: "wb-h", style: { fontSize: 13 } }, "今日"),
								h("div", { className: "wb-s2" },
									chip("今日订单", ch.orders_today, "var(--accent)", function () { props.go("calendar"); }),
									chip("未转化机会", ch.opps_today, "var(--green)", function () { props.go("sales"); }),
									chip("今日新增沟通记录", ch.notes_today, "var(--violet)", function () { props.go("calendar"); }),
									chip("今日新增跟进计划", ch.plans_today, "var(--red)", function () { props.go("sales", { tab: "opp", preset: "today_call" }); }),
									chip("纪念日", ch.anniversary, "var(--orange)", function () { props.go("calendar"); }))),
						h("div", { className: "foot" },
							screen === 1 ? h("button", { type: "button", className: "wb-btn main", onClick: function () { props.go("orders", { tab: "exec", exec: "late" }); } }, "去处理")
								: h(React.Fragment, null,
									h("button", { type: "button", className: "wb-btn main", onClick: function () { props.go("calendar"); } }, "全部日历安排"),
									h("span", { className: "wb-btn", title: "旧系统小程序的访问量，这里还没有接入" }, "今日访问量 ", h("span", { className: "wb-num wb-muted" }, "—"))),
							h("div", { className: "wb-pdots" },
								[1, 2].map(function (k) { return h("button", { key: k, type: "button", className: screen === k ? "on" : "", "aria-label": "第" + k + "屏", onClick: function () { setScreen(k); }, onMouseEnter: function () { setScreen(k); } }); })))),
					h("div", { className: "wb-box wb-brief" },
						h("div", { className: "r" }, h("span", { className: "wb-h" }, "销售简报"), seg(brief, setBrief)),
						h("div", { className: "wb-kv" },
							h("div", null, h("span", null, "销售机会"), h("b", { className: "wb-num" + (sb.open == null ? " na" : "") }, n(sb.open))),
							h("div", null, h("span", null, "超期未跟进"), h("b", { className: "wb-num " + (sb.overdue ? "red" : sb.overdue == null ? "na" : "") }, n(sb.overdue))),
							h("div", null, h("span", null, "待分配"), h("b", { className: "wb-num" + (sb["new"] == null ? " na" : "") }, n(sb["new"]))),
							h("div", null, h("span", null, "流失待确认"), h("b", { className: "wb-num" + (sb.review == null ? " na" : "") }, n(sb.review)))),
						h("div", null, h("button", { type: "button", className: "wb-btn", onClick: function () { props.go("sales"); } }, "查看销售列表")),
						h("div", { className: "r", style: { position: "relative" } }, h("span", { className: "wb-seg" },
							h("button", { type: "button", className: period.days === 7 && !period.from ? "on" : "", onClick: function () { setPeriod({ days: 7 }); setCustom(null); } }, "近7天"),
							h("button", { type: "button", className: period.days === 30 && !period.from ? "on" : "", onClick: function () { setPeriod({ days: 30 }); setCustom(null); } }, "近30天"),
							h("button", { type: "button", className: period.from ? "on" : "", onClick: function () { setCustom(custom ? null : { from: period.from || wbYmd(new Date(now.getFullYear(), now.getMonth(), 1)), to: period.to || wbYmd(now) }); } },
								period.from ? period.from.slice(5).replace("-", "/") + "–" + String(period.to || "").slice(5).replace("-", "/") + " ▾" : "自定义 ▾")),
							custom ? h("div", { className: "wb-pop", style: { left: 0, right: "auto", top: 30, width: 270 } },
								h("h4", null, "自定义时段"),
								h("div", { className: "wb-form", style: { gridTemplateColumns: "1fr 1fr" } },
									h("label", null, "开始", h("input", { type: "date", value: custom.from, onChange: function (e) { setCustom(Object.assign({}, custom, { from: e.target.value })); } })),
									h("label", null, "结束", h("input", { type: "date", value: custom.to, onChange: function (e) { setCustom(Object.assign({}, custom, { to: e.target.value })); } }))),
								h("div", { className: "wb-acts", style: { marginTop: 8, justifyContent: "flex-end" } },
									h("button", { type: "button", className: "wb-btn", onClick: function () { setCustom(null); } }, "取消"),
									h("button", { type: "button", className: "wb-btn main", disabled: !custom.from, onClick: function () { setPeriod({ from: custom.from, to: custom.to }); setCustom(null); } }, "确认"))) : null),
						h("div", { className: "wb-kv" },
							h("div", { title: "旧系统小程序的访问量，这里还没有接入" }, h("span", null, "访问量/人"), h("b", { className: "wb-num na" }, n(pd.visits))),
							h("div", null, h("span", null, "签单量/个"), h("b", { className: "wb-num" }, n(pd.signed))),
							h("div", null, h("span", null, "接待量/个"), h("b", { className: "wb-num" }, n(pd.received))),
							h("div", { title: "还没有合同金额（财务未开通）" }, h("span", null, "签单额/元"), h("b", { className: "wb-num na" }, n(pd.amount)))),
						h("div", null, h("button", { type: "button", className: "wb-btn", onClick: function () { props.go("sales", { tab: "stats" }); } }, "查看销售数据"))),
					h("div", { className: "wb-box wb-goods" },
						h("div", { className: "r" }, h("span", { className: "wb-h" }, "仓库物品速查"),
							h("select", { className: "wb-sel", value: sort, title: /idle/.test(sort) ? idleNote : "", onChange: function (e) { setSort(e.target.value); setGpage(1); } },
								[["recent", "最近添加"], ["price", "价格最高"], ["idle3", "闲置三月"], ["idle6", "闲置六月"], ["idle12", "闲置一年"]].map(function (o) { return h("option", { key: o[0], value: o[0] }, o[1]); }))),
						hm.erp_error ? h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, hm.erp_error)
							: !goods ? h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "正在读取…")
								: !g.length ? h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, goods.error || "还没有物品")
									: h(React.Fragment, null, h("div", { className: "wb-ggrid" }, g.map(function (x) {
										return h("button", { key: x.name, type: "button", className: "wb-g wb-gcard", onClick: function () { props.go("store", { item: x.name }); } },
											h("div", { className: "ph" }, x.has_image ? h("img", { alt: "", loading: "lazy", src: wbImg("item", x.name, "t") }) : null,
												h("div", { className: "ov" }, h("span", null, [x.color || x.group, x.cat2].filter(Boolean).join("/") || "—"), h("span", null, "¥" + (x.price || 0) + "/" + (x.unit || "个")))),
											h("div", { className: "t" }, x.item_name));
									})), goods.total > 10 ? h(WbPager, { total: goods.total, page: goods.page, size: 10, go: setGpage }) : null))));
		}

		// ---- 销售管理：机会 / 客资 ----
		const WB_SIZES = [15, 30, 50, 100];
		function wbCell(cfg, kind, key, r) {
			const h = React.createElement;
			const v = r[key];
			const empty = h("span", { className: "wb-emptyc" }, "暂无");
			if (key === "tags") return v ? String(v).split(/[,，、]/).filter(Boolean).slice(0, 2).map(function (t, i) { return h("span", { key: i, className: "wb-tag on", style: { marginRight: 3 } }, t); }) : h("span", { className: "wb-tag" }, "暂无");
			if (key === "category") return v ? h("span", { className: v === cfg.visited ? "wb-cls" : "" }, v) : empty;
			if (key === "event_date") return v ? h(React.Fragment, null, h("div", null, String(v).replace(/-/g, "/")), r.slot ? h("div", { className: "sub" }, r.slot) : null) : empty;
			if (key === "venue" || key === "customer" || key === "note" || key === "visit" || key === "last_note" || key === "source_note" || key === "lost_reason" || key === "hall" || key === "planner") {
				const val = key === "visit" ? wbVisit(v) : v;
				return val ? h("div", { className: key === "note" || key === "visit" || key === "lost_reason" ? "wb-ell3" : "wb-ell", title: String(val) }, val) : empty;
			}
			if (key === "followers" || key === "receptionist") {
				const nm = r[key + "_names"];
				return nm ? h("div", { className: "wb-ell2", title: nm }, nm) : h("span", { className: "wb-emptyc" }, kind === "lead" ? "添加" : "请添加");
			}
			if (key === "next_contact" || key === "added_at" || key === "converted_at" || key === "lost_at" || key === "last_contact" || key === "visit_at") {
				const d = wbDT(v);
				if (!d) return empty;
				const over = key === "next_contact" && wbIsPast(v) && (((cfg[kind + "_states"] || {}).open) || []).indexOf(r.state) >= 0;
				return h("div", { className: over ? "wb-over" : "" }, h("div", null, d.d), d.t ? h("div", { className: "sub", style: over ? { color: "inherit", opacity: .75 } : null }, d.t) : null);
			}
			if (key === "state") {
				if (!v) return empty;
				const st = cfg[kind + "_states"] || {};
				if (kind === "lead" && v === st["new"]) { const a = wbAgo(r.added_at); return h("span", { style: { color: "var(--red)" } }, v + (a ? "(" + a.text + ")" : "")); }
				if (kind === "lead" && (st.open || []).indexOf(v) >= 0) return h("span", { style: { color: "var(--orange)" } }, v);
				return h("span", { className: "wb-state " + wbStateCls(cfg, kind, v) }, v);
			}
			if (key === "opportunity") return v ? "是" : "否";
			if (key === "attach") return empty;
			if (key === "phone" || key === "groom_phone" || key === "bride_phone") return v ? h("span", { className: "wb-num" }, v) : empty;
			if (key === "budget") return v ? h("div", { className: "wb-ell2", title: v }, v) : empty;
			if (key === "source" && kind === "lead" && r.source_note) return h("div", { className: "wb-ell3", title: v + "(" + r.source_note + ")" }, v + "(" + r.source_note + ")");
			if (v == null || v === "") return empty;
			return String(v);
		}
		function WbSales(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const tabs = cfg.sales_tabs || [{ id: "opp", label: "机会" }, { id: "lead", label: "客资" }];
			// company-workbench-crm-v1: the one table of customers first (a new key, so everyone starts there once)
			const [tab, setTab] = wbKeep("sales-tab2", tabs[0].id);
			const [settings, setSettings] = React.useState(false);
			React.useEffect(function () { if (props.want && props.want.tab) setTab(props.want.tab); }, [props.want]);
			const [counts, setCounts] = React.useState({});
			React.useEffect(function () {
				let live = true;
				Promise.all([wbCall("opp_list", { preset: "open", size: 15 }), wbCall("lead_list", { preset: "open", size: 15 }), wbCall("crm_list", { view: "open", size: 1 })]).then(function (r) {
					if (!live) return;
					setCounts({ opp: r[0].ok ? r[0].total : null, lead: r[1].ok ? r[1].total : null, lead_new: r[1].ok ? ((r[1].presets || []).find(function (p) { return p.id === "open"; }) || {}).count : 0,
						follow: r[2].ok ? r[2].counts.open : null });
				});
				return function () { live = false; };
			}, []);
			const cur = tabs.some(function (t) { return t.id === tab; }) ? tab : tabs[0].id;
			let body;
			if (cur === "follow") body = h(WbCrm, { cfg: cfg, want: props.want, go: props.go });
			else if (cur === "team") body = h(WbTeam, { cfg: cfg, go: props.go });
			else if (cur === "opp" || cur === "lead") body = h(WbList, { key: cur, cfg: cfg, kind: cur, want: props.want, go: props.go });
			else if (cur === "stats") body = h(WbStats, { cfg: cfg });
			else if (cur === "customers") body = h(WbCustomers, { cfg: cfg });
			else body = h("div", { className: "wb-scroll" }, h("div", { style: { padding: "10px 16px" } }, h("span", { className: "wb-pill grey" }, "企微客户列表0")),
				h(WbEmpty, { icon: "people", title: "暂未开通企业微信客户对接功能", note: "开通后，企业微信里的客户会实时同步到这里，便于统一协同管理。" }));
			return h("div", { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column", position: "relative" } },
				h("div", { className: "wb-stabs", role: "tablist" },
					tabs.map(function (t) {
						return h("button", { key: t.id, type: "button", role: "tab", "aria-selected": cur === t.id, className: cur === t.id ? "on" : "", onClick: function () { setTab(t.id); } },
							t.label, counts[t.id] != null ? h("sup", { className: "wb-num" }, String(counts[t.id])) : null,
							t.id === "lead" && counts.lead_new ? h("i", { className: "rd" }) : null);
					}),
					h("span", { className: "end" }, h("button", { type: "button", onClick: function () { setSettings(true); } }, "销售设置"), h("span", { title: "帮助文档还没有" }, "帮助"))),
				body,
				settings ? h(WbSalesSettings, { cfg: cfg, close: function () { setSettings(false); } }) : null);
		}
		function WbSalesSettings(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const [m, setM] = React.useState("perm");
			const admins = (cfg.people || []).filter(function (p) { return p.admin; });
			const menu = [["perm", "销售权限设置"], ["limit", "期限设置"], ["sea", "公海配置"], ["lost", "流失消息通知"], ["tag", "机会标签设置"], ["auto", "客资自动分配设置"]]
				.concat(cfg.me && cfg.me.admin ? [["clean", "旧数据清理"]] : []);
			let body;
			if (m === "clean") body = h(WbCleanup, null);
			else if (m === "perm") body = h("div", { className: "wb-sec" }, h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "谁能看哪些客户，跟 TDH 花名册走：管理员看全部、能分配跟进人和确认流失；其他人看自己跟进、接待或添加的。"),
				h("div", { className: "wb-fields" }, h("div", { className: "wide" }, h("span", null, "销售负责人"), h("b", null, (cfg.people || []).length ? "花名册里的管理员" : "—"))));
			else if (m === "limit") body = h("div", { className: "wb-muted", style: { fontSize: 12.5, lineHeight: 1.8 } }, "跟进节奏：新客户当天第一次联系；第一次之后 2 天、第二次之后 3 天（第 5 天）、之后每 7 天，写沟通记录时没填下次跟进就按这个排好。过了下次跟进时间还没跟就算「超期未跟进」；建了两周还没签的机会，管理员的「今天」里会列出来。订单各步的时限在「今天」页的「时限」里改。");
			else if (m === "lost") body = h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "员工标流失会先进「流失待审核」，管理员确认后才算「已流失」；管理员看得到全部已流失的机会。");
			else if (m === "tag") body = h("div", { className: "wb-sec" }, h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "分类看板的列："), h("div", { className: "wb-types" }, ["未分类机会", "已生成订单", "已流失", cfg.visited || "已到店"].map(function (t) { return h("button", { key: t, type: "button" }, t); })));
			else body = h(WbEmpty, { icon: "people", title: m === "sea" ? "公海没有开通" : "客资自动分配没有开通", note: "需要的话再开。" });
			return h(WbSheet, { title: "销售管理功能配置", close: props.close },
				h("div", { className: "wb-split", style: { border: ".5px solid var(--b1)", borderRadius: 10, minHeight: 280 } },
					h("div", { className: "l" }, menu.map(function (x) { return h("button", { key: x[0], type: "button", className: m === x[0] ? "on" : "", onClick: function () { setM(x[0]); } }, x[1]); })),
					h("div", { className: "r", style: { padding: 14 } }, body)));
		}
		function WbCleanup() {
			const h = React.createElement;
			const [j, setJ] = React.useState(null);
			const [busy, setBusy] = React.useState("");
			const [msg, setMsg] = React.useState("");
			const load = function () { return wbCall("cleanup", { dry: true }).then(setJ); };
			React.useEffect(function () { load(); }, []);
			if (!j) return h("div", { className: "wb-muted" }, "正在数…");
			if (!j.ok) return h("div", { className: "wb-err", style: { margin: 0 } }, j.error);
			const run = function (rule) {
				setBusy(rule.id);
				wbCall("cleanup", { rule: rule.id, dry: false }).then(function (x) { setBusy(""); setMsg(x.ok ? "已清理 " + x.closed + " 条（批次 " + x.batch + "），可以撤回。" : x.error); load(); });
			};
			const undo = function (b) {
				setBusy(b.batch);
				wbCall("cleanup_undo", { batch: b.batch }).then(function (x) { setBusy(""); setMsg(x.ok ? "已撤回 " + x.restored + " 条。" : x.error); load(); });
			};
			return h("div", { className: "wb-sec" },
				h("div", { className: "wb-muted", style: { fontSize: 12.5, lineHeight: 1.7 } }, "把已经没希望的旧单标成流失（写明原因），「超期未跟进」才是真正要打的电话。每次清理是一批，随时整批撤回。"),
				msg ? h("div", { className: "wb-infobar" }, msg) : null,
				(j.rules || []).map(function (r) {
					return h("div", { key: r.id, className: "wb-plan" }, h("b", null, r.label + "：" + r.count + " 条"),
						h("small", null, "标成流失，原因「" + r.reason + "」" + (r.sample.length ? "。比如：" + r.sample.join("、") : "")),
						h("div", { className: "wb-acts" }, h("button", { type: "button", className: "wb-btn main", disabled: !r.count || !!busy, onClick: function () { run(r); } }, busy === r.id ? "正在清理…" : "确认清理这 " + r.count + " 条")));
				}),
				(j.batches || []).length ? h(React.Fragment, null, h("div", { className: "hd" }, "清理过的批次"),
					j.batches.map(function (b) {
						return h("div", { key: b.batch, className: "wb-plan" }, h("b", null, b.batch + " · " + b.count + " 条"), h("small", null, "原因「" + b.reason + "」"),
							h("div", { className: "wb-acts" }, h("button", { type: "button", className: "wb-btn", disabled: !!busy, onClick: function () { undo(b); } }, busy === b.batch ? "正在撤回…" : "整批撤回")));
					})) : null);
		}
		const WB_OPP_DATES = [["added_at", "按添加日期"], ["event_date", "按宴会日期"], ["converted_at", "生成订单日期"], ["last_contact", "上次记录时间"], ["next_contact", "计划跟进日期"], ["lost_at", "流失时间"], ["visit_at", "预计进店时间"]];
		const WB_LEAD_DATES = [["added_at", "按添加日期"], ["last_contact", "上次记录时间"], ["next_contact", "计划跟进日期"]];
		function WbList(props) {
			const cfg = props.cfg;
			const kind = props.kind;
			const h = React.createElement;
			const blank = { who: "", state: "", visited: "", q: "", source: "", kind: "", from: "", to: "", date_by: kind === "opp" ? "event_date" : "added_at", follower: "", receptionist: "", added_by: "", venue: "", budget: "" };
			const [preset, setPreset] = wbKeep(kind + "-preset", "open");
			const [f, setF] = React.useState(blank);
			const [adv, setAdv] = React.useState(false);
			const [page, setPage] = React.useState(1);
			const [size, setSize] = wbKeep(kind + "-size", 15);
			const [view, setView] = wbKeep(kind + "-view", "list");
			const allCols = cfg[kind + "_columns"] || [];
			const [hidden, setHidden] = wbKeep(kind + "-hidden", []);
			const [pop, setPop] = React.useState("");
			const [data, setData] = React.useState(null);
			const [open, setOpen] = React.useState(null);
			const [form, setForm] = React.useState(null);
			const [sum, setSum] = React.useState(false);
			const [round, setRound] = React.useState(0);
			const [qIn, setQIn] = React.useState("");
			React.useEffect(function () { if (props.want && props.want.preset) { setPreset(props.want.preset); setPage(1); } if (props.want && props.want.open) setOpen(props.want.open); }, [props.want]);
			React.useEffect(function () {
				const t = setTimeout(function () { setF(function (x) { return x.q === qIn ? x : Object.assign({}, x, { q: qIn }); }); setPage(1); }, 300);
				return function () { clearTimeout(t); };
			}, [qIn]);
			React.useEffect(function () {
				let live = true;
				const body = Object.assign({ preset: preset, page: page, size: size }, f);
				if (view === "class") body.all = true;
				wbCall(kind + "_list", body).then(function (j) { if (live) setData(j); });
				return function () { live = false; };
			}, [preset, page, size, f, round, view]);
			const cols = allCols.filter(function (c) { return hidden.indexOf(c) < 0; });
			const presets = (data && data.presets) || ((cfg.presets || {})[kind] || []);
			const cur = presets.find(function (p) { return p.id === preset; }) || presets[0] || {};
			const set = function (k, v) { setF(function (x) { const o = Object.assign({}, x); o[k] = v; return o; }); setPage(1); };
			const sel = function (k, opts, label) { return h("select", { className: "wb-sel", value: f[k], "aria-label": label || k, onChange: function (e) { set(k, e.target.value); } }, opts.map(function (o) { return h("option", { key: o[0], value: o[0] }, o[1]); })); };
			const peopleOpts = [["", "全部"]].concat((cfg.people || []).map(function (p) { return [p.login, p.name]; }));
			const stores = Array.from(new Set(((data && data.rows) || []).map(function (r) { return r.store; }).filter(Boolean)));
			const rail = h("nav", { className: "wb-presets", "aria-label": "预设筛选" },
				presets.map(function (p) {
					return h("button", { key: p.id, type: "button", className: p.id === preset ? "on" : "", onClick: function () { setPreset(p.id); setPage(1); } },
						h("span", null, h("i", { className: "wb-dotc " + (WB_DOT[p.dot] || "") }), p.label), h("span", { className: "wb-num" }, p.count == null ? "" : String(p.count)));
				}),
				h("div", { className: "foot", title: "预设筛选在站点配置里定" }, wbI("gear", 13), "自定义查询标签"));
			const rows = (data && data.rows) || [];
			const exportCsv = function () {
				wbCall(kind + "_list", Object.assign({ preset: preset, all: true }, f)).then(function (j) {
					if (!j.ok) { wbToast("没导出：" + (j.error || "")); return; }
					const head = allCols.map(function (c) { return wbL(cfg, kind + "." + c); });
					const val = function (r, c) { return c === "followers" || c === "receptionist" ? (r[c + "_names"] || "") : r[c] == null ? "" : String(r[c]); };
					const csv = [head].concat(j.rows.map(function (r) { return allCols.map(function (c) { return val(r, c); }); }))
						.map(function (line) { return line.map(function (x) { return /[",\n]/.test(x) ? "\"" + x.replace(/"/g, "\"\"") + "\"" : x; }).join(","); }).join("\r\n");
					const a = document.createElement("a");
					a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
					a.download = (kind === "opp" ? "机会列表" : "客资列表") + "(" + (cur.label || "") + ").csv";
					document.body.appendChild(a); a.click(); a.remove();
					wbToast("导出了 " + j.rows.length + " 条");
				});
			};
			const table = function (list, startIdx) {
				return h("table", null,
					h("thead", null, h("tr", null, h("th", { style: { width: 24 } }, h("i", { className: "wb-cb" })), h("th", null, "序号"),
						cols.map(function (c) { return h("th", { key: c }, wbL(cfg, kind + "." + c)); }),
						h("th", { style: { color: "var(--ink3)" } }, h("button", { type: "button", "aria-label": "导出当前表格", title: "导出当前表格", onClick: exportCsv }, wbI("exp", 14))))),
					h("tbody", null, list.map(function (r, i) {
						return h("tr", { key: r.name, onClick: function () { setOpen(r.name); } },
							h("td", null, h("i", { className: "wb-cb" })), h("td", { className: "idx wb-num" }, String(startIdx + i + 1)),
							cols.map(function (c) { return h("td", { key: c, className: /date|_at|contact|contacts|phone/.test(c) ? "wb-num" : "" }, wbCell(cfg, kind, c, r)); }),
							h("td", null, h("span", { style: { color: "var(--accent)", fontSize: 12 } }, "详情")));
					})));
			};
			const st = cfg[kind + "_states"] || {};
			let body;
			if (!data) body = h("div", { className: "wb-empty" }, "正在读取…");
			else if (!data.ok) body = h("div", { className: "wb-err" }, data.error || "没读到");
			else if (view === "class" && kind === "opp") {
				const colsK = [["未分类机会", "var(--ink2)", function (r) { return !r.category && r.state !== st.won && r.state !== st.lost; }],
					["已生成订单", "var(--accent)", function (r) { return r.state === st.won; }],
					["已流失", "var(--ink2)", function (r) { return r.state === st.lost || r.state === st.review; }],
					[cfg.visited || "已到店", "var(--red)", function (r) { return r.category === cfg.visited && r.state !== st.won && r.state !== st.lost; }]];
				body = h("div", { className: "wb-board" }, colsK.map(function (c) {
					const list = rows.filter(c[2]);
					return h("div", { key: c[0], className: "wb-bcol" },
						h("div", { className: "hd", style: { background: c[1] } }, c[0], h("i", null, String(list.length))),
						h("div", { className: "bd" }, list.length ? list.slice(0, 200).map(function (r) {
							const last = wbDT(r.last_contact);
							return h("button", { key: r.name, type: "button", className: "wb-card", onClick: function () { setOpen(r.name); } },
								h("div", { className: "t" }, h("b", null, r.title || (String(r.event_date || "").replace(/-/g, "/") + (r.venue || ""))), r.kind ? h("span", { className: "wb-pill" }, r.kind) : null),
								h("div", null, "联系方式：" + (r.phone || "")), h("div", null, "来源：" + (r.source || "")), h("div", null, "状态：" + (r.state || "")),
								h("div", null, "跟进人：" + (r.followers_names || "—"), last ? h("span", { style: { color: "var(--red)" } }, "（最近跟进于" + last.d.replace(/\//g, "-") + "）") : null));
						}) : h("div", { className: "wb-bempty" }, "暂无该类别客户")));
				}));
			} else if (!rows.length) body = h(WbEmpty, { icon: "people", title: "没有符合条件的" + wbL(cfg, kind, kind === "opp" ? "机会" : "客资"), note: data.total === 0 && preset !== "all" ? "换一个筛选看看。" : "" });
			else body = table(rows, ((data.page || 1) - 1) * (data.size || size));
			const kinds = cfg.kinds || [];
			const newBtn = kind === "opp"
				? h(WbDropdown, { className: "wb-btn main", label: h(React.Fragment, null, wbI("plus", 13), "新增机会 ▾"),
					items: kinds.map(function (k) { return { label: k + "销售机会", pick: function () { setForm({ kind: k }); } }; }).concat([{ label: "批量新增", disabled: true, title: "还不支持批量新增" }]) })
				: h("button", { type: "button", className: "wb-btn main", onClick: function () { setForm({}); } }, wbI("plus", 13), "新增客资");
			const resultTitle = kind === "lead" && preset === "open" ? "跟进中和待分配客户" : (cur.label || "全部");
			return h("div", { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column", position: "relative" } },
				data && data.pending && data.pending.length ? h("div", { className: "wb-pending" }, h("b", null, "⊙ 待处理"),
					data.pending.map(function (p, i) {
						return h("button", { key: i, type: "button", onClick: function () { if (p.preset) { setPreset(p.preset); setPage(1); setView("list"); } } }, p.label + "(", h("span", { className: "wb-num" }, String(p.count)), ")");
					})) : null,
				h("div", { className: "wb-sale" }, view === "class" ? null : rail,
					h("div", { className: "wb-list" },
						h("div", { className: "wb-filters" },
							h("div", { className: "r1" },
								view === "class" ? null : h("select", { className: "wb-sel wb-presetpick", value: preset, "aria-label": "预设筛选", onChange: function (e) { setPreset(e.target.value); setPage(1); } },
									presets.map(function (p) { return h("option", { key: p.id, value: p.id }, p.label + (p.count == null ? "" : "（" + p.count + "）")); })),
								stores.length && view !== "class" ? h("select", { className: "wb-sel", "aria-label": "店铺", value: "" }, h("option", { value: "" }, stores[0])) : null,
								kind === "opp" ? sel("who", [["", "全部"], ["follow", "我跟进的"], ["added", "我添加的"], ["recv", "我接待的"]], "人员范围") : sel("who", [["", "全部"], ["follow", "我的"]], "范围"),
								kind === "opp" ? sel("state", [["", "全部"], ["open", "在跟"], ["lost", "流失"], ["won", "已订"]], "状态") : null,
								kind === "opp" ? sel("visited", [["", "是否到店：不限"], ["yes", "已到店"], ["no", "未到店"]], "是否到店") : null,
								h("button", { type: "button", className: "wb-btn" + (adv ? " main" : ""), onClick: function () { setAdv(!adv); } }, wbI("filter", 13), "筛选"),
								h("button", { type: "button", className: "wb-btn", onClick: function () { setF(blank); setQIn(""); setPreset("all"); setPage(1); } }, "清除")),
							adv ? h("div", { className: "wb-adv" },
								h("label", null, "日期", sel("date_by", kind === "opp" ? WB_OPP_DATES : WB_LEAD_DATES, "日期类型"),
									h("input", { type: "date", value: f.from, "aria-label": "开始时间", onChange: function (e) { set("from", e.target.value); } }), "至",
									h("input", { type: "date", value: f.to, "aria-label": "结束时间", onChange: function (e) { set("to", e.target.value); } })),
								h("label", null, "类型", sel("kind", [["", "全部"]].concat(kinds.map(function (k) { return [k, k]; })))),
								h("label", null, "状态", sel("state", [["", "全部"]].concat((st.all || []).map(function (k) { return [k, k]; })))),
								h("label", null, "来源", sel("source", [["", "全部"]].concat((cfg.sources || []).map(function (k) { return [k, k]; })))),
								kind === "opp" ? h("label", null, "预算", h("input", { value: f.budget, placeholder: "如 5w", style: { width: 70, height: 26, border: ".5px solid var(--b2)", borderRadius: 7, padding: "0 6px", background: "var(--base)" }, onChange: function (e) { set("budget", e.target.value); } })) : null,
								h("label", null, "人员", sel("follower", peopleOpts)),
								kind === "opp" ? h("label", null, "酒店", h("input", { value: f.venue, placeholder: "酒店名", style: { width: 90, height: 26, border: ".5px solid var(--b2)", borderRadius: 7, padding: "0 6px", background: "var(--base)" }, onChange: function (e) { set("venue", e.target.value); } })) : null,
								kind === "opp" ? h("label", null, "接待", sel("receptionist", peopleOpts)) : null,
								h("label", null, "添加人", sel("added_by", peopleOpts))) : null,
							h("div", { className: "r1" },
								h("span", { className: "wb-search", style: { width: 200 } }, wbI("search", 14),
									h("input", { value: qIn, placeholder: "客户姓名/电话", "aria-label": "搜索", onChange: function (e) { setQIn(e.target.value); } })),
								h("span", { className: "end" },
									kind === "opp" ? h("span", { className: "wb-seg" },
										h("button", { type: "button", className: view === "list" ? "on" : "", onClick: function () { setView("list"); } }, "列表"),
										h("button", { type: "button", className: view === "class" ? "on" : "", onClick: function () { setView("class"); } }, "分类")) : null,
									h("button", { type: "button", className: "wb-ibtn", "aria-label": "列设置", title: "列设置", onClick: function () { setPop(pop === "cols" ? "" : "cols"); } }, wbI("gear")),
									h("button", { type: "button", className: "wb-btn", onClick: function () { setSum(true); } }, wbI("chart", 13), "结果统计"),
									kind === "lead" ? h(WbDropdown, { label: "自动获取客资设置", items: [{ label: "小程序访客留电话后自动成为客资（旧系统的，没有接入）", disabled: true }, { label: "小红书线索推送：还没有绑定", disabled: true }] }) : null,
									kind === "lead" ? h(WbDropdown, { label: "批量导入", items: [{ label: "上传 Excel 一键导入（管理员用导入脚本）", disabled: true }, { label: "下载 Excel 模板", disabled: true }] }) : null,
									newBtn,
									pop === "cols" ? h("div", { className: "wb-pop" }, h("h4", null, "自定义" + (kind === "opp" ? "机会" : "客资") + "列表（启用中 " + cols.length + "）"),
										allCols.map(function (c) {
											return h("label", { key: c }, h("input", { type: "checkbox", checked: hidden.indexOf(c) < 0, onChange: function (e) { setHidden(e.target.checked ? hidden.filter(function (x) { return x !== c; }) : hidden.concat([c])); } }), wbL(cfg, kind + "." + c));
										})) : null))),
						h("div", { className: "wb-result" }, "以下结果为：", h("b", null, resultTitle), " · 共 ", h("span", { className: "wb-num" }, data && data.ok ? String(data.total) : "—"), " 条"),
						view === "class" && kind === "opp" ? body : h("div", { className: "wb-tbl" }, body),
						view === "list" && data && data.ok ? h(WbPager, { total: data.total, page: data.page, size: data.size, sizes: WB_SIZES, go: setPage, resize: function (s) { setSize(s); setPage(1); } }) : null)),
				sum && data && data.ok ? h(WbSummary, { kind: kind, data: data, title: resultTitle, close: function () { setSum(false); } }) : null,
				open ? h(WbRecord, { cfg: cfg, kind: kind, name: open, close: function () { setOpen(null); }, changed: function () { setRound(round + 1); }, go: props.go }) : null,
				form ? h(WbForm, { cfg: cfg, kind: kind, rec: form.name ? form : null, preset: form, close: function (name) { setForm(null); if (name) { setRound(round + 1); setOpen(name); } } }) : null);
		}
		function WbSummary(props) {
			const h = React.createElement;
			const d = props.data;
			const t = d.totals || {};
			const dims = [["budget", "按预算"], ["kind", "按类型"], ["state", "按状态"], ["source", "按来源"]].concat(props.kind === "opp" ? [["visited", "按到店"], ["tags", "按客户标签"]] : []);
			return h(WbSheet, { title: "结果统计 · " + props.title, close: props.close },
				h("div", { className: "wb-drawer-kpi" },
					h("div", null, h("span", null, "统计客户"), h("b", { className: "wb-num" }, String(t.count || 0))),
					h("div", null, h("span", null, "累计预算/元"), h("b", { className: "wb-num" }, t.budget ? Math.round(t.budget).toLocaleString("zh-CN") : "0")),
					h("div", null, h("span", null, "累计跟进/次"), h("b", { className: "wb-num" }, String(t.contacts || 0)))),
				h("table", { className: "wb-mini" }, h("thead", null, h("tr", null, h("th", null, "统计维度"), h("th", null, "统计项"), h("th", { className: "n" }, "统计结果"))),
					h("tbody", null, dims.map(function (dim) {
						const entries = Object.entries((d.summary || {})[dim[0]] || {}).sort(function (a, b) { return b[1] - a[1]; });
						return entries.map(function (e, i) {
							return h("tr", { key: dim[0] + i }, i === 0 ? h("td", { className: "dim", rowSpan: entries.length }, dim[1]) : null, h("td", null, e[0] || "待完善"), h("td", { className: "n" }, String(e[1])));
						});
					}))));
		}
		function WbForm(props) {
			const cfg = props.cfg;
			const kind = props.kind;
			const h = React.createElement;
			const rec = props.rec || {};
			const admin = !!(cfg.me && cfg.me.admin);
			const isNew = !rec.name;
			const base = kind === "opp"
				? ["category", "kind", "event_date", "slot", "venue", "hall", "groom", "groom_phone", "bride", "bride_phone", "budget", "source", "source_note", "group_name", "followers", "planner"]
				: ["customer", "phone", "kind", "source", "source_note", "group_name", "followers", "note"];
			const extra = kind === "opp" ? ["tables", "scene", "groom_job", "bride_job", "other_contact", "guests_note"].concat(isNew ? [] : ["customer", "phone", "tags", "next_contact", "visit_at", "receptionist", "state", "note"]) : (isNew ? [] : ["budget", "tables", "next_contact", "state"]);
			const [more, setMore] = React.useState(!isNew && kind === "opp");
			const keys = base.concat(more ? extra : []).filter(function (k) { return admin || ["followers", "receptionist", "state"].indexOf(k) < 0; });
			const toLocal = function (v) { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(v || "")); return m ? m[1] + "T" + m[2] : ""; };
			const init = function (k) { if (isNew && k === "kind" && props.preset && props.preset.kind) return props.preset.kind; return /next_contact|visit_at/.test(k) ? toLocal(rec[k]) : rec[k] == null ? "" : String(rec[k]); };
			const [v, setV] = React.useState(function () { const o = {}; base.concat(extra).forEach(function (k) { o[k] = init(k); }); return o; });
			const [busy, setBusy] = React.useState(false);
			const [err, setErr] = React.useState("");
			const need = kind === "opp" ? ["kind", "source"] : ["customer", "phone", "source"];
			const opts = { kind: cfg.kinds, source: cfg.sources, slot: cfg.slots, state: (cfg[kind + "_states"] || {}).all, category: cfg.visited ? [cfg.visited] : [], scene: cfg.scenes };
			const lab = function (k) { return (kind === "opp" && k === "kind" ? "宴会类型" : kind === "opp" && k === "source" ? "来源选择" : kind === "opp" && k === "followers" ? "销售跟进人" : kind === "opp" && k === "category" ? "分类标签"
				: kind === "lead" && k === "customer" ? "客户" : kind === "lead" && k === "source" ? "客资来源" : kind === "lead" && k === "followers" ? "分配跟进人" : wbL(cfg, kind + "." + k)) + (need.indexOf(k) >= 0 ? " *" : ""); };
			const field = function (k) {
				const on = function (e) { const x = e.target.value; setV(function (o) { const n = Object.assign({}, o); n[k] = x; return n; }); };
				let input;
				const ph = kind === "lead" && k === "customer" ? "请输入客户称呼" : kind === "lead" && k === "phone" ? "如果是微信号请备注" : k === "venue" ? "例 希尔顿酒店" : k === "note" ? "添加备注说明" : "请输入";
				if (k === "followers" || k === "receptionist") {
					input = h("select", { value: String(v[k] || "").split(",")[0] || "", onChange: on },
						[h("option", { key: "", value: "" }, "（无）")].concat((cfg.people || []).map(function (p) { return h("option", { key: p.login, value: p.login }, p.name); })));
				} else if (opts[k]) {
					input = h("select", { value: v[k], onChange: on }, [h("option", { key: "", value: "" }, "请选择")].concat((opts[k] || []).map(function (o) { return h("option", { key: o, value: o }, o); })));
				} else if (k === "budget") {
					input = h(React.Fragment, null, h("input", { value: v[k], onChange: on, list: "wb-budgets", placeholder: "请选择或输入" }),
						h("datalist", { id: "wb-budgets" }, (cfg.budgets || []).map(function (b) { return h("option", { key: b, value: b }); })));
				} else if (k === "event_date") input = h("input", { type: "date", value: v[k], onChange: on });
				else if (k === "next_contact" || k === "visit_at") input = h("input", { type: "datetime-local", value: v[k], onChange: on });
				else if (k === "note" || k === "planner" || k === "guests_note" || k === "source_note" && kind === "lead") input = h("textarea", { value: v[k], onChange: on, placeholder: ph });
				else input = h("input", { value: v[k], onChange: on, placeholder: ph, inputMode: /phone/.test(k) ? "tel" : undefined });
				return h("label", { key: k, className: /^(note|planner|guests_note)$/.test(k) ? "wide" : "" }, lab(k), input);
			};
			const save = function (next) {
				const miss = need.filter(function (k) { return isNew && !String(v[k] || "").trim(); });
				if (miss.length) { setErr("请填写：" + miss.map(lab).join("、")); return; }
				setBusy(true);
				setErr("");
				const fields = {};
				keys.forEach(function (k) {
					const was = init(k);
					if (String(v[k] || "") !== String(isNew ? "" : was)) fields[k] = /next_contact|visit_at/.test(k) && v[k] ? v[k].replace("T", " ") : v[k];
				});
				if (kind === "opp" && isNew && !fields.customer && (v.groom || v.bride)) fields.customer = [v.groom, v.bride].filter(Boolean).join("&");
				wbCall(kind + "_save", rec.name ? { name: rec.name, fields: fields } : { fields: fields }).then(function (j) {
					setBusy(false);
					if (!j.ok) { setErr(j.error || "没存上"); return; }
					if (next) { wbToast("已保存"); setV(function () { const o = {}; base.concat(extra).forEach(function (k) { o[k] = k === "kind" ? v.kind : ""; }); return o; }); return; }
					props.close(j.record && j.record.name);
				});
			};
			const title = isNew ? (kind === "opp" ? "新增" + (v.kind || "") + "机会" : "新增客资") : "编辑" + wbL(cfg, kind, kind === "opp" ? "机会" : "客资");
			return h(WbSheet, { title: title, close: function () { props.close(null); },
				tools: h(React.Fragment, null,
					isNew ? h("button", { type: "button", className: "wb-btn", disabled: busy, onClick: function () { save(true); } }, "保存并添加下一个") : null,
					h("button", { type: "button", className: "wb-btn main", disabled: busy, onClick: function () { save(false); } }, busy ? "正在保存…" : "确定")) },
				err ? h("div", { className: "wb-err", style: { margin: 0 } }, err) : null,
				kind === "opp" ? h("div", { className: "wb-h", style: { fontSize: 13 } }, "基本信息") : null,
				h("div", { className: "wb-form" }, keys.filter(function (k) { return base.indexOf(k) >= 0; }).map(field)),
				kind === "opp" ? h("button", { type: "button", style: { color: "var(--accent)", fontSize: 12.5, alignSelf: "flex-start" }, onClick: function () { setMore(!more); } }, more ? "收起详细信息 ▴" : "展开填写详细信息 ▾") : null,
				more && extra.length ? h(React.Fragment, null, kind === "opp" ? h("div", { className: "wb-h", style: { fontSize: 13 } }, "详细信息") : null,
					h("div", { className: "wb-form" }, keys.filter(function (k) { return base.indexOf(k) < 0; }).map(field))) : null,
				!admin ? h("div", { className: "wb-muted", style: { fontSize: 12 } }, "跟进人、接待人和状态由管理员分配；你新建的，跟进人就是你。") : null);
		}
		function WbRecord(props) {
			const cfg = props.cfg;
			const kind = props.kind;
			const h = React.createElement;
			const [j, setJ] = React.useState(null);
			const [edit, setEdit] = React.useState(false);
			const [tab, setTab] = React.useState("rec");
			const [adding, setAdding] = React.useState(false);
			const [note, setNote] = React.useState("");
			const [types, setTypes] = React.useState([]);
			const [next, setNext] = React.useState("");
			const [visited, setVisited] = React.useState(false);
			const [find, setFind] = React.useState("");
			const [busy, setBusy] = React.useState("");
			const [lose, setLose] = React.useState(null);
			const [loseResult, setLoseResult] = React.useState("");
			const load = function () { return wbCall(kind + "_get", { name: props.name }).then(setJ); };
			React.useEffect(function () { load(); }, [props.name]);
			const act = function (what, route, body, after) {
				setBusy(what);
				return wbCall(route, body).then(function (r) {
					setBusy("");
					if (!r.ok) { wbToast(r.error || "没做成"); return r; }
					if (after) after(r);
					props.changed();
					if (r.record) setJ({ ok: true, record: r.record, notes: r.notes || (j && j.notes) || [] }); else load();
					return r;
				});
			};
			if (!j) return h(WbSheet, { title: "…", close: props.close }, h("div", { className: "wb-muted" }, "正在读取…"));
			if (!j.ok) return h(WbSheet, { title: "", close: props.close }, h("div", { className: "wb-err" }, j.error));
			const r = j.record;
			const st = (cfg[kind + "_states"] || {});
			const admin = !!(cfg.me && cfg.me.admin);
			if (edit) return h(WbForm, { cfg: cfg, kind: kind, rec: r, close: function (name) { setEdit(false); if (name) { props.changed(); load(); } } });
			const isLost = r.state === st.lost || r.state === st.review;
			const nc = wbDT(r.next_contact);
			const overdue = !!r.next_contact && wbIsPast(r.next_contact) && (st.open || []).indexOf(r.state) >= 0;
			const idle = wbAgo(r.last_contact || r.added_at);
			const fv = function (k) { const x = r[k]; return x == null || x === "" ? h("span", { className: "wb-emptyc" }, "暂无") : String(x); };
			const kv = function (pairs) { return h("div", { className: "wb-fields" }, pairs.map(function (p, i) { return h("div", { key: i, className: p[2] ? "wide" : "" }, h("span", null, p[0]), h("b", null, p[1])); })); };
			const openNew = function () { setNext(""); setAdding(true); };
			const acts = h("div", { className: "wb-acts" },
				r.can_edit ? h("button", { type: "button", className: "wb-btn", onClick: function () { setEdit(true); } }, "编辑") : null,
				!isLost ? h("button", { type: "button", className: "wb-btn danger", onClick: function () { setLose(""); } }, kind === "opp" ? "流失/删除" : "流失") : null,
				isLost && admin && r.state === st.review ? h("button", { type: "button", className: "wb-btn danger", onClick: function () { act("lose", kind + "_lose", { name: r.name, reason: r.lost_reason || "确认流失" }); } }, "确认流失") : null,
				isLost && admin ? h("button", { type: "button", className: "wb-btn", onClick: function () { act("back", kind + "_lose", { name: r.name, back: true }); } }, "改回跟进") : null,
				kind === "lead" && admin ? h("button", { type: "button", className: "wb-btn", onClick: function () { setEdit(true); } }, "分配") : null,
				kind === "opp" && !r.booking && !isLost ? h("button", { type: "button", className: "wb-btn main", disabled: !!busy, onClick: function () {
					act("convert", "opp_convert", { name: r.name }, function (x) { wbToast("已生成订单，在「订单管理」和「今天」里都能看到"); if (props.go) props.go("orders", { open: x.booking }); });
				} }, busy === "convert" ? "正在生成…" : "生成订单") : null,
				kind === "opp" && r.booking ? h("button", { type: "button", className: "wb-btn", onClick: function () { if (props.go) props.go("orders", { open: r.booking }); } }, "查看订单") : null,
				kind === "lead" && !r.opportunity && !isLost ? h("button", { type: "button", className: "wb-btn main", disabled: !!busy, onClick: function () { act("convert", "lead_convert", { name: r.name }, function () { wbToast("已生成机会"); }); } }, "生成机会") : null);
			// company-workbench-crm-v1 (BIGDAY, 2026-12-04: 「流失的结果 比如它嫌太贵 流失的原因 … 方便我们后续再看怎么去改进」): where the customer
			// went, and why (pick one or write it), for looking back later.
			const loseBox = lose != null ? h("div", { className: "wb-adv", style: { flexWrap: "wrap" } }, "流失结果",
				h("select", { className: "wb-sel", value: loseResult, "aria-label": "流失结果", onChange: function (e) { setLoseResult(e.target.value); } },
					[h("option", { key: "", value: "" }, "选一个")].concat((cfg.lost_results || ["签了别家", "取消了", "改期", "联系不上", "其他"]).map(function (x) { return h("option", { key: x, value: x }, x); }))),
				"原因",
				h("input", { className: "wb-sel", style: { minWidth: 180, backgroundImage: "none" }, value: lose, list: "wb-lost-reasons", placeholder: "比如：嫌太贵", "aria-label": "流失原因", onChange: function (e) { setLose(e.target.value); } }),
				h("datalist", { id: "wb-lost-reasons" }, (cfg.lost_reasons || []).map(function (x) { return h("option", { key: x, value: x }); })),
				h("button", { type: "button", className: "wb-btn main", disabled: !lose.trim(), onClick: function () { act("lose", kind + "_lose", { name: r.name, reason: lose.trim(), result: loseResult }).then(function () { setLose(null); setLoseResult(""); }); } }, admin ? "确认流失" : "提交审核"),
				h("button", { type: "button", className: "wb-btn", onClick: function () { setLose(null); } }, "取消")) : null;
			const lostInfo = isLost && (r.lost_result || r.lost_reason) ? h("div", { className: "wb-infobar", style: { color: "var(--red)" } },
				h("span", null, "流失结果：", h("b", null, r.lost_result || "—")), h("span", null, "原因：", h("b", null, r.lost_reason || "—"))) : null;
			const notes = (j.notes || []).filter(function (n) { return !find || (n.text + (n.who_name || "")).indexOf(find) >= 0; });
			const addForm = adding ? h("div", { className: "wb-sec", style: { border: ".5px solid var(--b2)", borderRadius: 10, padding: 12 } },
				h("div", { className: "wb-form", style: { gridTemplateColumns: "1fr" } }, h("label", null, "新增记录", h("textarea", { value: note, placeholder: "请输入沟通内容", onChange: function (e) { setNote(e.target.value); } }))),
				h("div", { style: { fontSize: 12, color: "var(--ink2)" } }, "沟通类型"),
				h("div", { className: "wb-types" }, (cfg.note_types || []).map(function (t) { const on = types.indexOf(t) >= 0; return h("button", { key: t, type: "button", className: on ? "on" : "", onClick: function () { setTypes(on ? types.filter(function (x) { return x !== t; }) : types.concat([t])); } }, t); })),
				h("div", { style: { display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 12, color: "var(--ink2)" } },
					"下次跟进", h("input", { type: "datetime-local", value: next, style: { width: 200, height: 28, border: ".5px solid var(--b2)", borderRadius: 7, padding: "0 6px", background: "var(--base)" }, onChange: function (e) { setNext(e.target.value); } }),
					next ? null : h("span", { className: "wb-muted" }, "不填就按节奏排（第一次后 2 天，第二次后 3 天，之后每周）"),
					kind === "opp" ? h("label", { style: { display: "inline-flex", alignItems: "center", gap: 5 } }, h("input", { type: "checkbox", checked: visited, onChange: function (e) { setVisited(e.target.checked); } }), "这次已到店") : null),
				h("div", { className: "wb-acts", style: { justifyContent: "flex-end" } },
					h("button", { type: "button", className: "wb-btn", onClick: function () { setAdding(false); } }, "取消"),
					h("button", { type: "button", className: "wb-btn", onClick: function () { setNote(""); setTypes([]); setVisited(false); } }, "重置"),
					h("button", { type: "button", className: "wb-btn main", disabled: !note.trim() || !!busy, onClick: function () {
						act("note", kind + "_follow", { name: r.name, note: note, types: types, next_contact: next ? next.replace("T", " ") : "", visited: visited }, function () { setNote(""); setTypes([]); setVisited(false); setAdding(false); });
					} }, busy === "note" ? "正在记…" : "确定"))) : null;
			const recPanel = h("div", { className: "wb-sec" },
				h("div", { className: "wb-ptabs" }, [["rec", kind === "lead" ? "跟进记录(" + (j.notes || []).length + ")" : "记录"], ["plan", "计划"]].concat(kind === "opp" ? [["sms", "短信记录"]] : []).map(function (t) {
					return h("button", { key: t[0], type: "button", className: tab === t[0] ? "on" : "", onClick: function () { setTab(t[0]); } }, t[1]);
				})),
				tab === "rec" ? h(React.Fragment, null,
					h("div", { style: { display: "flex", gap: 8 } }, h("span", { className: "wb-search", style: { flex: 1 } }, wbI("search", 14), h("input", { value: find, placeholder: "关键字", onChange: function (e) { setFind(e.target.value); } })),
						r.can_edit ? h("button", { type: "button", className: "wb-btn main", "aria-label": "新增记录", onClick: openNew }, wbI("plus", 13), "新增") : null),
					addForm,
					notes.length ? h("div", { className: "wb-tl" }, notes.map(function (n, i) {
						const d = wbDT(n.at);
						return h("div", { key: i }, h("span", { className: "av" }, (n.who_name || "?").slice(0, 1)),
							h("div", { className: "bx" }, h("div", { className: "who" }, h("b", null, n.who_name || "旧系统"), d ? d.d.replace(/\//g, "-") + " " + d.t : "", (n.types || []).map(function (t) { return h("span", { key: t, className: "wb-pill" }, t); }),
								n.from_lead ? h("span", { className: "wb-pill grey", title: "生成机会之前，在客资里写的" }, "客资时") : null),
								h("div", { className: "tx" }, n.text)));
					})) : h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "还没有记录"))
					: tab === "plan" ? (nc ? h("div", { className: "wb-plan" + (overdue ? " late" : "") }, h("b", null, "客户跟进"), h("span", null, nc.d + " " + nc.t), overdue ? h("span", { style: { color: "var(--red)" } }, "已超期") : null,
						h("small", null, (r.followers_names || "") + " · 来自下次跟进时间")) : h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "没有计划。写沟通记录时定下次跟进，就会出现在这里。"))
						: h(WbEmpty, { icon: "msg", title: "暂未设置短信模板", note: "短信通知（预约到店、订单确认、纪念日祝福）还没有开通。" }));
			if (kind === "lead") {
				const a = r.state === st["new"] ? wbAgo(r.added_at) : null;
				return h(WbSheet, { title: (r.customer || r.phone || r.name), close: props.close },
					h("div", { className: "wb-headcard" }, h("div", { style: { display: "flex", gap: 8, alignItems: "center" } }, h("span", { className: "nm" }, r.customer || "暂无"), h("span", { className: "wb-pill" }, r.state || "—")),
						h("div", { className: "ln wb-num" }, r.phone || "暂无联系方式")),
					acts, loseBox, lostInfo,
					h("div", { className: "wb-sec" }, h("div", { className: "hd" }, "客户信息"),
						kv([["宴会类型", fv("kind")], ["客资来源", fv("source")], ["添加日期", fv("added_at")], ["访问信息", r.visit ? wbVisit(r.visit) : h("span", { className: "wb-emptyc" }, "——")],
							["来源说明", fv("source_note"), true], ["群名", fv("group_name"), true], ["跟进人", r.followers_names || h("span", { style: { color: "var(--red)" } }, (r.state || "待分配") + (a ? " (" + a.text + ")" : ""))], ["图片附件", h("span", { className: "wb-emptyc" }, "暂无")], ["备注信息", fv("note"), true]])),
					recPanel);
			}
			const venueHall = [r.venue, r.hall].filter(Boolean).join(" ");
			return h(WbSheet, { title: r.title || r.customer || r.name, close: props.close },
				h("div", { className: "wb-infobar" },
					h("span", null, r.event_date ? String(r.event_date).replace(/-/g, "/") : "日期待定"), h("span", null, venueHall || "场地待定"),
					h("span", null, "状态：", h("b", { className: isLost ? "red" : "blue" }, r.state || "—")),
					h("span", { className: "orange" }, "到店情况：" + (r.category === cfg.visited ? "已到店" : "未到店") + (r.visit_at ? "(预计到店时间:" + String(r.visit_at).slice(0, 16) + ")" : "(预计到店时间:暂无)")),
					h("span", { className: r.tags ? "" : "wb-emptyc" }, "标签：" + (r.tags || "添加"))),
				h("div", { className: "wb-headcard" },
					h("span", { className: "nm" + (r.customer ? "" : " na") }, r.customer || "暂无"),
					h("div", { className: "ln" }, h("span", { className: "wb-num" }, r.phone || "暂无联系方式"), "|", h("span", null, r.kind || "—"), "|", h("span", null, "跟进人：" + (r.followers_names || "—")),
						idle && (st.open || []).indexOf(r.state) >= 0 ? h("span", { className: "wb-pill red" }, "已有" + idle.d + "天" + idle.h + "小时未跟进") : null,
						nc ? h("span", null, "下次跟进时间：" + nc.d) : null, overdue ? h("span", { style: { color: "var(--red)" } }, "已超期") : null)),
				h("div", { className: "wb-sec" }, h("div", { className: "hd" }, "主要信息", acts), loseBox, lostInfo,
					kv([["宴会日期", r.event_date ? String(r.event_date).replace(/-/g, "/") + (r.slot ? " " + r.slot : "") : h("span", { className: "wb-emptyc" }, "暂无")], ["宴会场地", venueHall || h("span", { className: "wb-emptyc" }, "暂无")],
						["新郎称呼", fv("groom")], ["新郎电话", fv("groom_phone")], ["新娘称呼", fv("bride")], ["新娘电话", fv("bride_phone")], ["预算", fv("budget")],
						["来源选择", r.source ? r.source + (r.source_note ? "（" + r.source_note + "）" : "") : h("span", { className: "wb-emptyc" }, "暂无")], ["群名", fv("group_name")], ["策划师", fv("planner"), true],
						["关联案例", h("span", { className: "wb-emptyc" }, "还没有关联")], ["添加日期", r.added_at ? String(r.added_at).replace(/-/g, "/") : h("span", { className: "wb-emptyc" }, "暂无")]])),
				h("div", { className: "wb-sec" }, h("div", { className: "hd" }, "更多信息"),
					kv([["宴会桌数", fv("tables")], ["场景", fv("scene")], ["新郎行业", fv("groom_job")], ["新娘行业", fv("bride_job")], ["其他联系方式", fv("other_contact")], ["来宾说明", fv("guests_note"), true]])),
				h("div", { className: "wb-sec" }, h("div", { className: "hd" }, "客户喜好"), h("div", { className: "wb-cards4", style: { padding: 0, gridTemplateColumns: "repeat(3, minmax(0,1fr))" } },
					[["浏览记录", 0], ["TA标记的喜好", 0], ["销售记录的喜好", 0]].map(function (x) { return h("div", { key: x[0] }, x[0], h("b", { className: "wb-num" }, String(x[1]))); }))),
				recPanel);
		}
		// ---- 客户跟进 / 按人统计 company-workbench-crm-v1 (BIGDAY, 2026-12-04: 「待分配的这些人员和那个跟进客户是可以合二为一的」
		// 「有点像你前面那个订单的那个地方」「每个小朋友的手里现在在跟进几台客户」) ----
		const WB_CRM_STAGES = ["new", "todo", "doing", "visited", "won"];
		function WbCrmSteps(props) {
			const h = React.createElement;
			const c = props.c;
			if (c.stage === "lost" || c.stage === "review") {
				return h("span", { className: "wb-crm-lost" }, h("b", null, c.stage_name), c.lost_result || c.lost_reason ? h("small", null, [c.lost_result, c.lost_reason].filter(Boolean).join(" · ")) : null);
			}
			return h("span", { className: "wb-crm-st", title: c.stage_name },
				h("span", { className: "dots", "aria-hidden": true }, WB_CRM_STAGES.map(function (k, i) { return h("i", { key: k, className: i < c.stage_index ? "d" : i === c.stage_index ? "n" : "" }); })),
				h("b", { className: c.stage === "won" ? "won" : c.stage === "new" ? "new" : "" }, c.stage_name));
		}
		function WbCrm(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const admin = !!(cfg.me && cfg.me.admin);
			const [view, setView] = React.useState("open");
			const [stage, setStage] = React.useState("");
			const [overdue, setOverdue] = React.useState(false);
			const [who, setWho] = React.useState("");
			const [source, setSource] = React.useState("");
			const [qIn, setQIn] = React.useState("");
			const [q, setQ] = React.useState("");
			const [page, setPage] = React.useState(1);
			const [size, setSize] = wbKeep("crm-size", 30);
			const [data, setData] = React.useState(null);
			const [open, setOpen] = React.useState(null);
			const [form, setForm] = React.useState(null);
			const [round, setRound] = React.useState(0);
			React.useEffect(function () {
				const w = props.want || {};
				if (w.who != null) { setWho(w.who); setPage(1); }
				if (w.stage) { setView("open"); setStage(w.stage); setPage(1); }
				if (w.open && w.kind) setOpen({ kind: w.kind, name: w.open });
			}, [props.want]);
			React.useEffect(function () { const t = setTimeout(function () { setQ(qIn); setPage(1); }, 300); return function () { clearTimeout(t); }; }, [qIn]);
			React.useEffect(function () {
				let live = true;
				wbCall("crm_list", { view: view, stage: stage, who: who, source: source, q: q, overdue: overdue || undefined, page: page, size: size }).then(function (j) { if (live) setData(j); });
				return function () { live = false; };
			}, [view, stage, who, source, q, overdue, page, size, round]);
			const counts = (data && data.counts) || {};
			const stages = (data && data.stages) || [];
			const rows = (data && data.rows) || [];
			const empty = h("span", { className: "wb-emptyc" }, "—");
			const pickView = function (v) { setView(v); setStage(""); setOverdue(false); setPage(1); };
			const table = h("table", { className: "wb-crm" },
				h("thead", null, h("tr", null, ["序号", "客户 · 群名", "进度", "来源", "跟进人", wbL(cfg, "crm.when", "日期 · 地点"), "最近跟进", "下次跟进"].map(function (c) { return h("th", { key: c }, c); }))),
				h("tbody", null, rows.map(function (c, i) {
					const last = wbDT(c.last_contact);
					const nc = wbDT(c.next_contact);
					return h("tr", { key: c.kind + c.name, onClick: function () { setOpen({ kind: c.kind, name: c.name }); } },
						h("td", { className: "idx wb-num" }, String((data.page - 1) * data.size + i + 1)),
						h("td", null, h("div", { className: "wb-ell", style: { fontWeight: 500 } }, c.customer),
							c.group_name ? h("div", { className: "sub wb-ell", title: "群名：" + c.group_name }, "群 · " + c.group_name) : c.phone ? h("div", { className: "sub wb-num" }, c.phone) : c.kind_word ? h("div", { className: "sub" }, c.kind_word) : null),
						h("td", null, h(WbCrmSteps, { c: c })),
						h("td", null, c.source ? h("div", { className: "wb-ell" }, c.source) : empty, c.source_note ? h("div", { className: "sub wb-ell", title: c.source_note }, c.source_note) : null),
						h("td", null, c.followers_names ? h("div", { className: "wb-ell2", title: c.followers_names }, c.followers_names) : h("span", { style: { color: "var(--red)" } }, "没人跟")),
						h("td", null, c.event_date ? h("div", { className: "wb-num" }, String(c.event_date).replace(/-/g, "/")) : empty, c.venue ? h("div", { className: "sub wb-ell", title: c.venue }, c.venue) : null),
						h("td", { style: { minWidth: 120 } }, c.last_note ? h("div", { className: "wb-ell2", title: c.last_note }, c.last_note) : empty,
							c.last_note && (c.last_by_name || last) ? h("div", { className: "sub" }, [c.last_by_name, last ? last.d.slice(5) + (last.t ? " " + last.t : "") : ""].filter(Boolean).join(" · ")) : null),
						h("td", null, nc ? h("div", { className: "wb-num", style: c.overdue ? { color: "var(--red)" } : null }, nc.d.slice(5) + (nc.t ? " " + nc.t : "")) : empty, c.overdue ? h("div", { className: "sub", style: { color: "var(--red)" } }, "已超期") : null));
				})));
			const viewTotal = view === "won" ? counts.won : view === "lost" ? counts.lost : view === "all" ? counts.all : counts.open;
			return h(React.Fragment, null,
				h("div", { className: "wb-filters" }, h("div", { className: "r1" },
					h("select", { className: "wb-sel", value: view, "aria-label": "看哪些", onChange: function (e) { pickView(e.target.value); } },
						h("option", { value: "open" }, "正在跟进的"), h("option", { value: "won" }, "已签单"), h("option", { value: "lost" }, "已流失"), h("option", { value: "all" }, "全部")),
					h("span", { className: "wb-search", style: { flex: "1 1 150px" } }, wbI("search", 14), h("input", { value: qIn, placeholder: "客户 / 电话 / 群名 / 场地 / 跟进内容", "aria-label": "搜索客户", onChange: function (e) { setQIn(e.target.value); } })),
					h("select", { className: "wb-sel", value: source, "aria-label": "来源", onChange: function (e) { setSource(e.target.value); setPage(1); } },
						[h("option", { key: "", value: "" }, "全部来源")].concat((cfg.sources || []).map(function (s) { return h("option", { key: s, value: s }, s); }))),
					admin ? h("select", { className: "wb-sel", value: who, "aria-label": "跟进人", onChange: function (e) { setWho(e.target.value); setPage(1); } },
						[h("option", { key: "", value: "" }, "全部同事"), h("option", { key: "none", value: "none" }, "没人跟的")].concat(((data && data.people) || []).map(function (p) { return h("option", { key: p.login, value: p.login }, p.name + (p.off_roster ? "·不在花名册" : "") + "（" + p.open + "）"); }))) : null,
					h("span", { className: "end" }, h("button", { type: "button", className: "wb-btn main", onClick: function () { setForm({ kind: "lead" }); } }, wbI("plus", 13), "新增客户")))),
				h("div", { className: "wb-pending" }, h("b", null, "⊙ 待处理"),
					h("button", { type: "button", className: stage === "new" ? "on" : "", onClick: function () { pickView("open"); setStage(stage === "new" ? "" : "new"); } }, "没人跟(", h("span", { className: "wb-num" }, String(counts["new"] || 0)), ")"),
					h("button", { type: "button", className: overdue ? "on" : "", onClick: function () { setView("open"); setStage(""); setOverdue(!overdue); setPage(1); } }, "超期未跟进(", h("span", { className: "wb-num" }, String(counts.overdue || 0)), ")")),
				h("div", { className: "wb-quick", "aria-label": "客户进度快捷筛选" },
					h("button", { type: "button", className: "lead" + (view === "open" && !stage && !overdue ? " on" : ""), onClick: function () { pickView("open"); } }, "在跟(" + String(counts.open || 0) + ")："),
					stages.filter(function (s) { return WB_CRM_STAGES.indexOf(s.id) >= 0 && s.id !== "won"; }).map(function (s) {
						return h("button", { key: s.id, type: "button", className: view === "open" && stage === s.id ? "on" : "", onClick: function () { setView("open"); setOverdue(false); setStage(stage === s.id ? "" : s.id); setPage(1); } }, s.name, h("b", { className: "wb-num" }, String(counts[s.id] || 0)));
					}),
					h("button", { type: "button", className: view === "won" ? "on" : "", onClick: function () { pickView("won"); } }, "已签单", h("b", { className: "wb-num" }, String(counts.won || 0))),
					h("button", { type: "button", className: view === "lost" ? "on" : "", onClick: function () { pickView("lost"); } }, "已流失", h("b", { className: "wb-num" }, String(counts.lost || 0)))),
				h("div", { className: "wb-result" }, "共 ", h("span", { className: "wb-num" }, data && data.ok ? String(data.total) : "—"), " " + wbL(cfg, "crm.unit", "个客户"),
					h("span", { className: "wb-muted", style: { marginLeft: 8 } }, "客资和机会在同一张表：一行一" + wbL(cfg, "crm.one", "个客户") + "，点开看详情和每次的跟进记录")),
				h("div", { className: "wb-tbl" }, !data ? h("div", { className: "wb-empty" }, "正在读取…") : !data.ok ? h("div", { className: "wb-err" }, data.error)
					: !rows.length ? h(WbEmpty, { icon: "people", title: viewTotal ? "没有符合条件的客户" : "暂无数据" }) : table),
				data && data.ok && data.total > 0 ? h(WbPager, { total: data.total, page: data.page, size: data.size, sizes: WB_SIZES, go: setPage, resize: function (s) { setSize(s); setPage(1); } }) : null,
				open ? h(WbRecord, { cfg: cfg, kind: open.kind, name: open.name, go: props.go, close: function () { setOpen(null); }, changed: function () { setRound(function (x) { return x + 1; }); } }) : null,
				form ? h(WbForm, { cfg: cfg, kind: form.kind, close: function (name) { const k = form.kind; setForm(null); if (name) { setRound(function (x) { return x + 1; }); setOpen({ kind: k, name: name }); } } }) : null);
		}
		function WbTeam(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const [j, setJ] = React.useState(null);
			const [openP, setOpenP] = React.useState("");
			const [rec, setRec] = React.useState(null);
			const [round, setRound] = React.useState(0);
			React.useEffect(function () { let live = true; wbCall("team", {}).then(function (x) { if (live) setJ(x); }); return function () { live = false; }; }, [round]);
			if (!j) return h("div", { className: "wb-empty" }, "正在数…");
			if (!j.ok) return h("div", { className: "wb-err" }, j.error);
			const ppl = j.people || [];
			const max = Math.max.apply(null, [1].concat(ppl.map(function (p) { return p.customers_n + p.orders_n; })));
			const t = j.totals || {};
			const go = function (where, want) { if (props.go) props.go(where, want); };
			const cols = ["同事", "在跟客户", "待跟进", "跟进中", "已到店", "超期", "本月签单", "在手订单", "近 " + (j.days || 7) + " 天改过", "手上一共"];
			return h(React.Fragment, null,
				h("div", { className: "wb-team-sum" },
					h("span", null, "在跟客户 ", h("b", { className: "wb-num" }, String(t.customers || 0))), h("span", null, "在手订单 ", h("b", { className: "wb-num" }, String(t.orders || 0))),
					h("span", { style: t.overdue ? { color: "var(--red)" } : null }, "超期未跟 ", h("b", { className: "wb-num" }, String(t.overdue || 0))),
					j.admin ? h("button", { type: "button", className: "wb-link", onClick: function () { go("sales", { tab: "follow", who: "none" }); } }, "没人跟的 ", h("b", { className: "wb-num" }, String(j.unassigned_n || 0)), " ›") : null,
					h("span", { className: "wb-muted" }, j.admin ? "派单时看「手上一共」，分得平均一些；点一行看他手上每一" + wbL(cfg, "crm.one", "个客户") + "和每一场" : "你手上的客户和订单")),
				h("div", { className: "wb-tbl" }, h("table", { className: "wb-team" },
					h("thead", null, h("tr", null, cols.map(function (c) { return h("th", { key: c }, c); }))),
					h("tbody", null, ppl.map(function (p) {
						const on = openP === p.login;
						const bar = h("span", { className: "wb-team-bar", title: p.customers_n + " " + wbL(cfg, "crm.unit", "个客户") + " + " + p.orders_n + " 场" },
							h("i", { className: "c", style: { width: Math.round(p.customers_n * 100 / max) + "%" } }), h("i", { className: "o", style: { width: Math.round(p.orders_n * 100 / max) + "%" } }));
						const main = h("tr", { key: p.login, className: on ? "on" : "", onClick: function () { setOpenP(on ? "" : p.login); } },
							h("td", null, h("b", null, p.name), p.off_roster ? h("div", { className: "sub", title: "旧系统里的跟进人名字，花名册上没有这个人：在「同事」里加上他，或把他的客户分给别人" }, "不在花名册") : null),
							h("td", { className: "wb-num" }, String(p.customers_n)),
							h("td", { className: "wb-num" }, String(p.by_stage.todo || 0)), h("td", { className: "wb-num" }, String(p.by_stage.doing || 0)), h("td", { className: "wb-num" }, String(p.by_stage.visited || 0)),
							h("td", { className: "wb-num", style: p.overdue_n ? { color: "var(--red)" } : null }, String(p.overdue_n)), h("td", { className: "wb-num" }, String(p.won_month)),
							h("td", { className: "wb-num" }, String(p.orders_n)), h("td", { className: "wb-num" }, String(p.updated_n || 0)), h("td", null, bar));
						if (!on) return main;
						const sub = h("tr", { key: p.login + "-sub", className: "wb-team-sub" }, h("td", { colSpan: cols.length },
							h("div", { className: "cols" },
								h("div", null, h("div", { className: "hd" }, "在跟的客户（" + p.customers.length + "）", h("button", { type: "button", className: "wb-link", onClick: function () { go("sales", { tab: "follow", who: p.login }); } }, "在客户跟进里看 ›")),
									p.customers.length ? p.customers.map(function (c) {
										const nc = wbDT(c.next_contact);
										return h("button", { key: c.kind + c.name, type: "button", className: "it", onClick: function () { setRec({ kind: c.kind, name: c.name }); } },
											h("span", { className: "nm" }, c.customer), h("span", { className: "st" }, c.stage_name), h("span", { className: "dt wb-num", style: c.overdue ? { color: "var(--red)" } : null }, nc ? nc.d.slice(5) : "—"));
									}) : h("div", { className: "wb-muted" }, "没有")),
								h("div", null, h("div", { className: "hd" }, "在手的订单（" + p.orders.length + "）"),
									p.orders.length ? p.orders.map(function (o) {
										return h("button", { key: o.id, type: "button", className: "it", onClick: function () { go("orders", { open: o.id }); } },
											h("span", { className: "dt wb-num" }, String(o.date || "").slice(5).replace("-", "/")), h("span", { className: "nm" }, o.title + (o.where ? " · " + o.where : "")), h("span", { className: "st" }, o.stage_name + (o.roles ? " · " + o.roles : "")));
									}) : h("div", { className: "wb-muted" }, "没有")),
								h("div", null, h("div", { className: "hd" }, "近 " + (j.days || 7) + " 天改过的订单（" + (p.updated || []).length + "）"),
									(p.updated || []).length ? p.updated.map(function (o) {
										return h("button", { key: o.id, type: "button", className: "it", title: o.last_what, onClick: function () { go("orders", { open: o.id }); } },
											h("span", { className: "dt wb-num" }, String(o.date || "").slice(5).replace("-", "/")), h("span", { className: "nm" }, o.title), h("span", { className: "st" }, o.changes + " 处 · " + String(o.last_at || "").slice(5, 10).replace("-", "/")));
									}) : h("div", { className: "wb-muted" }, "没有")))));
						return h(React.Fragment, { key: p.login }, main, sub);
					})))),
				rec ? h(WbRecord, { cfg: cfg, kind: rec.kind, name: rec.name, go: props.go, close: function () { setRec(null); }, changed: function () { setRound(function (x) { return x + 1; }); } }) : null);
		}
		// ---- pictures from this computer company-workbench-crm-v1 (BIGDAY, 2026-12-04, B8: 「你直接新增物品就直接上传了」) ----
		// Made smaller here (2560 px, and a 640 px copy for lists) so a phone photo of 10 MB goes up as one of a few hundred KB.
		function wbReadPhoto(file) {
			return new Promise(function (resolve, reject) {
				if (!file || (!/^image\//.test(file.type || "") && !/\.(jpe?g|png|webp|gif)$/i.test(file.name || ""))) { reject(new Error("只收图片（JPG、PNG、WebP、GIF）")); return; }
				const url = URL.createObjectURL(file);
				const img = new Image();
				img.onload = function () {
					const w = img.naturalWidth;
					const hh = img.naturalHeight;
					const draw = function (max, q) {
						const s = Math.min(1, max / Math.max(w, hh, 1));
						const c = document.createElement("canvas");
						c.width = Math.max(1, Math.round(w * s));
						c.height = Math.max(1, Math.round(hh * s));
						c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
						return c.toDataURL("image/jpeg", q).split(",")[1];
					};
					try { resolve({ file: draw(2560, 0.88), thumb: draw(640, 0.8), width: w, height: hh, filename: file.name || "photo.jpg" }); }
					catch (err) { reject(err); }
					finally { URL.revokeObjectURL(url); }
				};
				img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("这张照片读不出来（iPhone 的 HEIC 请先导出成 JPG）")); };
				img.src = url;
			});
		}
		// One picture after another to a route ({file, thumb, width, height, filename} added to body); progress(i, n).
		function wbSendPhotos(files, route, body, progress) {
			const list = Array.prototype.slice.call(files || []);
			let last = null;
			let failed = 0;
			return list.reduce(function (pr, f, i) {
				return pr.then(function () {
					if (progress) progress(i + 1, list.length);
					return wbReadPhoto(f).then(function (x) { return wbCall(route, Object.assign({}, body, x)); }).then(function (r) {
						if (r && r.ok) last = r; else { failed += 1; wbToast((r && r.error) || "有一张没传上去"); }
					}, function (err) { failed += 1; wbToast(err.message || "有一张没传上去"); });
				});
			}, Promise.resolve()).then(function () { return { last: last, failed: failed, n: list.length }; });
		}
		// ---- 酒店 company-workbench-hotels-v1 (BIGDAY, 2026-12-04: 「我想展示的是这个酒店的样貌 尺寸 … 能坐多少桌 … 实拍的场景
		// 然后每个厅」) ----
		function WbHotels(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const admin = !!props.admin;
			const [qIn, setQIn] = React.useState("");
			const [q, setQ] = React.useState("");
			const [area, setArea] = React.useState("");
			const [coop, setCoop] = React.useState("");
			const [tables, setTables] = React.useState("");
			const [j, setJ] = React.useState(null);
			const [open, setOpen] = React.useState(null);
			const [form, setForm] = React.useState(null);
			const [bulk, setBulk] = React.useState(false);
			const [round, setRound] = React.useState(0);
			React.useEffect(function () { const t = setTimeout(function () { setQ(qIn); }, 300); return function () { clearTimeout(t); }; }, [qIn]);
			React.useEffect(function () { if (props.add && admin) setForm({}); }, [props.add]);
			React.useEffect(function () { if (props.bulk && admin) setBulk(true); }, [props.bulk]);
			React.useEffect(function () {
				let live = true;
				wbCall("hotel_list", { q: q, area: area, coop: coop, tables: tables }).then(function (x) { if (live) setJ(x); });
				return function () { live = false; };
			}, [q, area, coop, tables, round]);
			const rows = (j && j.rows) || [];
			let grid;
			if (!j) grid = h("div", { className: "wb-empty" }, "正在读取…");
			else if (!j.ok) grid = h("div", { className: "wb-err" }, j.error);
			else if (!rows.length) grid = h(WbEmpty, { icon: "tiles", title: j.all ? "没有符合条件的酒店" : "还没有酒店",
				note: j.all ? "换个区域或桌数看看。" : admin ? "点右上角「新增酒店」：先填酒店和每个厅的尺寸、层高、能坐几桌，保存后在酒店里按「酒店外观」和各厅上传照片。" : "管理员还没有录入酒店资料。" });
			else grid = h("div", { className: "wb-cgrid" }, rows.map(function (x) {
				return h("div", { key: x.name, className: "wb-case wb-hotel" },
					h("button", { type: "button", className: "ph", style: { width: "100%" }, onClick: function () { setOpen(x.name); } }, x.has_image ? h("img", { alt: "", loading: "lazy", src: wbImg("hotel", x.name, "t") }) : wbI("tiles", 28)),
					h("div", { className: "t" }, h("b", null, x.title), x.coop ? h("span", { className: "wb-pill" + (/合作中/.test(x.coop) ? "" : " grey") }, x.coop) : null),
					h("div", { className: "s", title: x.halls_text || "" }, [x.area, x.halls_text || (x.tables_max ? "最多 " + x.tables_max + " 桌" : "")].filter(Boolean).join(" · ") || "还没填厅"));
			}));
			return h("div", { className: "wb-cmain" },
				h("div", { className: "wb-ctool" },
					h("span", { className: "wb-search" }, wbI("search", 14), h("input", { value: qIn, placeholder: "酒店 / 区域 / 厅名", "aria-label": "搜索酒店", onChange: function (e) { setQIn(e.target.value); } })),
					h("select", { className: "wb-sel", value: area, "aria-label": "区域", onChange: function (e) { setArea(e.target.value); } }, [h("option", { key: "", value: "" }, "全部区域")].concat(((j && j.areas) || []).map(function (a) { return h("option", { key: a, value: a }, a); }))),
					h("select", { className: "wb-sel", value: coop, "aria-label": "合作情况", onChange: function (e) { setCoop(e.target.value); } }, [h("option", { key: "", value: "" }, "合作情况")].concat(((j && j.coops) || []).map(function (a) { return h("option", { key: a, value: a }, a); }))),
					h("span", { className: "wb-search", style: { flex: "0 0 112px" } }, h("input", { value: tables, inputMode: "numeric", placeholder: "能坐几桌以上", "aria-label": "能坐几桌以上", onChange: function (e) { setTables(e.target.value.replace(/[^0-9]/g, "")); } })),
					h("span", { className: "cnt" }, "共 ", h("b", { className: "wb-num" }, String((j && j.total) || 0)), " 家"),
					admin ? h("button", { type: "button", className: "wb-btn", title: "很多家酒店一起录：下载录入表，填好再传上来", onClick: function () { setBulk(true); } }, "Excel 导入") : null,
					admin ? h("button", { type: "button", className: "wb-btn main", onClick: function () { setForm({}); } }, wbI("plus", 13), "新增酒店") : null),
				h("div", { className: "wb-scroll" }, grid),
				open ? h(WbHotel, { cfg: cfg, name: open, close: function () { setOpen(null); }, changed: function () { setRound(function (x) { return x + 1; }); },
					edit: admin ? function (rec) { setOpen(null); setForm(rec); } : null }) : null,
				form ? h(WbHotelForm, { cfg: cfg, rec: form.name ? form : null, coops: (j && j.coops) || [], close: function (name) { setForm(null); if (name) { setRound(function (x) { return x + 1; }); setOpen(name); } } }) : null,
				bulk ? h(WbHotelImport, { close: function () { setBulk(false); }, changed: function () { setRound(function (x) { return x + 1; }); } }) : null);
		}
		function WbHotel(props) {
			const h = React.createElement;
			const [j, setJ] = React.useState(null);
			const [big, setBig] = React.useState(null);
			const [busy, setBusy] = React.useState("");
			const [tidy, setTidy] = React.useState(false);
			const pick = React.useRef(null);
			const target = React.useRef("");
			const load = function () { return wbCall("hotel_get", { name: props.name }).then(setJ); };
			React.useEffect(function () { load(); }, [props.name]);
			if (!j) return h(WbSheet, { title: "…", close: props.close }, h("div", { className: "wb-muted" }, "正在读取…"));
			if (!j.ok) return h(WbSheet, { title: "", close: props.close }, h("div", { className: "wb-err" }, j.error));
			const r = j.record;
			const admin = !!j.admin;
			const halls = j.halls || [];
			const names = halls.map(function (x) { return x.hall; });
			const groups = [{ hall: "", label: "酒店外观" }].concat(halls.map(function (x) { return { hall: x.hall, label: x.hall }; }));
			const orphans = (j.photos || []).filter(function (p) { return p.hall && names.indexOf(p.hall) < 0; });
			if (orphans.length) groups.push({ hall: "\u0000other", label: "其他照片" });
			const inGroup = function (g) { return (j.photos || []).filter(function (p) { return g.hall === "\u0000other" ? p.hall && names.indexOf(p.hall) < 0 : p.hall === g.hall; }); };
			const asPic = function (p) { return { key: String(p.idx), width: p.width, height: p.height, alt: p.caption || r.title, thumb: wbImg("hotel", r.name + "~" + p.idx, "t"), src: wbImg("hotel", r.name + "~" + p.idx, "f") }; };
			const all = [];
			groups.forEach(function (g) { inGroup(g).forEach(function (p) { all.push(asPic(p)); }); });
			const upload = function (hall) { target.current = hall; if (pick.current) { pick.current.value = ""; pick.current.click(); } };
			const onFiles = function (e) {
				const files = e.target.files;
				if (!files || !files.length) return;
				wbSendPhotos(files, "hotel_photo", { name: r.name, hall: target.current }, function (i, n) { setBusy("正在上传 " + i + " / " + n + "…"); }).then(function (res) {
					setBusy("");
					if (res.last) { setJ(res.last); if (props.changed) props.changed(); }
					wbToast(res.failed ? "传上去 " + (res.n - res.failed) + " 张，" + res.failed + " 张没传上" : "传好了 " + res.n + " 张");
				});
			};
			const act = function (route, body) { setBusy("…"); wbCall(route, Object.assign({ name: r.name }, body)).then(function (x) { setBusy(""); if (!x.ok) { wbToast(x.error); return; } setJ(x); if (props.changed) props.changed(); }); };
			const num = function (v, unit) { return v || v === 0 ? String(v).replace(/\.0+$/, "") + (unit || "") : ""; };
			const size = function (x) { return [x.length, x.width].every(function (v) { return v; }) ? num(x.length) + " × " + num(x.width) + " 米" : ""; };
			const tbl = function (x) { return x.tables_max ? (x.tables_min && x.tables_min !== x.tables_max ? x.tables_min + "–" + x.tables_max : String(x.tables_max)) + " 桌" : ""; };
			const fv = function (v) { return v ? String(v) : h("span", { className: "wb-emptyc" }, "暂无"); };
			const section = function (g) {
				const ps = inGroup(g);
				const hall = halls.find(function (x) { return x.hall === g.hall; });
				return h("div", { key: g.label, className: "wb-sec" },
					h("div", { className: "hd" }, g.label, hall ? h("span", { className: "wb-muted", style: { fontWeight: 400, fontSize: 12, marginLeft: 8 } }, [size(hall), hall.height ? "层高 " + num(hall.height, " 米") : "", tbl(hall)].filter(Boolean).join(" · ")) : null,
						admin && g.hall !== "\u0000other" ? h("button", { type: "button", className: "wb-btn", style: { marginLeft: "auto" }, disabled: !!busy, onClick: function () { upload(g.hall); } }, wbI("upload", 13), "传照片") : null),
					!ps.length ? h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, admin ? "还没有照片：点「传照片」，可以一次选多张。" : "还没有照片。")
						: tidy ? h("div", { className: "wb-tidy" }, ps.map(function (p) {
							return h("div", { key: p.idx }, h("img", { alt: "", src: wbImg("hotel", r.name + "~" + p.idx, "t") }),
								h("div", { className: "a" }, p.cover ? h("span", { className: "wb-pill" }, "主图") : h("button", { type: "button", className: "wb-link", onClick: function () { act("hotel_cover", { idx: p.idx }); } }, "设为主图"),
									h("button", { type: "button", className: "wb-link", style: { color: "var(--red)" }, onClick: function () { if (window.confirm("删掉这张照片？")) act("hotel_photo_del", { idx: p.idx }); } }, "删除")));
						}))
							: h(WbJustified, { items: ps.map(asPic), open: setBig }));
			};
			const tools = admin ? h("span", { className: "wb-acts" },
				h("button", { type: "button", className: "wb-btn" + (tidy ? " main" : ""), onClick: function () { setTidy(!tidy); } }, tidy ? "整理好了" : "整理照片"),
				h("button", { type: "button", className: "wb-btn", onClick: function () { props.edit(Object.assign({}, r, { halls: halls })); } }, "编辑"),
				h("button", { type: "button", className: "wb-btn danger", onClick: function () { if (window.confirm("删掉「" + r.title + "」和它的照片？")) wbCall("hotel_delete", { name: r.name }).then(function (x) { if (!x.ok) { wbToast(x.error); return; } if (props.changed) props.changed(); props.close(); }); } }, "删除")) : null;
			return h(WbSheet, { title: r.title, close: props.close, tools: tools },
				h("input", { type: "file", accept: "image/*", multiple: true, ref: pick, style: { display: "none" }, onChange: onFiles }),
				busy ? h("div", { className: "wb-infobar" }, busy) : null,
				h("div", { className: "wb-infobar" }, h("span", null, r.area || "区域没写"), r.coop ? h("span", null, "合作情况：", h("b", null, r.coop)) : null, r.kinds ? h("span", null, r.kinds) : null,
					r.tables_max ? h("span", null, "最多 ", h("b", { className: "wb-num" }, String(r.tables_max)), " 桌") : null),
				section(groups[0]),
				h("div", { className: "wb-sec" }, h("div", { className: "hd" }, "宴会厅（" + halls.length + "）"),
					halls.length ? h("div", { className: "wb-tbl", style: { maxHeight: "none" } }, h("table", null,
						h("thead", null, h("tr", null, ["厅名", "尺寸", "层高", "面积", "桌数", "柱子 / 形状", "说明"].map(function (c) { return h("th", { key: c }, c); }))),
						h("tbody", null, halls.map(function (x) {
							return h("tr", { key: x.row || x.hall }, h("td", null, h("b", null, x.hall)), h("td", { className: "wb-num" }, size(x) || "—"), h("td", { className: "wb-num" }, num(x.height, " 米") || "—"),
								h("td", { className: "wb-num" }, num(x.area, " ㎡") || "—"), h("td", { className: "wb-num" }, tbl(x) || "—"), h("td", null, x.shape || "—"), h("td", null, h("div", { className: "wb-ell2", title: x.note || "" }, x.note || "—")));
						})))) : h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, admin ? "还没填厅：点「编辑」，在「宴会厅」表里加。" : "还没填厅。")),
				groups.slice(1).map(section),
				h("div", { className: "wb-sec" }, h("div", { className: "hd" }, "其他信息"),
					h("div", { className: "wb-fields" }, [["地址", fv(r.address), true], ["对接人", fv(r.contact)], ["对接电话", fv(r.contact_phone)], ["场地费用", fv(r.price_note), true], ["说明", fv(r.note), true]].map(function (p, i) {
						return h("div", { key: i, className: p[2] ? "wide" : "" }, h("span", null, p[0]), h("b", { style: { whiteSpace: "pre-wrap" } }, p[1]));
					}))),
				(j.cases || []).length ? h("div", { className: "wb-sec" }, h("div", { className: "hd" }, "在这里做过的案例（" + j.cases.length + "）"),
					h("div", { className: "wb-types" }, j.cases.map(function (c) { return h("span", { key: c.name, className: "wb-tag" }, c.title); }))) : null,
				big ? h(WbViewer, { items: all.map(function (x) { return { key: x.key, src: x.src, alt: x.alt, name: r.title, w: x.width, h: x.height }; }), cur: big, pick: setBig, close: function () { setBig(null); } }) : null);
		}
		// company-workbench-hotels-v2: many hotels at once from one Excel sheet (BIGDAY, 2026-12-04: 「需要一个合适的上传格式」).
		// 下载录入表 (the hotels there already) → fill in Excel / WPS / Numbers → 选填好的表: a preview first, then 导入.
		const WB_HOTEL_WORDS = { area: "区域", address: "地址", coop: "合作情况", kinds: "场地类型", contact: "对接人", contact_phone: "对接电话", price_note: "场地费用", note: "说明" };
		function WbHotelImport(props) {
			const h = React.createElement;
			const [busy, setBusy] = React.useState("");
			const [err, setErr] = React.useState("");
			const [file, setFile] = React.useState(null);
			const [pre, setPre] = React.useState(null);
			const [done, setDone] = React.useState(null);
			const pick = React.useRef(null);
			const download = function () {
				setErr(""); setBusy("正在生成录入表…");
				wbCall("hotel_template", {}).then(function (j) {
					setBusy("");
					if (!j.ok) { setErr(j.error || "没生成出来"); return; }
					const bin = atob(j.file);
					const u8 = new Uint8Array(bin.length);
					for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
					const a = document.createElement("a");
					a.href = URL.createObjectURL(new Blob([u8], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
					a.download = j.filename || "酒店资料录入表.xlsx";
					document.body.appendChild(a); a.click(); a.remove();
					wbToast("录入表下载好了" + (j.hotels ? "，里面已经有现在的 " + j.hotels + " 家酒店" : ""));
				});
			};
			const choose = function (f) {
				if (!f) return;
				if (!/\.xlsx$/i.test(f.name || "")) { setErr("请选 .xlsx 文件（旧的 .xls 先在 Excel / WPS 里另存为 .xlsx）。"); return; }
				setErr(""); setPre(null); setDone(null); setBusy("正在读表…");
				const rd = new FileReader();
				rd.onload = function () {
					const data = String(rd.result || "").split(",")[1] || "";
					setFile({ name: f.name, data: data });
					wbCall("hotel_import", { file: data, dry: true }).then(function (j) { setBusy(""); if (!j.ok) { setErr(j.error || "没读出来"); return; } setPre(j); });
				};
				rd.onerror = function () { setBusy(""); setErr("文件没读出来，请重新选一次。"); };
				rd.readAsDataURL(f);
			};
			const run = function () {
				setErr(""); setBusy("正在导入…");
				wbCall("hotel_import", { file: file.data, dry: false }).then(function (j) {
					setBusy("");
					if (!j.ok) { setErr(j.error || "没导进去"); return; }
					setDone(j);
					if (props.changed) props.changed();
				});
			};
			const c = (pre && pre.counts) || {};
			const todo = (c.new || 0) + (c.update || 0);
			const act = { "new": "新增", "update": "更新", "same": "没变" };
			return h(WbSheet, { title: "Excel 批量录入酒店", close: props.close,
				tools: pre && !done && todo ? h("button", { type: "button", className: "wb-btn main", disabled: !!busy, onClick: run }, busy || "确认导入 " + todo + " 家") : null },
				h("div", { className: "wb-infobar" }, "① 下载录入表（里面已经有现在的酒店，可以直接改）→ ② 在 Excel / WPS / Numbers 里填：「酒店」页一行一家，「宴会厅」页一行一个厅 → ③ 选填好的表，先看预览，没问题再导入。按酒店名称和厅名对上，空着的格子不改，不会删任何东西；照片导入后在酒店里按外观和每个厅传。"),
				err ? h("div", { className: "wb-err", style: { margin: 0 } }, err) : null,
				h("div", { className: "wb-imp-acts" },
					h("button", { type: "button", className: "wb-btn", disabled: !!busy, onClick: download }, wbI("exp", 13), "下载录入表"),
					h("button", { type: "button", className: "wb-btn main", disabled: !!busy, onClick: function () { if (pick.current) pick.current.click(); } }, wbI("upload", 13), file ? "换一张表" : "选填好的表"),
					file ? h("span", { className: "wb-muted" }, file.name) : null,
					busy ? h("span", { className: "wb-muted" }, busy) : null,
					h("input", { ref: pick, type: "file", accept: ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", style: { display: "none" }, "aria-label": "选择录入表",
						onChange: function (e) { const f = e.target.files && e.target.files[0]; e.target.value = ""; choose(f); } })),
				done ? h("div", { className: "wb-imp-sum" }, h("b", null, "导入好了：" + done.done + " 家"),
					(done.failed || []).length ? h("div", { className: "wb-err", style: { margin: "6px 0 0" } }, "没导进去的：" + done.failed.join("；")) : null,
					h("div", { className: "wb-muted" }, "接下来在每家酒店里按「酒店外观」和各个厅传照片。"),
					h("button", { type: "button", className: "wb-btn", style: { marginTop: 8 }, onClick: props.close }, "完成")) : null,
				pre && !done ? h("div", { className: "wb-imp-sum" },
					h("b", null, "新增 " + (c.new || 0) + " 家、更新 " + (c.update || 0) + " 家、没变 " + (c.same || 0) + " 家"),
					h("span", { className: "wb-muted" }, "；新加 " + (c.halls_new || 0) + " 个厅、改了 " + (c.halls_changed || 0) + " 个厅"),
					!todo ? h("div", { className: "wb-muted" }, "表里的内容和系统里的一样，没有要导入的。") : null) : null,
				pre && !done && (pre.problems || []).length ? h("div", { className: "wb-imp-bad" }, h("b", null, "有 " + pre.problems.length + " 处没读懂（这些格子不会导入，改好可以再传一次）："),
					pre.problems.slice(0, 50).map(function (x, i) { return h("div", { key: i }, x); }), pre.problems.length > 50 ? h("div", null, "……还有 " + (pre.problems.length - 50) + " 处") : null) : null,
				pre && !done ? h("div", { className: "wb-tbl", style: { maxHeight: "none" } }, h("table", null,
					h("thead", null, h("tr", null, ["酒店", "怎么处理", "厅", "改了什么"].map(function (x) { return h("th", { key: x }, x); }))),
					h("tbody", null, (pre.hotels || []).map(function (x) {
						const what = x.fields.map(function (k) { return WB_HOTEL_WORDS[k] || k; }).concat(x.halls_new ? ["新加 " + x.halls_new + " 个厅"] : [], x.halls_changed ? ["改了 " + x.halls_changed + " 个厅"] : []);
						return h("tr", { key: x.title },
							h("td", null, h("div", { style: { fontWeight: 500 } }, x.title), h("div", { className: "sub" }, x.where)),
							h("td", null, h("span", { className: "wb-pill" + (x.action === "same" ? " grey" : "") }, act[x.action] || x.action)),
							h("td", { className: "wb-num" }, String(x.halls)),
							h("td", null, what.length ? what.join("、") : h("span", { className: "wb-emptyc" }, "—")));
					})))) : null);
		}
		function WbHotelForm(props) {
			const h = React.createElement;
			const rec = props.rec || {};
			const keys = [["title", "酒店名称 *"], ["area", "区域"], ["coop", "合作情况"], ["kinds", "场地类型（室内宴会厅、户外草坪…）"], ["contact", "对接人"], ["contact_phone", "对接电话"],
				["address", "地址", true], ["price_note", "场地费用", true], ["note", "说明", true]];
			const hallKeys = [["hall", "厅名 *", 96], ["length", "长（米）", 52], ["width", "宽（米）", 52], ["height", "层高（米）", 52], ["area", "面积（㎡）", 52], ["tables_min", "最少桌", 46], ["tables_max", "最多桌", 46], ["shape", "柱子 / 形状", 72], ["note", "说明", 90]];
			const [v, setV] = React.useState(function () { const o = {}; keys.forEach(function (k) { o[k[0]] = rec[k[0]] == null ? "" : String(rec[k[0]]); }); return o; });
			const [halls, setHalls] = React.useState(function () {      // a new hotel starts with one hall to fill in (an empty one is not kept)
				const hs = (rec.halls || []).map(function (x) { const o = { row: x.row || "" }; hallKeys.forEach(function (k) { o[k[0]] = x[k[0]] == null ? "" : String(x[k[0]]).replace(/\.0+$/, ""); }); return o; });
				return hs.length || rec.name ? hs : [{ row: "" }];
			});
			const [err, setErr] = React.useState("");
			const [busy, setBusy] = React.useState(false);
			const setHall = function (i, k, val) { setHalls(function (hs) { return hs.map(function (x, j2) { return j2 === i ? Object.assign({}, x, (function () { const o = {}; o[k] = val; return o; })()) : x; }); }); };
			const save = function () {
				if (!v.title.trim()) { setErr("写上酒店名称。"); return; }
				setBusy(true);
				wbCall("hotel_save", rec.name ? { name: rec.name, fields: v, halls: halls } : { fields: v, halls: halls }).then(function (j) { setBusy(false); if (!j.ok) { setErr(j.error); return; } props.close(j.record.name); });
			};
			return h(WbSheet, { title: rec.name ? "编辑酒店" : "新增酒店", close: function () { props.close(null); },
				tools: h("button", { type: "button", className: "wb-btn main", disabled: busy, onClick: save }, busy ? "正在保存…" : "保存") },
				h("div", { className: "wb-infobar" }, "一家酒店填一份：上面是酒店的基本情况，下面的表里一行一个厅（尺寸、层高、能坐几桌）。保存后在酒店里按「酒店外观」和每个厅分别上传照片，可以一次选多张。"),
				err ? h("div", { className: "wb-err", style: { margin: 0 } }, err) : null,
				h("div", { className: "wb-form" }, keys.map(function (k) {
					const on = function (e) { const x = e.target.value; setV(function (o) { const n = Object.assign({}, o); n[k[0]] = x; return n; }); };
					const input = k[0] === "coop" ? h("select", { value: v.coop, onChange: on }, [h("option", { key: "", value: "" }, "—")].concat((props.coops || []).map(function (c) { return h("option", { key: c, value: c }, c); })))
						: k[2] ? h("textarea", { value: v[k[0]], onChange: on }) : h("input", { value: v[k[0]], onChange: on });
					return h("label", { key: k[0], className: k[2] ? "wide" : "" }, k[1], input);
				})),
				h("div", { className: "wb-sec" }, h("div", { className: "hd" }, "宴会厅", h("button", { type: "button", className: "wb-btn", style: { marginLeft: "auto" }, onClick: function () { setHalls(halls.concat([{ row: "" }])); } }, wbI("plus", 13), "加一个厅")),
					halls.length ? h("div", { className: "wb-tbl wb-halls", style: { maxHeight: "none" } }, h("table", null,
						h("thead", null, h("tr", null, hallKeys.map(function (k) { return h("th", { key: k[0] }, k[1]); }).concat([h("th", { key: "x" }, "")]))),
						h("tbody", null, halls.map(function (x, i) {
							return h("tr", { key: i }, hallKeys.map(function (k) {
								return h("td", { key: k[0] }, h("input", { value: x[k[0]] || "", style: { width: k[2] }, inputMode: /length|width|height|area|tables/.test(k[0]) ? "decimal" : undefined, "aria-label": k[1],
									onChange: function (e) { setHall(i, k[0], e.target.value); } }));
							}).concat([h("td", { key: "x" }, h("button", { type: "button", className: "wb-link", style: { color: "var(--red)" }, onClick: function () { setHalls(halls.filter(function (_y, j2) { return j2 !== i; })); } }, "删"))]));
						})))) : h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "还没有厅：点「加一个厅」。")));
		}
		function WbStats(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const now = new Date();
			const [range, setRange] = React.useState({ from: wbYmd(new Date(now.getFullYear(), now.getMonth(), 1)), to: wbYmd(new Date(now.getFullYear(), now.getMonth() + 1, 0)) });
			const [all, setAll] = React.useState(true);
			const [who, setWho] = React.useState("");
			const [j, setJ] = React.useState(null);
			const [tab, setTab] = React.useState("all");
			React.useEffect(function () { let live = true; wbCall("stats", Object.assign({ follower: who }, all ? {} : range)).then(function (x) { if (live) setJ(x); }); return function () { live = false; }; }, [range, all, who]);
			const tabs = [["all", "总览"], ["people", "按人员"], ["source", "按来源"], ["kind", "按客户类型"], ["new", "新增列表"], ["target", "销售目标"], ["visit", "小程序访问统计"]];
			let body;
			if (!j) body = h("div", { className: "wb-empty" }, "正在读取…");
			else if (!j.ok) body = h("div", { className: "wb-err" }, j.error);
			else {
				const k = j.kpis || {};
				const table = function (rows, first) {
					return rows.length ? h("table", { className: "wb-mini" }, h("thead", null, h("tr", null, h("th", null, first), h("th", { className: "n" }, "机会"), h("th", { className: "n" }, "成单"), h("th", { className: "n" }, "流失"), h("th", { className: "n" }, "成交率"), h("th", { className: "n" }, "占比"))),
						h("tbody", null, rows.map(function (r) { return h("tr", { key: r.name }, h("td", null, r.name), h("td", { className: "n" }, r.total), h("td", { className: "n" }, r.won), h("td", { className: "n" }, r.lost), h("td", { className: "n" }, r.total ? Math.round(r.won * 100 / r.total) + "%" : "—"), h("td", { className: "n" }, j.total ? Math.round(r.total * 100 / j.total) + "%" : "—")); })))
						: h(WbEmpty, { icon: "chart", title: "暂无数据" });
				};
				const max = Math.max.apply(null, [1].concat(j.by_month.map(function (m) { return m.count; })));
				if (tab === "all") body = h("div", { style: { display: "flex", flexDirection: "column", gap: 14 } },
					h("div", { className: "wb-stat4", style: { gridTemplateColumns: "repeat(4, minmax(0,1fr))" } },
						[["新增量", k["new"]], ["成交量", k.won], ["成交额", k.amount], ["成交率", k.rate == null ? null : k.rate + "%"], ["流失量", k.lost], ["到店量", k.visited], ["已收款(元)", k.paid]].map(function (x) {
							return h("div", { key: x[0], title: x[1] == null ? "还没有金额数据（财务未开通）" : "" }, h("span", null, x[0]), h("b", { className: "wb-num", style: x[1] == null ? { color: "var(--ink3)" } : null }, x[1] == null ? "—" : String(x[1])));
						})),
					h("div", null, h("div", { className: "wb-h", style: { fontSize: 13 } }, "新增量 · 趋势图（按月）"),
						j.by_month.length ? h(React.Fragment, null, h("div", { className: "wb-bars" }, j.by_month.map(function (m) { return h("div", { key: m.month, title: m.month + "：" + m.count, style: { height: Math.round(m.count * 100 / max) + "%" } }); })),
							h("div", { className: "wb-muted", style: { fontSize: 11, display: "flex", justifyContent: "space-between" } }, h("span", null, (j.by_month[0] || {}).month || ""), h("span", null, (j.by_month[j.by_month.length - 1] || {}).month || "")))
							: h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "这段时间没有新增")),
					h("div", null, h("div", { className: "wb-h", style: { fontSize: 13, marginBottom: 6 } }, "按客户预算统计"), h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "预算多是文字区间，在机会列表的「结果统计」里按预算看。")));
				else if (tab === "people") body = table(j.by_follower, "跟进人");
				else if (tab === "source") body = table(j.by_source, "来源");
				else if (tab === "kind") body = table(j.by_kind, "客户类型");
				else if (tab === "new") body = h(React.Fragment, null,
					h("div", { className: "wb-cards4", style: { padding: 0, gridTemplateColumns: "repeat(3, minmax(0,1fr))" } }, [["新增订单", "—"], ["新增机会", (j.new_rows || []).length], ["新增客资", "—"]].map(function (x) { return h("div", { key: x[0] }, h("b", { className: "wb-num" }, String(x[1])), x[0]); })),
					(j.new_rows || []).length ? h("div", { className: "wb-tbl", style: { padding: 0 } }, h("table", null,
						h("thead", null, h("tr", null, ["序号", "订单日期", "酒店", "客户姓名", "宴会类型", "来源", "预算/资金", "跟进人", "添加时间", "添加人"].map(function (c) { return h("th", { key: c }, c); }))),
						h("tbody", null, j.new_rows.map(function (r, i) { return h("tr", { key: r.name }, h("td", { className: "idx" }, String(i + 1)), h("td", { className: "wb-num" }, r.date || "—"), h("td", null, h("div", { className: "wb-ell" }, r.venue || "—")), h("td", null, r.customer || "—"), h("td", null, r.kind || "—"), h("td", null, r.source || "—"), h("td", null, r.budget || "—"), h("td", null, h("div", { className: "wb-ell2" }, r.followers || "—")), h("td", { className: "wb-num" }, String(r.added_at || "").slice(0, 16)), h("td", null, r.added_by || "—")); }))))
						: h(WbEmpty, { icon: "chart", title: "暂无数据" }));
				else body = h(WbEmpty, { icon: "chart", title: "暂无数据", note: tab === "visit" ? "小程序访问量来自旧系统的小程序，还没有接进来。" : "还没有定销售目标。" });
			}
			return h("div", { className: "wb-scroll" }, h("div", { style: { padding: "12px 16px", display: "flex", flexDirection: "column", gap: 12 } },
				h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" } },
					h("label", { className: "wb-muted", style: { fontSize: 12, display: "inline-flex", gap: 4, alignItems: "center" } }, h("input", { type: "checkbox", checked: all, onChange: function (e) { setAll(e.target.checked); } }), "全部时间"),
					all ? null : h(React.Fragment, null, h("input", { type: "date", value: range.from, className: "wb-sel", style: { backgroundImage: "none", padding: "0 6px", maxWidth: 140 }, onChange: function (e) { setRange(Object.assign({}, range, { from: e.target.value })); } }), "–",
						h("input", { type: "date", value: range.to, className: "wb-sel", style: { backgroundImage: "none", padding: "0 6px", maxWidth: 140 }, onChange: function (e) { setRange(Object.assign({}, range, { to: e.target.value })); } })),
					h("select", { className: "wb-sel", value: who, "aria-label": "人员", onChange: function (e) { setWho(e.target.value); } }, [h("option", { key: "", value: "" }, "全部人员")].concat((cfg.people || []).map(function (p) { return h("option", { key: p.login, value: p.login }, p.name); })))),
				h("div", { className: "wb-ptabs" }, tabs.map(function (t) { return h("button", { key: t[0], type: "button", className: tab === t[0] ? "on" : "", onClick: function () { setTab(t[0]); } }, t[1]); })),
				body));
		}
		function WbCustomers() {
			const h = React.createElement;
			const [j, setJ] = React.useState(null);
			React.useEffect(function () { wbCall("customer_list", {}).then(setJ); }, []);
			const cols = ["客户", "服务次数", "累计金额", "订单名称", "当前状态", "合同金额", "客户角色", "创建时间", "操作"];
			return h("div", { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } },
				h("div", { className: "wb-filters" }, h("div", { className: "r1" },
					h("select", { className: "wb-sel", "aria-label": "状态" }, ["请选择", "咨询中", "执行中", "已流失", "已完结"].map(function (x) { return h("option", { key: x }, x); })),
					h("span", { className: "wb-search", style: { width: 200 } }, wbI("search", 14), h("input", { placeholder: "客户/电话/订单名称", "aria-label": "搜索客户" })),
					h("select", { className: "wb-sel", "aria-label": "类型" }, ["请选择", "婚礼", "商业庆典", "生日宴", "其他", "目的地婚礼"].map(function (x) { return h("option", { key: x }, x); })))),
				h("div", { className: "wb-tbl" }, !j ? h("div", { className: "wb-empty" }, "正在读取…") : !j.ok ? h("div", { className: "wb-err" }, j.error)
					: h(React.Fragment, null, h("table", null, h("thead", null, h("tr", null, cols.map(function (c) { return h("th", { key: c }, c); }))),
						h("tbody", null, j.rows.map(function (r) { return h("tr", { key: r.name }, h("td", null, r.customer_name || r.name), h("td", null, "—"), h("td", null, "—"), h("td", null, "—"), h("td", null, "—"), h("td", null, "—"), h("td", null, r.customer_group || "—"), h("td", { className: "wb-num" }, String(r.creation || "").slice(0, 10)), h("td", null, "")); }))),
						!j.total ? h(WbEmpty, { icon: "people", title: "暂无数据", note: "成单的客人会在这里留档：服务次数、累计金额、订单名称。旧系统里这一页也是空的。" }) : null)),
				h(WbPager, { total: (j && j.total) || 0, page: 1, size: 20, go: function () {} }));
		}
		// ---- 订单管理 (the bookings) ----
		const WB_EXEC = [["doing", "执行中", "var(--accent)"], ["late", "已超期", "var(--red)"], ["soon", "即将超期", "var(--orange)"], ["waiting", "未开始", "var(--ink3)"]];
		function WbOrders(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const [tab, setTab] = React.useState("store");
			const [newOne, setNewOne] = React.useState(null);
			const [open, setOpen] = React.useState(null);
			const [round, setRound] = React.useState(0);
			React.useEffect(function () { if (props.want) { if (props.want.tab) setTab(props.want.tab); if (props.want.open) setOpen(props.want.open); } }, [props.want]);
			const tabs = [["store", "店内订单"], ["mine", "我的订单"], ["stats", "订单统计"], ["exec", "状态执行情况"]];
			let body;
			if (tab === "store" || tab === "mine") body = h(WbOrderList, { key: tab + round, cfg: cfg, mine: tab === "mine", open: setOpen, create: setNewOne, want: props.want });
			else if (tab === "stats") body = h(WbOrderStats, { cfg: cfg });
			else body = h(WbExecBoard, { cfg: cfg, open: setOpen, want: props.want });
			return h("div", { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column", position: "relative" } },
				h("div", { className: "wb-stabs", role: "tablist" }, tabs.map(function (t) { return h("button", { key: t[0], type: "button", className: tab === t[0] ? "on" : "", onClick: function () { setTab(t[0]); } }, t[1]); }),
					h("span", { className: "end" }, h("span", { title: "订单各步和时限在「今天」页的「时限」里改" }, "订单设置"), h("span", null, "帮助"))),
				body,
				newOne ? h(WbOrderForm, { cfg: cfg, kind: newOne.kind, close: function (id) { setNewOne(null); if (id) { setRound(round + 1); setOpen(id); } } }) : null,
				open ? h(WbOrder, { cfg: cfg, id: open, close: function () { setOpen(null); }, changed: function () { setRound(round + 1); } }) : null);
		}
		function WbOrderList(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const [service, setService] = React.useState("on");
			const [dateBy, setDateBy] = React.useState("date");
			const [from, setFrom] = React.useState("");
			const [to, setTo] = React.useState("");
			const [stage, setStage] = React.useState("");
			const [exec, setExec] = React.useState("");
			const [qIn, setQIn] = React.useState("");
			const [q, setQ] = React.useState("");
			const [view, setView] = React.useState("list");
			const [expand, setExpand] = React.useState(false);
			const [page, setPage] = React.useState(1);
			const [size, setSize] = wbKeep("order-size", 15);
			const [data, setData] = React.useState(null);
			React.useEffect(function () { if (props.want && props.want.exec && !props.mine) setExec(props.want.exec); }, [props.want]);
			React.useEffect(function () { const t = setTimeout(function () { setQ(qIn); setPage(1); }, 300); return function () { clearTimeout(t); }; }, [qIn]);
			React.useEffect(function () {
				let live = true;
				wbCall("order_list", { service: service, stage: stage, exec: exec, mine: !!props.mine, q: q, from: from, to: to, date_by: dateBy, page: page, size: size }).then(function (j) { if (live) setData(j); });
				return function () { live = false; };
			}, [service, stage, exec, q, from, to, dateBy, page, size]);
			if (data && !data.ok && data.code === "schedule-off") return h(WbEmpty, { icon: "doc", title: "订单就是档期里的场次", note: "这个站点还没有开档期，所以没有订单。开了档期以后，这里和「今天」用的是同一份场次。" });
			const counts = (data && data.counts) || {};
			const stagesAll = (data && data.stages) || [];
			const shown = expand ? stagesAll : stagesAll.slice(0, 10);
			const roles = (cfg.roles || []);
			const rows = (data && data.rows) || [];
			const empty = h("span", { className: "wb-emptyc" }, "暂无");
			const cellList = function (k, o) {
				const e = o.ext || {};
				if (k === "tags") return e.tags ? String(e.tags).split(/[,，、]/).filter(Boolean).slice(0, 2).map(function (t, i) { return h("span", { key: i, className: "wb-tag on", style: { marginRight: 3, color: /延期|急/.test(t) ? "var(--red)" : "var(--accent)" } }, t); }) : h("span", { className: "wb-tag" }, "暂无");
				if (k === "date") return h(React.Fragment, null, h("div", { className: "wb-num" }, String(o.date || "").replace(/-/g, "/")), e.slot ? h("div", { className: "sub" }, e.slot) : null);
				if (k === "venue") return o.where ? h("div", { className: "wb-ell" }, o.where) : empty;
				if (k === "customer") return h("div", { className: "wb-ell" }, o.title);
				if (k === "owner") return o.owner_names ? h("div", { className: "wb-ell2", title: o.owner_names }, o.owner_names) : empty;
				if (k === "stage") {
					if (o.archived) return h("span", { className: "wb-emptyc" }, "已流失");
					if (o.complete) return h("span", { style: { color: "var(--accent)" } }, o.stage_name);
					return h("span", null, o.stage_name, o.exec === "late" ? h("span", { style: { color: "var(--red)" } }, " (超期)") : null);
				}
				if (k === "budget") return e.budget ? h("div", { className: "wb-ell2", title: e.budget }, e.budget) : empty;
				if (k === "added_at") { const d = wbDT(e.added_at || o.created_at); return d ? h("div", { className: "wb-num" }, d.d.replace(/\//g, "-") + (d.t ? " " + d.t : "")) : empty; }
				if (k === "store") return e.store ? h("div", { className: "wb-ell" }, e.store) : empty;
				if (k === "kind") return e.kind || empty;
				const v = e[k];
				return v ? h("div", { className: "wb-ell" }, v) : empty;
			};
			let table;
			if (view === "person") {
				table = h("table", null, h("thead", null, h("tr", null, h("th", null, "序号"), h("th", null, "订单"), h("th", null, "状态"), roles.map(function (r) { return h("th", { key: r.id }, r.name); }))),
					h("tbody", null, rows.map(function (o, i) {
						return h("tr", { key: o.id, onClick: function () { props.open(o.id); } }, h("td", { className: "idx" }, String((data.page - 1) * data.size + i + 1)),
							h("td", null, h("div", { className: "wb-ell3" }, (o.where || "酒店待定") + " " + o.title)), h("td", null, cellList("stage", o)),
							roles.map(function (r) { const nm = o.team.filter(function (m) { return m.role === r.id; }).map(function (m) { return m.name; }).join("/"); return h("td", { key: r.id }, nm || empty); }));
					})));
			} else if (view === "money") {
				const mcols = ["合同价", "布置费用", "未收", "物料费用", "报销合计", "利润", "增加费用", "人员费用", "其它费用"];
				table = h("table", null, h("thead", null, h("tr", null, h("th", null, "序号"), h("th", null, "订单"), h("th", null, "负责人员"), mcols.map(function (c) { return h("th", { key: c }, c); }))),
					h("tbody", null, rows.map(function (o, i) {
						return h("tr", { key: o.id, onClick: function () { props.open(o.id); } }, h("td", { className: "idx" }, String((data.page - 1) * data.size + i + 1)),
							h("td", null, h("div", { className: "wb-ell3" }, (o.where || "酒店待定") + " " + o.title)), h("td", null, h("div", { className: "wb-ell2" }, o.owner_names || "暂无")),
							mcols.map(function (c, j2) { return h("td", { key: c, className: "wb-num" }, j2 === 0 ? "0" : empty); }));
					})));
			} else {
				const cols = cfg.order_columns || ["date", "venue", "customer", "stage"];
				table = h("table", null,
					h("thead", null, h("tr", null, h("th", { style: { width: 24 } }, h("i", { className: "wb-cb" })), h("th", null, "序号"), cols.map(function (c) { return h("th", { key: c }, wbL(cfg, "order." + c)); }), h("th", null, "操作"))),
					h("tbody", null, rows.map(function (o, i) {
						return h("tr", { key: o.id, onClick: function () { props.open(o.id); } }, h("td", null, h("i", { className: "wb-cb" })), h("td", { className: "idx wb-num" }, String((data.page - 1) * data.size + i + 1)),
							cols.map(function (c) { return h("td", { key: c }, cellList(c, o)); }), h("td", null, h("span", { style: { color: "var(--accent)", fontSize: 12 } }, "详情")));
					})));
			}
			return h(React.Fragment, null,
				h("div", { className: "wb-filters" }, h("div", { className: "r1" },
					h("select", { className: "wb-sel", value: dateBy, "aria-label": "日期类型", onChange: function (e) { setDateBy(e.target.value); setPage(1); } }, h("option", { value: "date" }, "宴会日期"), h("option", { value: "added" }, "添加日期")),
					h("input", { type: "date", value: from, "aria-label": "起始日期", className: "wb-sel", style: { backgroundImage: "none", padding: "0 6px", maxWidth: 138 }, onChange: function (e) { setFrom(e.target.value); setPage(1); } }), "至",
					h("input", { type: "date", value: to, "aria-label": "结束日期", className: "wb-sel", style: { backgroundImage: "none", padding: "0 6px", maxWidth: 138 }, onChange: function (e) { setTo(e.target.value); setPage(1); } }),
					h("select", { className: "wb-sel", value: service, "aria-label": "订单状态", onChange: function (e) { setService(e.target.value); setStage(""); setPage(1); } },
						h("option", { value: "on" }, "服务中"), h("option", { value: "lost" }, "已流失"), h("option", { value: "review" }, "流失审核中")),
					h("span", { className: "wb-search", style: { width: 168 } }, wbI("search", 14), h("input", { value: qIn, placeholder: props.mine ? "客户姓名/电话/服务项目" : "新人 / 场地 / 负责人", "aria-label": "搜索订单", onChange: function (e) { setQIn(e.target.value); } })),
					h("span", { className: "end" },
						h("span", { className: "wb-seg" }, [["list", "列表"], ["person", "按人员"], ["money", "按金额"]].map(function (x) { return h("button", { key: x[0], type: "button", className: view === x[0] ? "on" : "", onClick: function () { setView(x[0]); } }, x[1]); })),
						h(WbDropdown, { className: "wb-btn main", label: h(React.Fragment, null, wbI("plus", 13), "新增订单 ▾"),
							items: (cfg.kinds || []).map(function (k) { return { label: k + "订单", pick: function () { props.create({ kind: k }); } }; }).concat([{ label: "分享给客户填写", disabled: true, title: "还没有客户端" }]) })))),
				!props.mine ? h("div", { className: "wb-pending" }, h("b", null, "⊙ 待处理"),
					h("button", { type: "button", onClick: function () { setExec(exec === "doing" ? "" : "doing"); setPage(1); } }, "当前执行中的状态(", h("span", { className: "wb-num" }, String(((counts.exec || {}).doing) || 0)), ")"),
					h("button", { type: "button", onClick: function () { setExec(exec === "late" ? "" : "late"); setPage(1); } }, "已超期状态(", h("span", { className: "wb-num" }, String(((counts.exec || {}).late) || 0)), ")"),
					exec ? h("button", { type: "button", style: { color: "var(--ink2)" }, onClick: function () { setExec(""); } }, "× 清掉") : null) : null,
				!props.mine ? h("div", { className: "wb-quick", "aria-label": "订单状态快捷筛选" },
					h("button", { type: "button", className: "lead" + (!stage ? " on" : ""), onClick: function () { setStage(""); setPage(1); } }, "默认(" + String(service === "lost" ? counts.lost || 0 : counts.on || 0) + ")："),
					shown.map(function (s) { return h("button", { key: s.id, type: "button", className: stage === s.id ? "on" : "", onClick: function () { setStage(stage === s.id ? "" : s.id); setPage(1); } }, s.name, h("b", { className: "wb-num" }, String(s.count))); }),
					stagesAll.length > 10 ? h("button", { type: "button", style: { color: "var(--accent)" }, onClick: function () { setExpand(!expand); } }, expand ? "收起 ▴" : "展开 ▾") : null) : null,
				h("div", { className: "wb-result" }, "共 ", h("span", { className: "wb-num" }, data && data.ok ? String(data.total) : "—"), " 场", h("span", { className: "wb-muted", style: { marginLeft: 8 } }, "订单就是「今天」里的场次，推进一步两边都变"),
					view === "money" ? h("span", { className: "wb-muted", style: { marginLeft: 8 } }, "· 财务没开通，金额都是空的") : null),
				h("div", { className: "wb-tbl" }, !data ? h("div", { className: "wb-empty" }, "正在读取…") : !data.ok ? h("div", { className: "wb-err" }, data.error)
					: !rows.length ? h(WbEmpty, { icon: "doc", title: "暂无数据" }) : table),
				data && data.ok && data.total > 0 ? h(WbPager, { total: data.total, page: data.page, size: data.size, sizes: WB_SIZES, go: setPage, resize: function (s) { setSize(s); setPage(1); } }) : null);
		}
		function WbOrderStats() {
			const h = React.createElement;
			const [tab, setTab] = React.useState("chart");
			const [service, setService] = React.useState("on");
			const [j, setJ] = React.useState(null);
			React.useEffect(function () { let live = true; wbCall("order_stats", { service: service }).then(function (x) { if (live) setJ(x); }); return function () { live = false; }; }, [service]);
			const bars = function (list, key) {
				const max = Math.max.apply(null, [1].concat(list.map(function (x) { return x[key || "count"]; })));
				return list.length ? h("div", { style: { display: "flex", flexDirection: "column", gap: 5 } }, list.slice(0, 10).map(function (x) {
					return h("div", { key: x.name, style: { display: "flex", alignItems: "center", gap: 8, fontSize: 12 } },
						h("span", { style: { width: 84, flex: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--ink2)" } }, x.name),
						h("span", { style: { flex: 1, height: 8, background: "var(--soft)", borderRadius: 4, overflow: "hidden" } }, h("span", { style: { display: "block", height: "100%", width: Math.round(x[key || "count"] * 100 / max) + "%", background: "var(--accent)", opacity: .75 } })),
						h("span", { className: "wb-num", style: { width: 30, textAlign: "right" } }, String(x[key || "count"])));
				})) : h("div", { className: "wb-bempty" }, "暂无数据");
			};
			const card = function (title, inner, note) { return h("div", { className: "wb-box", style: { padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 } }, h("div", { className: "wb-h", style: { fontSize: 13 } }, title, note ? h("small", { className: "wb-muted", style: { fontWeight: 400, marginLeft: 6 } }, note) : null), inner); };
			let body;
			if (tab !== "chart") body = h(WbEmpty, { icon: "chart", title: "暂无数据", note: tab === "index" ? "金额和回款都是空的（财务没开通）。" : "沟通记录和计划在销售管理里按机会看。" });
			else if (!j) body = h("div", { className: "wb-empty" }, "正在读取…");
			else if (!j.ok) body = h("div", { className: "wb-err" }, j.error);
			else body = h("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 10 } },
				card("按订单状态", h(React.Fragment, null,
					j.by_stage.some(function (s) { return s.normal + s.late; }) ? h("div", { style: { display: "flex", flexDirection: "column", gap: 5 } }, j.by_stage.filter(function (s) { return s.normal + s.late; }).map(function (s) {
						return h("div", { key: s.name, style: { display: "flex", alignItems: "center", gap: 8, fontSize: 12 } }, h("span", { style: { width: 84, color: "var(--ink2)" } }, s.name),
							h("span", { className: "wb-num" }, "正常 " + s.normal), h("span", { className: "wb-num", style: { color: s.late ? "var(--red)" : "var(--ink3)" } }, "超期 " + s.late));
					})) : h("div", { className: "wb-bempty" }, "暂无数据")), "限当前进行中的订单"),
				card("按服务类型", bars(j.by_kind)), card("按来源", bars(j.by_source)), card("按人员", bars(j.by_person)),
				card("酒店合作频次", bars(j.by_venue)), card("年度统计", bars(j.by_year.slice().sort(function (a, b) { return a.name < b.name ? 1 : -1; }))));
			return h("div", { className: "wb-scroll" }, h("div", { style: { padding: "12px 16px", display: "flex", flexDirection: "column", gap: 12 } },
				h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" } },
					h("span", { className: "wb-seg" }, [["chart", "图表统计"], ["index", "指标统计"], ["rec", "记录统计"], ["plan", "计划统计"]].map(function (x) { return h("button", { key: x[0], type: "button", className: tab === x[0] ? "on" : "", onClick: function () { setTab(x[0]); } }, x[1]); })),
					h("select", { className: "wb-sel", value: service, onChange: function (e) { setService(e.target.value); } }, h("option", { value: "on" }, "服务中"), h("option", { value: "lost" }, "已流失"), h("option", { value: "all" }, "全部")),
					j && j.ok ? h("span", { className: "wb-muted", style: { fontSize: 12, marginLeft: "auto" } }, "共 " + j.total + " 场") : null),
				body));
		}
		function WbExecBoard(props) {
			const h = React.createElement;
			const [view, setView] = React.useState("board");
			const [j, setJ] = React.useState(null);
			React.useEffect(function () { let live = true; wbCall("order_list", { service: "on", size: 100, all: true }).then(function (x) { if (live) setJ(x); }); return function () { live = false; }; }, []);
			const rows = ((j && j.rows) || []).filter(function (o) { return o.exec; });
			const nowStep = function (o) { return (o.steps || []).find(function (s) { return s.state === "now"; }) || {}; };
			const cols = [["late", "已超期", "var(--red)"], ["soon", "即将超期", "var(--orange)"], ["doing", "执行中", "var(--accent)"], ["waiting", "未开始", "var(--ink2)"]];
			const card = function (o) {
				const s = nowStep(o);
				const lateDays = s.due && o.exec === "late" ? Math.round((Date.now() - new Date(s.due + "T23:59").getTime()) / 864e5) : 0;
				return h("button", { key: o.id, type: "button", className: "wb-card", onClick: function () { props.open(o.id); } },
					h("div", { className: "t" }, h("b", null, o.stage_name), h("span", { className: "wb-pill" }, "去完成")),
					h("div", null, "截止日期：" + (s.due ? s.due.replace(/-/g, "/") : "没有时限"), lateDays > 0 ? h("span", { style: { color: "var(--red)" } }, "(超期" + lateDays + "天)") : null),
					h("div", null, "订单：" + String(o.date || "").replace(/-/g, "") + "." + (o.where || o.title) + " ›"),
					h("div", null, "负责人：" + (o.owner_names || "—")));
			};
			let body;
			if (!j) body = h("div", { className: "wb-empty" }, "正在读取…");
			else if (!j.ok) body = h("div", { className: "wb-err" }, j.error);
			else if (view === "board") body = h("div", { className: "wb-board" }, cols.map(function (c) {
				const list = rows.filter(function (o) { return o.exec === c[0]; });
				return h("div", { key: c[0], className: "wb-bcol" }, h("div", { className: "hd", style: { background: c[2] } }, c[1], h("i", null, String(list.length))),
					h("div", { className: "bd" }, list.length ? list.map(card) : h("div", { className: "wb-bempty" }, "暂无数据")));
			}));
			else if (view === "list") body = h("div", { className: "wb-tbl" }, h("table", null,
				h("thead", null, h("tr", null, ["订单", "当前状态", "执行情况", "执行人员", "执行期限"].map(function (c) { return h("th", { key: c }, c); }))),
				h("tbody", null, rows.map(function (o) {
					const s = nowStep(o);
					return h("tr", { key: o.id, onClick: function () { props.open(o.id); } }, h("td", null, h("div", { className: "wb-ell3" }, String(o.date || "").replace(/-/g, "") + "." + (o.where || o.title))), h("td", null, o.stage_name),
						h("td", { style: { color: (cols.find(function (c) { return c[0] === o.exec; }) || [])[2] } }, (cols.find(function (c) { return c[0] === o.exec; }) || [])[1]), h("td", null, h("div", { className: "wb-ell2" }, o.owner_names || "—")), h("td", { className: "wb-num" }, s.due || "—"));
				}))));
			else body = h(WbEmpty, { icon: "chart", title: view === "gantt" ? "甘特图" : "统计", note: "执行中 " + rows.filter(function (o) { return o.exec === "doing"; }).length + " · 已超期 " + rows.filter(function (o) { return o.exec === "late"; }).length + " · 即将超期 " + rows.filter(function (o) { return o.exec === "soon"; }).length + " · 未开始 " + rows.filter(function (o) { return o.exec === "waiting"; }).length });
			return h(React.Fragment, null,
				h("div", { className: "wb-filters" }, h("div", { className: "r1" },
					h("span", { className: "wb-seg" }, [["board", "分类"], ["list", "列表"], ["gantt", "甘特图"], ["count", "统计"]].map(function (x) { return h("button", { key: x[0], type: "button", className: view === x[0] ? "on" : "", onClick: function () { setView(x[0]); } }, x[1]); })),
					h("span", { className: "end wb-muted", style: { fontSize: 12 } }, "每一步的截止日按「今天」页的时限算"))),
				body);
		}
		function WbOrderForm(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const base = ["kind", "date", "slot", "venue", "hall", "groom", "groom_phone", "bride", "bride_phone", "budget", "source", "source_note", "planner"];
			const extra = ["tables", "scene", "groom_job", "bride_job", "other_contact", "guests_note"];
			const [v, setV] = React.useState({ kind: props.kind || "" });
			const [more, setMore] = React.useState(false);
			const [err, setErr] = React.useState("");
			const [busy, setBusy] = React.useState(false);
			const lab = function (k) { return ({ kind: "宴会类型 *", date: "宴会日期 *", slot: "时段", source: "来源选择 *" })[k] || wbL(cfg, "order." + k, wbL(cfg, "opp." + k)); };
			const field = function (k) {
				const on = function (e) { const x = e.target.value; setV(function (o) { const n = Object.assign({}, o); n[k] = x; return n; }); };
				const opts = { kind: cfg.kinds, slot: cfg.slots, source: cfg.sources, scene: cfg.scenes }[k];
				const input = opts ? h("select", { value: v[k] || "", onChange: on }, [h("option", { key: "", value: "" }, "请选择")].concat(opts.map(function (o) { return h("option", { key: o, value: o }, o); })))
					: k === "date" ? h("input", { type: "date", value: v[k] || "", onChange: on })
						: /planner|guests_note/.test(k) ? h("textarea", { value: v[k] || "", onChange: on, placeholder: "请输入" })
							: h("input", { value: v[k] || "", onChange: on, placeholder: k === "venue" ? "例 希尔顿酒店" : "请输入", list: k === "budget" ? "wb-budgets2" : undefined });
				return h("label", { key: k, className: /planner|guests_note/.test(k) ? "wide" : "" }, lab(k), input);
			};
			const save = function () {
				const miss = ["kind", "date", "source"].filter(function (k) { return !String(v[k] || "").trim(); });
				if (miss.length) { setErr("请填写：" + miss.map(function (k) { return lab(k).replace(" *", ""); }).join("、")); return; }
				if (!v.groom && !v.bride && !v.venue) { setErr("至少写上新人称呼或场地。"); return; }
				setBusy(true);
				wbCall("order_create", { fields: v }).then(function (j) { setBusy(false); if (!j.ok) { setErr(j.error || "没建成"); return; } wbToast("已建好，「今天」里也能看到"); props.close(j.order.id); });
			};
			return h(WbSheet, { title: "新增" + (v.kind || "") + "订单", close: function () { props.close(null); }, tools: h("button", { type: "button", className: "wb-btn main", disabled: busy, onClick: save }, busy ? "正在建…" : "确定") },
				err ? h("div", { className: "wb-err", style: { margin: 0 } }, err) : null,
				h("datalist", { id: "wb-budgets2" }, (cfg.budgets || []).map(function (b) { return h("option", { key: b, value: b }); })),
				h("div", { className: "wb-h", style: { fontSize: 13 } }, "基本信息"),
				h("div", { className: "wb-form" }, base.map(field)),
				h("button", { type: "button", style: { color: "var(--accent)", fontSize: 12.5, alignSelf: "flex-start" }, onClick: function () { setMore(!more); } }, more ? "收起详细信息 ▴" : "展开填写详细信息 ▾"),
				more ? h("div", { className: "wb-form" }, extra.map(field)) : null,
				h("div", { className: "wb-muted", style: { fontSize: 12 } }, "订单建在档期里：签了单，从「时间推进」开始；不是管理员建的，你就是主负责。"));
		}
		function WbOrder(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const [j, setJ] = React.useState(null);
			const [busy, setBusy] = React.useState(false);
			const [edit, setEdit] = React.useState(null);
			const [tab, setTab] = React.useState("file");
			const load = function () { return wbCall("order_get", { id: props.id }).then(setJ); };
			React.useEffect(function () { load(); }, [props.id]);
			if (!j) return h(WbSheet, { title: "…", close: props.close }, h("div", { className: "wb-muted" }, "正在读取…"));
			if (!j.ok) return h(WbSheet, { title: "", close: props.close }, h("div", { className: "wb-err" }, j.error));
			const o = j.order;
			const e = o.ext || {};
			const move = function (body) {
				setBusy(true);
				wbCall("order_advance", Object.assign({ id: o.id }, body)).then(function (r) { setBusy(false); if (!r.ok) { wbToast(r.error || "没推进成"); return; } setJ(r); props.changed(); });
			};
			const editable = ["slot", "hall", "kind", "budget", "tags", "source", "source_note", "planner_note", "tables", "scene", "groom_job", "bride_job", "other_contact", "guests_note", "next_follow"];
			const cur = o.stage_index;
			const last = (o.steps || []).length - 1;
			const fv = function (x) { return x == null || x === "" ? h("span", { className: "wb-emptyc" }, "暂无") : String(x); };
			const kv = function (pairs) { return h("div", { className: "wb-fields" }, pairs.map(function (p, i) { return h("div", { key: i, className: p[2] ? "wide" : "" }, h("span", null, p[0]), h("b", null, p[1])); })); };
			const f = o.fields || {};
			let body;
			if (tab === "file") body = h(React.Fragment, null,
				h("div", { className: "wb-headcard" }, h("span", { className: "nm" }, o.title), h("div", { className: "ln" }, h("span", { className: "wb-num" }, f.phone || "暂无联系方式"), "|", h("span", null, e.kind || "—"), "|", h("span", null, "负责人：" + (o.owner_names || "—"))),
					h("div", { className: "ln" }, e.converted_at ? "◷ " + String(e.converted_at).slice(0, 10).replace(/-/g, "/") + "生成订单" : o.created_at ? "◷ " + String(o.created_at).slice(0, 10).replace(/-/g, "/") + "建单" : "")),
				h("div", { className: "wb-sec" }, h("div", { className: "hd" }, "订单状态",
					h("span", { className: "wb-acts" },
						o.can_edit && !o.archived && cur < last ? h("button", { type: "button", className: "wb-btn main", disabled: busy, onClick: function () { move({ from: o.stage }); } }, "推进到「" + o.steps[cur + 1].name + "」") : null,
						o.can_edit && !o.archived && cur > 0 ? h("button", { type: "button", className: "wb-btn", disabled: busy, onClick: function () { move({ to: o.steps[cur - 1].id, back: true }); } }, "退回一步") : null,
						// 改到某一步 (the user, 2026-12-03): the same as 今天's sheet, 档期's own advance with jump.
						o.can_edit && !o.archived ? h("select", { className: "wb-sel", value: "", disabled: busy, "aria-label": "改到某一步", onChange: function (e) {
							const to = e.target.value;
							const i = (o.steps || []).findIndex(function (x) { return x.id === to; });
							if (i < 0 || i === cur) return;
							const ask = i > cur ? "直接改到「" + o.steps[i].name + "」？前面没做的步骤记为做完（日期不知道）。"
								: "改回「" + o.steps[i].name + "」？它和后面步骤的完成记录会清掉。";
							if (window.confirm(ask)) move({ to: to, jump: true });
						} }, h("option", { value: "" }, "改到某一步…"),
							(o.steps || []).map(function (s2, i) { return h("option", { key: s2.id, value: s2.id, disabled: i === cur }, s2.name + (i === cur ? "（现在）" : "")); })) : null)),
					h("div", { className: "wb-steps" }, (o.steps || []).map(function (s) {
						return h("div", { key: s.id, className: s.state === "done" ? "d" : s.state === "now" ? "n" : "t" }, h("span", { className: "mk" }), h("span", null, s.name),
							s.due ? h("span", { className: "due" + (s.late ? " late" : "") }, (s.rush ? "加急 · " : s.late ? "已超期 · " : "") + s.due.replace(/-/g, "/") + " 前") : s.done_at ? h("span", { className: "due" }, s.done_at.replace(/-/g, "/")) : null);
					}))),
				h("div", { className: "wb-sec" }, h("div", { className: "hd" }, "主要信息", o.can_edit ? h("button", { type: "button", className: "wb-btn main", onClick: function () { const x = {}; editable.forEach(function (k) { x[k] = e[k] || ""; }); setEdit(x); } }, "编辑") : null),
					edit ? h(React.Fragment, null, h("div", { className: "wb-form" }, editable.map(function (k) {
						return h("label", { key: k }, wbL(cfg, "order." + k, wbL(cfg, "opp." + k)), h("input", { value: edit[k], onChange: function (ev) { const v = ev.target.value; setEdit(function (x) { const n = Object.assign({}, x); n[k] = v; return n; }); } }));
					})), h("div", { className: "wb-acts" },
						h("button", { type: "button", className: "wb-btn main", onClick: function () { wbCall("order_save", { id: o.id, ext: edit }).then(function (r) { if (!r.ok) { wbToast(r.error); return; } setEdit(null); setJ(r); props.changed(); }); } }, "保存"),
						h("button", { type: "button", className: "wb-btn", onClick: function () { setEdit(null); } }, "取消"))) : null,
					kv([["宴会日期", String(o.date || "").replace(/-/g, "/") + (e.slot ? " " + e.slot : "")], ["宴会场地", [o.where, e.hall].filter(Boolean).join(" ") || h("span", { className: "wb-emptyc" }, "暂无")],
						["新郎称呼", fv(f.groom)], ["新娘称呼", fv(f.bride)], ["联系电话", fv(f.phone), true], ["预算", fv(e.budget)], ["来源选择", e.source ? e.source + (e.source_note ? "（" + e.source_note + "）" : "") : h("span", { className: "wb-emptyc" }, "暂无")],
						["策划师", fv(e.planner_note), true], ["关联案例", h("span", { className: "wb-emptyc" }, "还没有关联")], ["添加日期", fv(e.added_at || String(o.created_at || "").replace("T", " ").slice(0, 16))],
						["原订单状态", fv(e.legacy_status)], ["标签", fv(e.tags)]])),
				h("div", { className: "wb-sec" }, h("div", { className: "hd" }, "更多信息"),
					kv([["宴会桌数", fv(f.guests || e.tables)], ["场景", fv(e.scene)], ["新郎行业", fv(e.groom_job)], ["新娘行业", fv(e.bride_job)], ["其他联系方式", fv(e.other_contact)], ["来宾说明", fv(e.guests_note), true],
						["风格", fv(f.style)], ["设计方向", fv(f.direction)], ["收款状况", fv(f.payment)], ["进度备注", fv(f.note), true]])),
				h("div", { className: "wb-money" }, h("div", null, h("span", { className: "big wb-num" }, "0"), h("span", { className: "wb-muted", style: { marginLeft: 6, fontSize: 12 } }, "应收合计(元) · 财务没开通")),
					h("div", { className: "row3" }, h("div", null, h("b", null, "0"), "待审"), h("div", null, h("b", null, "0"), "已收"), h("div", null, h("b", null, "待完善"), "未收"))));
			else if (tab === "design") {
				const folders = (o.steps || []).filter(function (s) { return s.folder; });
				body = h("div", { className: "wb-sec" }, h("div", { className: "hd" }, "策划/设计文件"),
					o.folder ? h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "这一场的专属文件夹：" + o.folder) : h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "这一场还没有专属文件夹（分了人才会建）。"),
					h("div", { className: "wb-types" }, ["定金合同", "策划方案", "方案效果图", "方案报价", "合同", "SU源文件", "设计源文件"].map(function (x) { return h("button", { key: x, type: "button" }, x); })),
					h(WbEmpty, { icon: "folder", title: "暂无相关文件", note: "设计意向、出图、定稿的文件放在专属文件夹里，在电脑上打开。" }));
			} else if (tab === "exec") body = h(React.Fragment, null,
				h("div", { className: "wb-cards4", style: { padding: 0, gridTemplateColumns: "repeat(3, minmax(0,1fr))" } },
					h("div", null, h("b", null, "执行需知"), "入场时间：待完善", h("br"), "计划用时：待完善", h("br"), "超时费用：待完善"),
					h("div", null, h("b", null, "执行相关人员"), (o.team || []).filter(function (m) { return /exec/.test(m.role); }).map(function (m) { return m.name; }).join("、") || "暂无执行人员"),
					h("div", null, h("b", null, "供应商"), "暂未开通")),
				h(WbEmpty, { icon: "folder", title: "暂无相关文件", note: "执行单、物料清单还没有上传。" }));
			else if (tab === "people") {
				const roles = cfg.roles || [];
				body = h("div", { className: "wb-sec" }, h("div", { className: "hd" }, "内部人员 " + (o.team || []).length + "人"),
					(o.team || []).length ? h("div", { className: "wb-types" }, o.team.map(function (m) { return h("button", { key: m.login + m.role, type: "button" }, m.name + " · " + (m.role_name || (roles.find(function (r) { return r.id === m.role; }) || {}).name || "")); }))
						: h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "还没分人。管理员在「今天」页这一场的详情里分配。"),
					e.posts ? h("div", { className: "wb-muted", style: { fontSize: 12 } }, "旧系统的岗位人员：" + e.posts) : null,
					h("div", { className: "hd" }, "兼职 0人"), h("div", { className: "hd" }, "供应商 0人"), h("div", { className: "hd" }, "金刚资源 0人"));
			} else if (tab === "q") body = h(WbEmpty, { icon: "doc", title: "暂无内容", note: "新郎、新娘意向表还没有发给客人填写。" });
			else body = (o.history || []).length ? h("div", { className: "wb-tl" }, o.history.slice(0, 60).map(function (x, i) {
				return h("div", { key: i }, h("span", { className: "av" }, String(x.who || "?").slice(0, 1)), h("div", { className: "bx" }, h("div", { className: "who" }, h("b", null, x.who || ""), String(x.at || "").replace("T", " ").slice(0, 16)), h("div", { className: "tx" }, x.what)));
			})) : h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "还没有记录");
			return h(WbSheet, { title: o.title + " · " + String(o.date || "").replace(/-/g, "/"), close: props.close },
				h("div", { className: "wb-infobar" }, h("span", null, o.where || "场地待定"), h("span", null, o.title),
					h("span", null, "状态：", h("b", { className: o.archived ? "red" : "blue" }, o.archived ? "已流失" : o.stage_name), o.exec === "late" ? h("b", { className: "red" }, "（超期）") : null),
					h("span", null, "标签：" + (e.tags || "—"))),
				h("div", { className: "wb-ptabs" }, [["file", "档案"], ["design", "策划/设计"], ["exec", "执行筹备"], ["people", "人员安排"], ["q", "问卷"], ["log", "操作日志"]].map(function (t) {
					return h("button", { key: t[0], type: "button", className: tab === t[0] ? "on" : "", onClick: function () { setTab(t[0]); } }, t[1]);
				})),
				body);
		}

		// ---- 日历看板 ----
		function WbCalendar(props) {
			const h = React.createElement;
			const now = new Date();
			const [tab, setTab] = React.useState("work");
			const [mode, setMode] = React.useState("month");
			const [ov, setOv] = React.useState("month");
			const [month, setMonth] = React.useState(now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0"));
			const [layers, setLayers] = wbKeep("cal-layers2", ["orders", "opps", "anniv", "plans", "records"]);
			const [day, setDay] = React.useState(wbYmd(now));
			const [j, setJ] = React.useState(null);
			React.useEffect(function () { let live = true; setJ(null); wbCall("calendar", { month: month, layers: tab === "orders" ? ["orders", "opps"] : layers }).then(function (x) { if (live) setJ(x); }); return function () { live = false; }; }, [month, layers, tab]);
			const [y, m] = month.split("-").map(Number);
			const first = new Date(y, m - 1, 1);
			const start = new Date(y, m - 1, 1 - first.getDay());
			const cells = [];
			for (let i = 0; i < 42; i++) cells.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
			const todayKey = wbYmd(now);
			const shift = function (n) { const d = new Date(y, m - 1 + n, 1); setMonth(d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0")); };
			const toggle = function (l) { setLayers(layers.indexOf(l) >= 0 ? layers.filter(function (x) { return x !== l; }) : layers.concat([l])); };
			const days = (j && j.days) || {};
			const KINDS = [["order", "订单", "blue"], ["opp", "机会", "green"], ["anniv", "纪念日", "red"], ["plan", "计划", "orange"], ["record", "记录", ""]];
			const lunarDay = function (d) {
				try {
					const parts = new Intl.DateTimeFormat("zh-CN-u-ca-chinese", { month: "long", day: "numeric" }).formatToParts(d);
					const n = parseInt((parts.find(function (p) { return p.type === "day"; }) || {}).value || "", 10);
					return n === 1 ? (parts.find(function (p) { return p.type === "month"; }) || {}).value || "" : WB_LUNAR_DAYS[n - 1] || "";
				} catch (err) { return ""; }
			};
			const open = function (e) {
				if (e.kind === "order" || e.kind === "anniv") props.go("orders", { open: e.id });
				else props.go("sales", e.of === "lead" ? { tab: "lead", open: e.id } : { tab: "opp", open: e.id });
			};
			const head = h("div", { className: "wb-calhd" },
				h("button", { type: "button", className: "wb-ibtn", "aria-label": "上个月", onClick: function () { shift(-1); } }, wbI("left")),
				h("span", { className: "m wb-num" }, y + "/" + String(m).padStart(2, "0")),
				h("button", { type: "button", className: "wb-ibtn", "aria-label": "下个月", onClick: function () { shift(1); } }, wbI("right")),
				h("button", { type: "button", className: "wb-btn", onClick: function () { setMonth(todayKey.slice(0, 7)); setDay(todayKey); } }, "今天"));
			let body;
			if (tab === "work") {
				const dd = days[day] || [];
				const dd0 = new Date(day + "T00:00");
				body = h(React.Fragment, null,
					h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" } },
						h("span", { className: "wb-seg" }, [["month", "月视图"], ["week", "周视图"], ["person", "按人员"]].map(function (x) { return h("button", { key: x[0], type: "button", className: mode === x[0] ? "on" : "", onClick: function () { setMode(x[0]); } }, x[1]); })),
						h("span", { style: { flex: 1 } }), head),
					h("div", { className: "wb-layers" }, KINDS.map(function (k) {
						const key = { order: "orders", opp: "opps", anniv: "anniv", plan: "plans", record: "records" }[k[0]];
						return h("label", { key: k[0] }, h("input", { type: "checkbox", checked: layers.indexOf(key) >= 0, onChange: function () { toggle(key); } }), h("i", { className: "wb-dotc " + k[2] }), k[1]);
					}), h("span", { style: { marginLeft: "auto" } }, j ? "" : "正在读取…")),
					mode === "month" ? h("div", { className: "wb-calg2" },
						["星期天", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"].map(function (w) { return h("div", { key: w, className: "w" }, w); }),
						cells.map(function (d) {
							const k = wbYmd(d);
							const evs = days[k] || [];
							return h("button", { key: k, type: "button", className: (d.getMonth() !== m - 1 ? "o " : "") + (k === todayKey ? "td " : "") + (k === day ? "sel" : ""), onClick: function () { setDay(k); } },
								h("span", { className: "n wb-num" }, h("b", null, String(d.getDate())), h("small", null, lunarDay(d))),
								KINDS.map(function (kk) { const c = evs.filter(function (e) { return e.kind === kk[0]; }).length; return c ? h("span", { key: kk[0], className: "k" }, h("i", { className: "wb-dotc " + kk[2] }), kk[1] + " " + c) : null; }));
						}))
						: mode === "week" ? h("div", { className: "wb-notes" }, cells.filter(function (d) { return d.getMonth() === m - 1; }).map(function (d) {
							const k = wbYmd(d);
							const evs = days[k] || [];
							return h("button", { key: k, type: "button", style: { display: "flex", gap: 12, textAlign: "left", width: "100%", padding: "6px 0", borderBottom: ".5px solid var(--b1)" }, onClick: function () { setDay(k); } },
								h("span", { className: "wb-num", style: { width: 96, flex: "none", color: k === todayKey ? "var(--accent)" : "var(--ink2)" } }, d.getDate() + " " + lunarDay(d) + "·星期" + "日一二三四五六".charAt(d.getDay())),
								h("span", { style: { display: "flex", gap: 6, flexWrap: "wrap" } }, KINDS.map(function (kk) { const c = evs.filter(function (e) { return e.kind === kk[0]; }); return c.length ? h("span", { key: kk[0], className: "wb-pill grey" }, kk[1] + c.length) : null; })));
						})) : h(WbEmpty, { icon: "people", title: "按人员", note: "按人员看每天的工作：订单各步的负责人在「今天」页看自己的。" }),
					h("div", { className: "wb-dayd" },
						h("div", { className: "hd" }, (dd0.getMonth() + 1) + "月" + String(dd0.getDate()).padStart(2, "0") + "日", h("small", null, "/星期" + "日一二三四五六".charAt(dd0.getDay()))),
						dd.length ? KINDS.map(function (kk) {
							const list = dd.filter(function (e) { return e.kind === kk[0]; });
							if (!list.length) return null;
							return h(React.Fragment, { key: kk[0] }, h("div", { className: "grp" }, h("i", { className: "wb-dotc " + kk[2] }), kk[1] + " " + list.length),
								list.map(function (e, i) {
									return h("button", { key: i, type: "button", className: "it", onClick: function () { open(e); } },
										h("span", null, e.title || e.where || "—"),
										h("small", null, [e.where && e.title ? e.where : "", e.slot, e.kind === "anniv" ? e.since.replace(/-/g, "/") + " 办的，第 " + e.years + " 年" : e.stage].filter(Boolean).join(" · ")));
								}));
						}) : h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "这天没有安排")));
			} else if (tab === "orders") {
				const cnt = Object.keys(days).reduce(function (n, k) { return n + days[k].filter(function (e) { return e.kind === "order"; }).length; }, 0);
				body = h(React.Fragment, null,
					h("div", { style: { display: "flex", gap: 8, alignItems: "center" } }, h("span", { className: "wb-seg" }, [["month", "按月"], ["year", "按年"], ["count", "统计"]].map(function (x) { return h("button", { key: x[0], type: "button", className: ov === x[0] ? "on" : "", onClick: function () { setOv(x[0]); } }, x[1]); })), h("span", { style: { flex: 1 } }), head),
					ov === "month" ? h("div", { className: "wb-calg" },
						["日", "一", "二", "三", "四", "五", "六"].map(function (w) { return h("div", { key: w, className: "w" }, "周" + w); }),
						cells.map(function (d) {
							const k = wbYmd(d);
							const evs = (days[k] || []).filter(function (e) { return e.kind === "order" || e.kind === "opp"; });
							return h("div", { key: k, className: "c" + (d.getMonth() !== m - 1 ? " o" : "") + (k === todayKey ? " td" : "") },
								h("span", { className: "n wb-num" }, k === todayKey ? "今" : String(d.getDate())),
								evs.slice(0, 3).map(function (e, i) {
									return h("button", { key: i, type: "button", className: "wb-ev" + (e.kind === "opp" ? " opp" : "") + (e.archived ? " lost" : e.complete ? " past" : ""),
										title: [e.title, e.where, e.slot, e.stage].filter(Boolean).join(" · "), onClick: function () { open(e); } }, (e.slot ? e.slot.charAt(0) + " " : "") + (e.title || e.where));
								}),
								evs.length > 3 ? h("span", { className: "wb-muted", style: { fontSize: 11 } }, "还有 " + (evs.length - 3) + " 条") : null);
						})) : ov === "count" ? h("div", { className: "wb-stat4", style: { gridTemplateColumns: "repeat(2, minmax(0,1fr))" } }, h("div", null, h("span", null, "本月订单"), h("b", { className: "wb-num" }, String(cnt))), h("div", null, h("span", null, "本月订单金额"), h("b", { className: "wb-num", style: { color: "var(--ink3)" } }, "—")))
							: h(WbEmpty, { icon: "cal", title: (todayKey.slice(0, 4)) + " 年", note: "快速看近期的订单：在「按月」里翻月份。" }));
			} else body = h(WbEmpty, { icon: "cal", title: tab === "room" ? "房间安排" : "任务视图", note: tab === "room" ? "还没有房间资料。" : "还没有任务（ERPNext 的任务是空的）。订单各步的截止日在「今天」页。" });
			return h("div", { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } },
				h("div", { className: "wb-stabs", role: "tablist" }, [["work", "每日工作"], ["orders", "订单视图"], ["room", "房间安排"], ["task", "任务视图"]].map(function (t) {
					return h("button", { key: t[0], type: "button", className: tab === t[0] ? "on" : "", onClick: function () { setTab(t[0]); } }, t[1]);
				})),
				h("div", { className: "wb-scroll" }, h("div", { className: "wb-cal" }, body)));
		}

		// ---- 仓库管理 ----
		function WbStore(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			// company-workbench-store-v2 (the user, 2026-12-03: 「仓库管理这个界面结构合理吗 ... 你默认列表模式也可以」): 列表模式 and
			// one thing a row (picture, name, kind / colour, how many, price) unless the person picked otherwise; 工作模式 stays.
			const [mode, setMode] = wbKeep("store-mode", "list");
			const [tab, setTab] = React.useState("goods");
			const [path, setPath] = React.useState("");
			const [cat2, setCat2] = React.useState("");
			const [qIn, setQIn] = React.useState("");
			const [q, setQ] = React.useState("");
			const [sort, setSort] = React.useState("recent");
			const [show, setShow] = wbKeep("store-show2", "rows");
			const [big, setBig] = React.useState(null); // the picture open large (the 素材库's viewer)
			const [page, setPage] = React.useState(1);
			const [j, setJ] = React.useState(null);
			const [open, setOpen] = React.useState(null);
			const [form, setForm] = React.useState(null);
			const [round, setRound] = React.useState(0);
			React.useEffect(function () { if (props.want && props.want.item) setOpen(props.want.item); }, [props.want]);
			React.useEffect(function () { const t = setTimeout(function () { setQ(qIn); setPage(1); }, 300); return function () { clearTimeout(t); }; }, [qIn]);
			React.useEffect(function () { let live = true; wbCall("item_list", { path: path, cat2: cat2, q: q, sort: sort, page: page, size: 20 }).then(function (x) { if (live) setJ(x); }); return function () { live = false; }; }, [path, cat2, q, sort, page, round]);
			const tree = (j && j.tree) || [];
			const cat2s = (j && j.cat2s) || [];
			const listTabs = [["goods", "物品管理"], ["purchase", "采购记录"], ["review", "采购入库审核"], ["io", "出入库记录"], ["info", "仓库信息"], ["shop", "物品商店"], ["log", "操作日志"], ["loss", "报损记录"], ["schedule", "物品查档"], ["count", "盘点记录"], ["ledger", "台账"]];
			const admin = !!(j && j.admin);
			const pics = j && j.ok ? j.rows.filter(function (g) { return g.has_image; }) : [];
			const grid = !j ? h("div", { className: "wb-empty" }, "正在读取…") : !j.ok ? h("div", { className: "wb-err" }, j.error)
				: !j.rows.length ? h(WbEmpty, { icon: "box", title: "暂无数据" })
					: show === "rows" ? h("div", { className: "wb-irows" },
						h("div", { className: "wb-irow hd", "aria-hidden": true }, h("span", null), h("span", null, "物品"), h("span", { className: "q" }, "数量"), h("span", { className: "p" }, "价格")),
						j.rows.map(function (g) {
							// The colour once (some kinds are colours already); no price is 「—」 (the old system's 638 had none).
							const kinds = [g.group, g.cat2].filter(Boolean);
							const kind = kinds.join(" / ");
							return h("div", { key: g.name, className: "wb-irow" },
								h("button", { type: "button", className: "ph", disabled: !g.has_image, "aria-label": g.has_image ? "看大图：" + g.item_name : "没有图片", onClick: function () { setBig(g.name); } },
									g.has_image ? h("img", { alt: "", loading: "lazy", src: wbImg("item", g.name, "t", g.modified) }) : wbI("box", 18)),
								h("button", { type: "button", className: "tx", onClick: function () { setOpen(g.name); } },
									h("b", null, g.pinned ? h("i", { className: "pin" }, "顶") : null, g.item_name),
									h("span", null, [kind, kinds.indexOf(g.color) >= 0 ? "" : g.color].filter(Boolean).join(" · ") || "—")),
								h("span", { className: "q wb-num" }, String(g.qty || 0), h("small", null, g.unit || "个")),
								h("span", { className: "p wb-num" + (Number(g.price) ? "" : " none") }, Number(g.price) ? "¥" + g.price : "—"));
						}))
					: show === "table" ? h("div", { className: "wb-tbl" }, h("table", null,
						h("thead", null, h("tr", null, ["物品名称", "类别1", "类别2", "数量", "单位", "使用价格", "是否耗材", "标签", "编码"].map(function (c) { return h("th", { key: c }, c); }))),
						h("tbody", null, j.rows.map(function (g) {
							return h("tr", { key: g.name, onClick: function () { setOpen(g.name); } }, h("td", null, h("div", { className: "wb-ell3" }, g.item_name)), h("td", null, g.group || "—"), h("td", null, g.cat2 || "—"),
								h("td", { className: "wb-num" }, String(g.qty || 0)), h("td", null, g.unit || "—"), h("td", { className: "wb-num" }, "¥" + (g.use_price || 0)), h("td", null, g.consumable ? "耗材" : "非耗材"), h("td", null, g.tags || "—"), h("td", { className: "wb-num" }, g.name));
						}))))
						: h("div", { className: "wb-igrid" }, j.rows.map(function (g) {
							return h("div", { key: g.name, className: "wb-g wb-gcard" },
								h("button", { type: "button", className: "ph", "aria-label": g.has_image ? "看大图：" + g.item_name : g.item_name, onClick: function () { if (g.has_image) setBig(g.name); else setOpen(g.name); } },
									g.has_image ? h("img", { alt: "", loading: "lazy", src: wbImg("item", g.name, "t", g.modified) }) : null, g.pinned ? h("div", { className: "ov", style: { top: 6, bottom: "auto" } }, h("span", { style: { background: "var(--red)" } }, "顶")) : null),
								h("button", { type: "button", className: "tx", onClick: function () { setOpen(g.name); } },
									h("div", { className: "t" }, g.item_name), h("div", { className: "c" }, (g.color || g.group || "") + " · ¥" + (g.price || 0) + "（共" + (g.qty || 0) + (g.unit || "个") + "）"),
									g.store ? h("div", { className: "c" }, g.store) : null));
						}));
			const filters = h("div", { className: "wb-filters" }, h("div", { className: "r1" },
				h("span", { className: "wb-search", style: { flex: "1 1 160px" } }, wbI("search", 14), h("input", { value: qIn, placeholder: "查物品：名称 / 编码", "aria-label": "搜索物品", onChange: function (e) { setQIn(e.target.value); } })),
				h("select", { className: "wb-sel wb-treepick", value: path, "aria-label": "类别1", onChange: function (e) { setPath(e.target.value); setPage(1); } },
					[h("option", { key: "", value: "" }, "全部（" + ((j && j.all) || 0) + "）")].concat(tree.map(function (t) { const depth = t.path.split("/").length - 1; return h("option", { key: t.path, value: t.path }, "　".repeat(depth) + t.path.split("/").pop() + "（" + t.count + "）"); }))),
				h("select", { className: "wb-sel", value: cat2, "aria-label": "类别2", onChange: function (e) { setCat2(e.target.value); setPage(1); } }, [h("option", { key: "", value: "" }, "选择类别2")].concat(cat2s.map(function (c) { return h("option", { key: c, value: c }, c); }))),
				h("select", { className: "wb-sel", value: sort, "aria-label": "排序", onChange: function (e) { setSort(e.target.value); setPage(1); } }, [["recent", "添加时间最近"], ["name", "物品名称"], ["qty", "数量最多"], ["price", "价格最高"]].map(function (o) { return h("option", { key: o[0], value: o[0] }, o[1]); })),
				h("select", { className: "wb-sel", value: show, "aria-label": "显示方式", onChange: function (e) { setShow(e.target.value); } }, h("option", { value: "rows" }, "列表显示"), h("option", { value: "tile" }, "方图显示"), h("option", { value: "table" }, "表格显示"))));
			const goods = h("div", { className: "wb-store" },
				h("nav", { className: "wb-tree", "aria-label": "物品分类" },
					h("button", { type: "button", className: path === "" ? "on" : "", onClick: function () { setPath(""); setPage(1); } }, h("span", null, "全部"), h("span", { className: "wb-num" }, String((j && j.all) || ""))),
					tree.map(function (t) {
						const depth = t.path.split("/").length - 1;
						return h("button", { key: t.path, type: "button", className: path === t.path ? "on" : "", style: { paddingLeft: 8 + depth * 12 }, onClick: function () { setPath(t.path); setPage(1); } },
							h("span", { style: { overflow: "hidden", textOverflow: "ellipsis" } }, (depth === 0 ? "› " : "") + t.path.split("/").pop()), h("span", { className: "wb-num" }, String(t.count)));
					})),
				h("div", { className: "wb-list" }, filters,
					h("div", { className: "wb-result" }, path ? path.split("/").join(" › ") + " · " : "", "共 ", h("span", { className: "wb-num" }, j && j.ok ? String(j.total) : "—"), " 条"),
					h("div", { className: "wb-scroll" }, grid),
					j && j.ok && j.total ? h(WbPager, { total: j.total, page: j.page, size: j.size, go: setPage }) : null));
			let body;
			// 工作模式's four cards (物品查档, 采购入库审核, 出入库确认, 物品使用统计) were half the pane and all 0 here (nothing goes
			// in or out through the system yet): one line of small print until there is something to count; 物品查档's search
			// is the list's own search box.
			if (mode === "work") body = h(React.Fragment, null,
				h("div", { className: "wb-storeline" }, "采购入库审核 ", h("b", { className: "wb-num" }, "0"), " · 出入库确认 ", h("b", { className: "wb-num" }, "0"), " · 还没有出入库记录，物品查档和闲置率有记录后显示在这里"),
				h("div", { className: "wb-stabs" }, h("button", { type: "button", className: tab === "goods" ? "on" : "", onClick: function () { setTab("goods"); } }, "物品查看"), h("button", { type: "button", className: tab === "manage" ? "on" : "", onClick: function () { setTab("manage"); } }, "物品管理")),
				goods);
			else {
				// 列表模式's eleven tabs do not fit 760: the first seven in the row, the rest under 更多 (it says which one is open).
				const tabOn = function (t) { return tab === t[0] || (t[0] === "goods" && tab === "manage"); };
				const tail = listTabs.slice(7);
				const tailOn = tail.find(tabOn);
				body = h(React.Fragment, null,
				h("div", { className: "wb-stabs", role: "tablist", style: { overflow: "visible" } }, listTabs.slice(0, 7).map(function (t) { return h("button", { key: t[0], type: "button", className: tabOn(t) ? "on" : "", onClick: function () { setTab(t[0]); } }, t[1]); }),
					h(WbDropdown, { className: "wb-stabmore" + (tailOn ? " on" : ""), label: (tailOn ? tailOn[1] : "更多") + " ▾", left: true, items: tail.map(function (t) { return { label: t[1], pick: function () { setTab(t[0]); } }; }) })),
				tab === "goods" || tab === "manage" ? goods : h(WbEmpty, { icon: "box", title: tab === "schedule" ? "查询物品使用档期" : "暂无数据",
					note: tab === "info" ? "仓库的联系人、联系方式、地址还没有填。" : tab === "shop" ? "小程序商店还没有接入。" : tab === "schedule" ? "还没有出入库记录，查不到物品哪天被哪一场占用。" : "还没有记录。旧系统里这一页也是空的（没有在系统里做出入库）。" }));
			}
			// 新增物品 is the one that does something here; 新增采购 and 申请出库 (not open yet), 仓库设置 and 帮助 go under ⋯.
			return h("div", { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column", position: "relative" } },
				h("div", { className: "wb-storebar" },
					h("span", { className: "wb-seg" }, h("button", { type: "button", className: mode === "list" ? "on" : "", onClick: function () { setMode("list"); setTab("goods"); } }, "列表模式"),
						h("button", { type: "button", className: mode === "work" ? "on" : "", onClick: function () { setMode("work"); setTab("goods"); } }, "工作模式")),
					h("span", { className: "end" },
						admin ? h("button", { type: "button", className: "wb-btn main", onClick: function () { setForm({}); } }, wbI("plus", 13), "新增物品") : null,
						h(WbDropdown, { className: "wb-btn wb-more", label: "⋯", items: [{ label: "新增采购", disabled: true, title: "采购还没有开" }, { label: "申请出库", disabled: true, title: "出库还没有开" },
							{ label: "仓库设置", disabled: true, title: "分类、单位、标签在 ERPNext 里管" }, { label: "帮助", disabled: true, title: "还没有帮助页" }] }))),
				body,
				big ? h(WbViewer, { items: pics.map(function (g) { return { key: g.name, src: wbImg("item", g.name, "f"), alt: g.item_name }; }), cur: big, pick: setBig, close: function () { setBig(null); } }) : null,
				open ? h(WbItem, { cfg: cfg, name: open, close: function () { setOpen(null); }, changed: function () { setRound(function (x) { return x + 1; }); } }) : null,
				form ? h(WbItemForm, { cfg: cfg, close: function (name) { setForm(null); if (name) { setRound(round + 1); setOpen(name); } } }) : null);
		}
		function WbItemForm(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const keys = ["item_name", "group", "cat2", "unit", "qty", "consumable", "name", "length", "width", "height", "size_unit", "tags", "note"];
			const [v, setV] = React.useState({ unit: "个", size_unit: "cm", consumable: "0" });
			const [err, setErr] = React.useState("");
			// company-workbench-crm-v1 (BIGDAY, 2026-12-04, B8): the photo goes up with the new thing, not in ERPNext's own page
			const [photo, setPhoto] = React.useState(null);
			const [preview, setPreview] = React.useState("");
			const [busy, setBusy] = React.useState("");
			React.useEffect(function () { return function () { if (preview) URL.revokeObjectURL(preview); }; }, [preview]);
			const labs = { item_name: "物品名称 *", group: "类别1 *", cat2: "类别2", unit: "单位", qty: "数量 *", consumable: "是否耗材", name: "编码（不填自动生成）", length: "长", width: "宽", height: "高", size_unit: "尺寸单位", tags: "标签", note: "备注" };
			return h(WbSheet, { title: "添加物品", close: function () { props.close(null); }, tools: h("button", { type: "button", className: "wb-btn main", disabled: !!busy, onClick: function () {
				if (!v.item_name || !v.group || !v.qty) { setErr("请填写物品名称、类别1、数量。"); return; }
				setBusy("正在保存…");
				wbCall("item_save", { fields: v }).then(function (j) {
					if (!j.ok) { setBusy(""); setErr(j.error); return; }
					const name = j.record.name;
					if (!photo) { props.close(name); return; }
					setBusy("正在上传照片…");
					wbSendPhotos([photo], "item_photo", { name: name }).then(function (res) { setBusy(""); if (res.failed) wbToast("物品建好了，照片没传上去，可以在物品里点「换照片」再传"); props.close(name); });
				});
			} }, busy || "确定") },
				err ? h("div", { className: "wb-err", style: { margin: 0 } }, err) : null,
				h("label", { className: "wb-photo-pick" }, preview ? h("img", { alt: "", src: preview }) : h("span", { className: "ph" }, wbI("upload", 18), "选一张照片"),
					h("span", { className: "tx" }, h("b", null, "照片"), photo ? photo.name : "JPG、PNG 都行，手机拍的大图会自动缩小", photo ? h("button", { type: "button", className: "wb-link", onClick: function (e) { e.preventDefault(); setPhoto(null); setPreview(""); } }, "不要这张") : null),
					h("input", { type: "file", accept: "image/*", style: { display: "none" }, "aria-label": "物品照片", onChange: function (e) {
						const f = e.target.files && e.target.files[0];
						if (!f) return;
						setPhoto(f);
						setPreview(URL.createObjectURL(f));
					} })),
				h("div", { className: "wb-form" }, keys.map(function (k) {
					const on = function (e) { const x = e.target.value; setV(function (o) { const n = Object.assign({}, o); n[k] = x; return n; }); };
					const input = k === "consumable" ? h("select", { value: v[k], onChange: on }, h("option", { value: "0" }, "非耗材"), h("option", { value: "1" }, "耗材"))
						: k === "unit" ? h("select", { value: v[k], onChange: on }, ["个", "套", "米", "台", "朵", "串", "盒", "卷", "公斤", "张", "把", "袋", "平米", "元", "立方米"].map(function (u) { return h("option", { key: u }, u); }))
							: k === "size_unit" ? h("select", { value: v[k], onChange: on }, h("option", null, "cm"), h("option", null, "m"))
								: k === "note" ? h("textarea", { value: v[k] || "", onChange: on, placeholder: "请输入备注信息" }) : h("input", { value: v[k] || "", onChange: on, placeholder: "请输入" });
					return h("label", { key: k, className: k === "note" ? "wide" : "" }, labs[k], input);
				})));
		}
		function WbItem(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const [j, setJ] = React.useState(null);
			const [edit, setEdit] = React.useState(null);
			const [tab, setTab] = React.useState("base");
			const [big, setBig] = React.useState(false);
			const [upBusy, setUpBusy] = React.useState(false);
			const pick = React.useRef(null);
			const load = function () { return wbCall("item_get", { name: props.name }).then(setJ); };
			React.useEffect(function () { load(); }, [props.name]);
			if (!j) return h(WbSheet, { title: "…", close: props.close }, h("div", { className: "wb-muted" }, "正在读取…"));
			if (!j.ok) return h(WbSheet, { title: "", close: props.close }, h("div", { className: "wb-err" }, j.error));
			const r = j.record;
			const editKeys = ["item_name", "group", "cat2", "qty", "unit", "tags", "color", "note"];
			const tabs = [["base", "基本信息"], ["show", "物品详情展示"], ["parts", "物品组成"], ["cases", "相关案例"], ["use", "使用日志"], ["buy", "采购记录"], ["log", "操作日志"]];
			let body;
			if (tab === "base") body = h(React.Fragment, null,
				r.has_image ? h("button", { type: "button", className: "wb-photo", "aria-label": "看大图", onClick: function () { setBig(true); } }, h("img", { alt: r.item_name || "", src: wbImg("item", r.name, "f", r.modified) })) : null,
				j.admin ? h("input", { type: "file", accept: "image/*", ref: pick, style: { display: "none" }, "aria-label": "物品照片", onChange: function (e) {
					const f = e.target.files && e.target.files[0];
					if (!f) return;
					setUpBusy(true);
					wbSendPhotos([f], "item_photo", { name: r.name }).then(function (res) { setUpBusy(false); if (res.last) { setJ(res.last); if (props.changed) props.changed(); wbToast("照片换好了"); } });
				} }) : null,
				big ? h(WbViewer, { items: [{ key: r.name, src: wbImg("item", r.name, "f"), alt: r.item_name }], cur: r.name, pick: function () {}, close: function () { setBig(false); } }) : null,
				h("div", { style: { display: "flex", alignItems: "center", gap: 8 } }, h("span", { style: { fontSize: 17, fontWeight: 600 } }, r.item_name), h("span", { className: "wb-pill", style: { background: "transparent", border: ".5px solid var(--orange)", color: "var(--orange)" } }, r.consumable ? "耗材" : "非耗材")),
				h("div", { className: "wb-notes" },
					h("div", null, "• " + (r.path || r.group || "—") + (r.cat2 ? "/" + r.cat2 : "")),
					h("div", null, "• 长*宽*高/" + (r.size_unit || "cm") + "：" + ((r.length || r.width || r.height) ? [r.length, r.width, r.height].join("*") : "--")),
					h("div", null, "• 编码：" + r.name)),
				h("div", { className: "wb-cards4", style: { padding: 0, gridTemplateColumns: "repeat(3, minmax(0,1fr))" } },
					h("div", null, h("b", { className: "wb-num" }, String(r.qty || 0)), "数量/" + (r.unit || "个")), h("div", null, h("b", null, "全部在库"), "在库状态"), h("div", null, h("b", { className: "wb-num" }, "0"), "报损数")),
				h("div", { className: "wb-fields" },
					h("div", { className: "wide" }, h("span", null, "备注"), h("b", null, r.note || h("span", { className: "wb-emptyc" }, "暂无"))),
					h("div", { className: "wide" }, h("span", null, "存储位置"), h("b", null, (r.store || "—") + " | " + (r.qty || 0) + (r.unit || "个"))),
					h("div", null, h("span", null, "标签"), h("b", null, r.tags || h("span", { className: "wb-emptyc" }, "暂无"))), h("div", null, h("span", null, "颜色"), h("b", null, r.color || h("span", { className: "wb-emptyc" }, "暂无"))),
					h("div", null, h("span", null, "单价"), h("b", null, "¥" + (r.price || 0))), h("div", null, h("span", null, "上架"), h("b", null, r.listed ? "是" : "否"))),
				edit ? h(React.Fragment, null, h("div", { className: "wb-form" }, editKeys.map(function (k) {
					return h("label", { key: k, className: k === "note" ? "wide" : "" }, wbL(cfg, "item." + k), h("input", { value: edit[k], onChange: function (ev) { const v = ev.target.value; setEdit(function (x) { const n = Object.assign({}, x); n[k] = v; return n; }); } }));
				})), h("div", { className: "wb-acts" },
					h("button", { type: "button", className: "wb-btn main", onClick: function () { wbCall("item_save", { name: r.name, fields: edit }).then(function (x) { if (!x.ok) { wbToast(x.error); return; } setEdit(null); setJ(x); }); } }, "保存"),
					h("button", { type: "button", className: "wb-btn", onClick: function () { setEdit(null); } }, "取消"))) : null,
				h("div", { className: "wb-acts" },
					j.admin && !edit ? h("button", { type: "button", className: "wb-btn main", onClick: function () { const x = {}; editKeys.forEach(function (k) { x[k] = r[k] == null ? "" : String(r[k]); }); setEdit(x); } }, "编辑物品") : null,
					j.admin && !edit ? h("button", { type: "button", className: "wb-btn", disabled: upBusy, onClick: function () { if (pick.current) { pick.current.value = ""; pick.current.click(); } } }, wbI("upload", 13), upBusy ? "正在上传…" : r.has_image ? "换照片" : "上传照片") : null,
					h("button", { type: "button", className: "wb-btn", disabled: true, title: "出入库还没有开" }, "添加到订单"),
					h("button", { type: "button", className: "wb-btn", onClick: function () { try { navigator.clipboard.writeText(r.item_name + "（" + r.name + "）"); wbToast("已复制物品名称和编码"); } catch (err) {} } }, "分享")));
			else if (tab === "use") body = h(WbEmpty, { icon: "cal", title: "近期使用概览", note: "还没有出入库记录，每天都是「可用(" + (r.qty || 0) + ")」。" });
			else body = h(WbEmpty, { icon: "box", title: "暂无数据" });
			return h(WbSheet, { title: r.item_name || r.name, close: props.close },
				h("div", { className: "wb-ptabs", style: { overflowX: "auto" } }, tabs.map(function (t) { return h("button", { key: t[0], type: "button", className: tab === t[0] ? "on" : "", style: { whiteSpace: "nowrap" }, onClick: function () { setTab(t[0]); } }, t[1]); })),
				body);
		}
		function WbTasks() {
			const h = React.createElement;
			const [j, setJ] = React.useState(null);
			const [view, setView] = React.useState("order");
			React.useEffect(function () { wbCall("task_list", {}).then(setJ); }, []);
			return h("div", { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } },
				h("div", { className: "wb-filters" }, h("div", { className: "r1" },
					h("span", { className: "wb-seg" }, [["order", "按订单"], ["date", "按日期"], ["person", "按人员"], ["list", "列表"]].map(function (x) { return h("button", { key: x[0], type: "button", className: view === x[0] ? "on" : "", onClick: function () { setView(x[0]); } }, x[1]); })),
					h("label", { className: "wb-muted", style: { fontSize: 12, display: "inline-flex", gap: 4, alignItems: "center" } }, h("input", { type: "checkbox" }), "加急"),
					h("label", { className: "wb-muted", style: { fontSize: 12, display: "inline-flex", gap: 4, alignItems: "center" } }, h("input", { type: "checkbox" }), "临时"),
					h("span", { className: "end" }, h("span", { className: "wb-muted", style: { fontSize: 12 } }, "任务设置"), h("button", { type: "button", className: "wb-btn main", disabled: true, title: "任务在 ERPNext 里建" }, wbI("plus", 13), "临时任务")))),
				!j ? h("div", { className: "wb-empty" }, "正在读取…") : !j.ok ? h("div", { className: "wb-err" }, j.error)
					: !j.total ? h(WbEmpty, { icon: "doc", title: "暂无数据", note: "旧系统里 456 个订单的任务数都是 0。订单各步的待办在「今天」页。" })
						: h("div", { className: "wb-tbl" }, h("table", null, h("thead", null, h("tr", null, ["任务标题", "关联订单", "执行人员", "完成状态", "任务期限", "任务类型"].map(function (c) { return h("th", { key: c }, c); }))),
							h("tbody", null, j.rows.map(function (t) { return h("tr", { key: t.name }, h("td", null, t.subject), h("td", null, "—"), h("td", null, "—"), h("td", null, t.status), h("td", { className: "wb-num" }, t.exp_end_date || "—"), h("td", null, "—")); })))));
		}
		function WbTabsEmpty(props) {
			const h = React.createElement;
			const [tab, setTab] = React.useState(props.tabs[0][0]);
			const cur = props.tabs.find(function (t) { return t[0] === tab; }) || props.tabs[0];
			return h("div", { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } },
				h("div", { className: "wb-stabs", role: "tablist" }, props.tabs.map(function (t) { return h("button", { key: t[0], type: "button", className: tab === t[0] ? "on" : "", onClick: function () { setTab(t[0]); } }, t[1]); })),
				cur[4] ? cur[4]() : h(WbEmpty, { icon: props.icon, title: cur[2] || "暂无数据", note: cur[3] || props.note }));
		}
		function WbLocked(props) {
			const h = React.createElement;
			const card = function (title, lines) { return h("div", { key: title }, h("b", null, title), lines.join(" / ")); };
			return h("div", { className: "wb-veil" },
				h("div", { className: "under" },
					h("div", { className: "wb-acts", style: { justifyContent: "flex-end" } }, ["添加收款", "我要借款", "申请还款", "发起报销"].map(function (x) { return h("span", { key: x, className: "wb-btn" + (x === "发起报销" ? " main" : "") }, x); })),
					[["报销", [["报销", ["随手记", "我的报销记录", "报销被驳回"]], ["审核", ["待我审核", "我的待审核报销"]], ["打款", ["待我打款", "我的待支付报销"]]]],
						["借款", [["借款", ["我的借款记录", "借款被驳回"]], ["审核", ["待我审核", "我的待审核借款"]], ["打款", ["待我打款", "我的待支付借款"]]]],
						["还款", [["还款", ["所有待还借款", "还款待确认", "我的待还借款"]]]], ["回款", [["回款", ["我的回款记录", "回款被驳回", "待收回款"]], ["审核", ["待我审核", "我的待审核回款"]]]],
						["收支记录", [["收支", ["查看财务收支记录", "发票开具记录"]]]]].map(function (sec) {
						return h("div", { key: sec[0], className: "wb-secs" }, h("div", { className: "ttl" }, sec[0]), h("div", { className: "row" }, sec[1].map(function (c) { return card(c[0], c[1]); })));
					})),
				h("div", { className: "over" }, h("div", { className: "lockc" }, wbI("lock")), h("b", null, props.title + "未开通"),
					h("small", null, "报销、借款、还款、回款、收支记录都在这里。旧系统里这个模块没有开通，订单的合同金额和回款也都是空的；要开的话，ERPNext 自带会计和收款，可以接上。")));
		}
		function WbPay() {
			const h = React.createElement;
			const salary = function () {
				return h("div", { className: "wb-scroll" }, h("div", { style: { padding: "20px 16px", display: "flex", flexDirection: "column", gap: 14, alignItems: "center", textAlign: "center" } },
					h("b", { style: { fontSize: 17 } }, "你尚未解锁薪酬功能模块"),
					h("div", { className: "wb-muted", style: { fontSize: 12.5 } }, "薪酬涉及个人信息，旧系统的数据没有迁过来。要用的话，ERPNext 另装 HRMS。"),
					h("div", { className: "wb-feat", style: { width: "100%", textAlign: "left" } },
						[["系统自动核算员工提成", "按订单和岗位算提成"], ["员工线上核对工资", "员工能看自己当月的工资构成和提成明细"], ["提成自动生成报销", "预设好固定薪资结构和提成"]].map(function (x) { return h("div", { key: x[0] }, h("b", null, x[0]), x[1]); }))));
			};
			const att = function () {
				return h("div", { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } },
					h("div", { className: "wb-filters" }, h("div", { className: "r1" }, h("span", { className: "wb-seg" }, ["考勤统计", "年假管理", "打卡规则"].map(function (x, i) { return h("button", { key: x, type: "button", className: i === 0 ? "on" : "" }, x); })),
						h("span", { className: "wb-muted", style: { fontSize: 12 } }, "考勤规则和打卡在手机上设置"))),
					h("div", { className: "wb-tbl" }, h("table", null, h("thead", null, h("tr", null, ["人员", "部门", "应打卡/实际打卡", "工作时长", "迟到", "早退", "缺卡", "旷工", "外勤", "请假", "外出", "备注"].map(function (c) { return h("th", { key: c }, c); }))))),
					h(WbEmpty, { icon: "people", title: "暂无数据" }));
			};
			return h(WbTabsEmpty, { icon: "people", tabs: [["salary", "工资核算", "", "", salary], ["attend", "考勤表", "", "", att]] });
		}
		function WbFiles() {
			const h = React.createElement;
			const news = function () {
				return h("div", { className: "wb-split" }, h("div", { className: "l" }, ["全部", "行政文档", "执行部文档", "策划部文档", "会议纪要", "学习参考网站", "财务制度"].map(function (x, i) { return h("button", { key: x, type: "button", className: i === 0 ? "on" : "" }, x); })),
					h("div", { className: "r" }, h(WbEmpty, { icon: "doc", title: "暂无数据", note: "公司的制度、纪要放在公司盘的知识库里，助手能查。" })));
			};
			return h(WbTabsEmpty, { icon: "folder", tabs: [["feed", "动态", "暂无数据", "合作资源和同事发布的作品会出现在这里。"], ["news", "内部资讯", "", "", news], ["log", "日志/汇报", "暂无数据", "还没有人写汇报。"], ["order", "订单文件", "暂无数据", "订单文件在每一场的专属文件夹里（档期）。"]] });
		}
		function WbMessages() {
			const h = React.createElement;
			const [tab, setTab] = React.useState("all");
			return h("div", { className: "wb-split" },
				h("div", { className: "l", style: { width: 220 } },
					h("span", { className: "wb-search", style: { margin: "2px 2px 6px" } }, wbI("search", 13), h("input", { placeholder: "关键字/按条件" })),
					h("div", { className: "wb-ptabs", style: { margin: "0 4px 6px" } }, [["all", "全部"], ["order", "订单"], ["opp", "机会"]].map(function (t) { return h("button", { key: t[0], type: "button", className: tab === t[0] ? "on" : "", onClick: function () { setTab(t[0]); } }, t[1]); })),
					h("div", { className: "wb-muted", style: { fontSize: 12, padding: 8 } }, "没有会话")),
				h("div", { className: "r" }, h(WbEmpty, { icon: "msg", title: "没有消息", note: "同事之间的消息在右边的「聊天」里；订单各步到期的提醒，TDH助手每天会在聊天里发给负责人。" })));
		}
		// 今天's 「要跟进的客户」 and the morning message open a record in the ERP tab: the page reads the jump when it is
		// shown (or right away when it already is).
		let wbSelectFn = null;
		let wbJump = null;
		const wbJumpWatch = new Set();
		function wbGoto(view, want) {
			wbJump = { view: view, want: Object.assign({ at: Date.now() }, want || {}) };
			wbJumpWatch.forEach(function (fn) { fn(); });
			if (wbSelectFn) wbSelectFn();
		}
		function WbFollowCard() {
			const h = React.createElement;
			const [j, setJ] = React.useState(null);
			React.useEffect(function () {
				let live = true;
				const load = function () { wbCall("today", {}).then(function (x) { if (live) setJ(x); }); };
				load();
				const t = setInterval(function () { if (!document.hidden) load(); }, 60000);
				return function () { live = false; clearInterval(t); };
			}, []);
			if (!j || !j.ok) return null;
			const items = j.items || [];
			const row = function (x, extra) {
				return h("div", { key: x.kind + x.name, className: "cs-sc-row", role: "button", tabIndex: 0, onClick: function () { wbGoto("sales", { tab: x.kind, open: x.name }); } },
					h("span", { className: "cs-today-box" }),
					h("span", { className: "cs-sc-main" }, h("div", { className: "cs-sc-t" }, x.title), h("div", { className: "cs-sc-sub" }, x.sub || (x.kind === "lead" ? "客资" : "机会"))),
					extra || null);
			};
			const sec = function (title, list, body) {
				return h("section", { className: "cs-today-card" }, h("h3", null, title, h("small", null, list.length ? String(list.length) : "")), body);
			};
			return h(React.Fragment, null,
				sec("要跟进的客户", items, items.length ? items.map(function (x) {
					return row(x, h("span", { className: "cs-sc-due" + (x.late_days ? " is-late" : " is-today") }, x.late_days ? "已过 " + x.late_days + " 天" : "今天"));
				}) : h("p", { className: "cs-today-empty" }, "今天没有要跟进的客户")),
				(j.new || []).length ? sec("客户待分配", j.new, j.new.map(function (x) { return row(x, h("span", { className: "cs-sc-due is-late" }, "没人跟")); })) : null,
				j.new_older ? h("p", { className: "cs-today-foot" }, "另有 " + j.new_older + " 条更早的没人跟，到「ERP → 销售管理 → 销售设置 → 旧数据清理」里一次清掉") : null,
				(j.stalled || []).length ? sec("两周没签的机会", j.stalled, j.stalled.slice(0, 8).map(function (x) { return row(x, null); })) : null);
		}
		function WorkbenchPage() {
			const h = React.createElement;
			const state = useWbCfg();
			React.useEffect(function () { wbStyle2(); }, []);
			const cfg = state.cfg;
			// The user (2026-12-03): the ERP tab opens on 工作台's first page, every time.
			const [view, setView] = React.useState("home");
			const [want, setWant] = React.useState(null);
			const [menu, setMenu] = React.useState(false);
			const go = function (v, w) { setView(v); setWant(w ? Object.assign({ at: Date.now() }, w) : null); };
			React.useEffect(function () {
				const take = function () { if (wbJump) { const x = wbJump; wbJump = null; setView(x.view); setWant(x.want); } };
				take();
				wbJumpWatch.add(take);
				return function () { wbJumpWatch.delete(take); };
			}, []);
			const admin = !!(cfg && cfg.me && cfg.me.admin);
			if (!cfg) {
				return h("div", { className: "wb-root" }, h("div", { className: "wb-panel" }, state.err ? h(WbEmpty, { icon: state.code === "workbench-off" ? "box" : "lock", title: state.code === "workbench-off" ? "这个站点还没有开工作台" : "工作台没打开", note: state.err },
					h("button", { type: "button", className: "wb-btn", onClick: function () { wbLoadCfg(true); } }, "重试")) : h("div", { className: "wb-empty" }, "正在打开工作台…")));
			}
			const menus = cfg.menus || [];
			const cur = menus.some(function (m) { return m.id === view; }) ? view : (menus[0] || {}).id;
			const label = (menus.find(function (m) { return m.id === cur; }) || {}).label || "";
			let body;
			if (!cfg.erp && ["sales", "store", "tasks"].indexOf(cur) >= 0) body = h(WbEmpty, { icon: "lock", title: "ERPNext 还没接好", note: "工作台的 ERPNext 账号还没建（服务器上跑一次 install-workbench.ps1）。订单和日历照常能用。" });
			else if (cur === "home") body = h(WbHome, { cfg: cfg, go: go });
			else if (cur === "sales") body = h(WbSales, { cfg: cfg, want: want, go: go });
			else if (cur === "orders") body = h(WbOrders, { cfg: cfg, want: want, go: go });
			else if (cur === "calendar") body = h(WbCalendar, { cfg: cfg, go: go });
			else if (cur === "store") body = h(WbStore, { cfg: cfg, want: want });
			else if (cur === "tasks") body = h(WbTasks, null);
			else if (cur === "finance") body = h(WbLocked, { title: label });
			else if (cur === "pay") body = h(WbPay, null);
			else if (cur === "files") body = h(WbFiles, null);
			else if (cur === "messages") body = h(WbMessages, null);
			else body = h(WbEmpty, { title: label });
			return h("div", { className: "wb-root", "data-company-workbench": cur, "data-tdh-no-media-bar": "1" },
				h("nav", { className: "wb-pnav", "aria-label": cfg.title || "工作台" },
					menus.map(function (m) {
						return h("button", { key: m.id, type: "button", className: m.id === cur ? "on" : "", "aria-current": m.id === cur ? "page" : undefined, onClick: function () { go(m.id); } },
							m.label, m.locked ? wbI("lock", 13, "lk") : null);
					}),
					h("span", { className: "end" },
						h("button", { type: "button", className: "wb-ibtn", "aria-label": "设置", title: "设置", onClick: function () { setMenu(!menu); } }, wbI("gear")))),
				menu ? h("div", { className: "wb-menu", style: { top: 46, right: 12 }, onMouseLeave: function () { setMenu(false); } },
					admin ? h("button", { type: "button", onClick: function () { setMenu(false); if (wbErpFn) wbErpFn(); else wbToast("这里打不开 ERPNext。"); } }, "打开 ERPNext（管理员）") : null,
					h("button", { type: "button", onClick: function () { setMenu(false); wbLoadCfg(true); go(cur); } }, "刷新")) : null,
				h("div", { className: "wb-panel" + (cur === "home" ? " is-home" : "") }, body));
		}

		// ---- 案例 (its own tab) ----
		function CasesPage() {
			const h = React.createElement;
			const state = useWbCfg();
			React.useEffect(function () { wbStyle2(); }, []);
			const cfg = state.cfg;
			const [tab, setTab] = wbKeep("cases-tab", "cases");
			const [kind, setKind] = React.useState("");
			const [tag, setTag] = React.useState("");
			const [color, setColor] = React.useState("");
			const [qIn, setQIn] = React.useState("");
			const [q, setQ] = React.useState("");
			const [favOnly, setFavOnly] = React.useState(false);
			const [favs, setFavs] = wbKeep("case-favs", []);
			const [oldest, setOldest] = React.useState(false);
			const [j, setJ] = React.useState(null);
			const [open, setOpen] = React.useState(null);
			const [form, setForm] = React.useState(null);
			const [round, setRound] = React.useState(0);
			const [meetAsk, setMeetAsk] = React.useState(false);
			const meetOn = useMeet();
			const more = React.useRef(false);
			React.useEffect(function () { const t = setTimeout(function () { setQ(qIn); }, 300); return function () { clearTimeout(t); }; }, [qIn]);
			// company-workbench-cases-v2: 860 cases from the old system's showcase: a page of 50, the next as the grid scrolls
			// down; 我的收藏 and 排序 are the server's, so they cover all of them, not the pages loaded.
			const [facets, setFacets] = React.useState(null); // company-workbench-cases-v3: the filters' values, the server's (dicts + the cases')
			const [hotelAdd, setHotelAdd] = React.useState(0); // the rail's 上传 on 酒店: a new hotel
			const [hotelBulk, setHotelBulk] = React.useState(0); // the rail's 批量 on 酒店: the Excel import
			const ask = function (page) { return wbCall("case_list", { kind: kind, tag: tag, color: color, q: q, size: 50, page: page, order: oldest ? "old" : "new", names: favOnly ? favs : undefined }); };
			React.useEffect(function () { if (!cfg || !cfg.erp) return undefined; let live = true; more.current = false; ask(1).then(function (x) { if (live) { setJ(x); if (x && x.facets) setFacets(x.facets); } }); return function () { live = false; }; }, [cfg, kind, tag, color, q, round, oldest, favOnly, favOnly ? favs.join("|") : ""]);
			const loadMore = function () {
				if (!j || !j.ok || more.current || j.rows.length >= j.total) return;
				more.current = true;
				ask(j.page + 1).then(function (x) { more.current = false; if (x.ok) setJ(function (cur) { return cur && cur.ok && x.page === cur.page + 1 ? Object.assign({}, x, { rows: cur.rows.concat(x.rows) }) : cur; }); });
			};
			if (!cfg) return h("div", { className: "wb-root" }, h("div", { className: "wb-panel" }, state.err ? h(WbEmpty, { title: "案例没打开", note: state.err }, h("button", { type: "button", className: "wb-btn", onClick: function () { wbLoadCfg(true); } }, "重试")) : h("div", { className: "wb-empty" }, "正在打开…")));
			const tabs = cfg.cases_tabs || [{ id: "cases", label: "案例" }];
			const rows = (j && j.rows) || [];
			const admin = !!(cfg.me && cfg.me.admin);
			let grid;
			if (!cfg.erp) grid = h(WbEmpty, { icon: "lock", title: "ERPNext 还没接好", note: "案例存在 ERPNext 里；工作台的 ERPNext 账号建好以后就能看。" });
			else if (!j) grid = h("div", { className: "wb-empty" }, "正在读取…");
			else if (!j.ok) grid = h("div", { className: "wb-err" }, j.error);
			else if (!rows.length) grid = h(WbEmpty, { icon: "tiles", title: j.all ? "没有符合条件的案例" : "还没有案例", note: j.all ? "换一个类型、标签或颜色看看。" : "旧系统的案例在它的前台，导出后会出现在这里。" + (admin ? "也可以点右边的「上传」先加一个。" : "") });
			else grid = h("div", { className: "wb-cgrid" }, rows.map(function (c) {
				const fav = favs.indexOf(c.name) >= 0;
				return h("div", { key: c.name, className: "wb-case" },
					h("button", { type: "button", className: "ph", style: { width: "100%" }, onClick: function () { setOpen(c.name); } }, c.has_image ? h("img", { alt: "", loading: "lazy", src: wbImg("case", c.name, "t") }) : wbI("tiles", 28)),
					h("div", { className: "t" }, h("b", null, c.title),
						h("span", null,
							h("button", { type: "button", "aria-label": fav ? "取消收藏" : "收藏", className: fav ? "on" : "", onClick: function () { setFavs(fav ? favs.filter(function (x) { return x !== c.name; }) : favs.concat([c.name])); } }, wbI("heart", 14)),
							h("button", { type: "button", "aria-label": "查看", onClick: function () { setOpen(c.name); } }, wbI("eye", 14)))),
					h("div", { className: "s" }, [c.kind, c.hotel, c.colors].filter(Boolean).join(" · ")));
			}));
			const content = tab === "cases" ? h("div", { className: "wb-cmain" },
				h("div", { className: "wb-ctool" },
					h("span", { className: "wb-seg" }, h("button", { type: "button", "aria-label": "文件夹视图", title: "文件夹视图（还没有资料夹）" }, wbI("folder", 14)), h("button", { type: "button", className: "on", "aria-label": "网格视图" }, wbI("tiles", 14))),
					h("span", { className: "wb-search" }, wbI("search", 14), h("input", { value: qIn, placeholder: wbL(cfg, "case.title", "案例名称"), "aria-label": "搜索案例", onChange: function (e) { setQIn(e.target.value); } })),
					h("span", { className: "cnt" },
						h("button", { type: "button", className: !favOnly ? "on" : "", onClick: function () { setFavOnly(false); } }, "全部 ", h("b", { className: "wb-num" }, String((j && j.ok && !favOnly ? j.total : j && j.all) || 0))),
						h("button", { type: "button", className: favOnly ? "on" : "", onClick: function () { setFavOnly(true); } }, "我的收藏 ", h("b", { className: "wb-num" }, String(favs.length))))),
				h("div", { className: "wb-facets" },
					h(WbFacet, { label: wbL(cfg, "case.kind", "案例类型"), list: (facets || cfg).case_kinds || [], cur: kind, set: setKind }),
					h(WbFacet, { label: wbL(cfg, "case.tags", "案例标签"), list: (facets || cfg).case_tags || [], cur: tag, set: setTag }),
					h(WbFacet, { label: wbL(cfg, "case.colors", "案例颜色"), list: (facets || cfg).case_colors || [], cur: color, set: setColor, swatch: true })),
				h("div", { className: "wb-scroll", onScroll: function (e) { const g = e.currentTarget; if (g.scrollTop + g.clientHeight > g.scrollHeight - 600) loadMore(); } }, grid,
					j && j.ok && rows.length < j.total ? h("div", { className: "wb-muted", style: { textAlign: "center", fontSize: 12, padding: "4px 0 16px" } }, "已显示 " + rows.length + " / " + j.total + " 个，往下滚接着加载") : null))
				// company-workbench-hotels-v1: 酒店 is the hotels' own records (looks, halls, tables), not showcases
				: tab === "hotels" ? h(WbHotels, { cfg: cfg, admin: admin, add: hotelAdd, bulk: hotelBulk })
					: h("div", { className: "wb-cmain" }, h(WbEmpty, { icon: "tiles", title: "还没有" + ((tabs.find(function (t) { return t.id === tab; }) || {}).label || ""), note: "旧系统前台的这一栏还没有导出。" }));
			return h("div", { className: "wb-root", "data-company-cases": tab, "data-tdh-no-media-bar": "1" },
				h("div", { className: "wb-stabs wb-glass", role: "tablist", style: { borderRadius: 16, borderBottom: "1px solid var(--look-glass-line)" } },
					tabs.map(function (t) { return h("button", { key: t.id, type: "button", className: tab === t.id ? "on" : "", onClick: function () { setTab(t.id); } }, t.label); }),
					h("span", { className: "end" },
						// company-meet-v1: 见客, the meeting's recording and marks; while one is on, its bar is at the top of the window
						meetOn.on ? null : h("button", { type: "button", className: "wb-btn main wb-meet-go", title: "开始见客：录音，并记下翻了哪些案例", onClick: function () { setMeetAsk(true); } }, "● 见客"),
						h("button", { type: "button", className: "wb-ibtn", "aria-label": "收藏", title: "只看收藏", onClick: function () { setTab("cases"); setFavOnly(!favOnly); } }, wbI("star")),
						h("button", { type: "button", className: "wb-ibtn", "aria-label": "分享", title: "复制案例名称", onClick: function () { try { navigator.clipboard.writeText(rows.map(function (c) { return c.title; }).join("\n")); wbToast("已复制 " + rows.length + " 个案例名称"); } catch (err) {} } }, wbI("link")),
						h("button", { type: "button", className: "wb-ibtn", "aria-label": "日历", title: "日历看板在 ERP 里" }, wbI("cal")))),
				h("div", { className: "wb-panel" }, h("div", { className: "wb-cwrap" }, content,
					h("aside", { className: "wb-crail", "aria-label": "工具" },
						h("button", { type: "button", className: favOnly ? "on" : "", onClick: function () { setTab("cases"); setFavOnly(!favOnly); } }, wbI("heart"), "常用"),
						h("button", { type: "button", title: "还没有资料夹" }, wbI("folder"), "资料夹"),
						h("button", { type: "button", title: admin ? (tab === "hotels" ? "加一家酒店" : "加一个案例") : "只有管理员能上传", disabled: !admin, style: admin ? null : { opacity: .45 },
						onClick: function () { if (!admin) return; if (tab === "hotels") setHotelAdd(Date.now()); else setForm({}); } }, wbI("upload"), "上传"),
						tab === "hotels" && admin ? h("button", { type: "button", title: "Excel 批量录入酒店", onClick: function () { setHotelBulk(Date.now()); } }, wbI("stack"), "批量")
							: h("button", { type: "button", title: "还没有可批量处理的案例", disabled: true, style: { opacity: .45 } }, wbI("stack"), "批量"),
						h("button", { type: "button", className: oldest ? "on" : "", title: oldest ? "最早的在前" : "最新的在前", onClick: function () { setOldest(!oldest); } }, wbI("sort"), "排序"),
						h("button", { type: "button", title: "没有新消息" }, wbI("msg"), "消息")))),
				open ? h(WbCase, { cfg: cfg, name: open, close: function () { setOpen(null); }, edit: admin ? function (rec) { setOpen(null); setForm(rec); } : null }) : null,
				form ? h(WbCaseForm, { cfg: cfg, rec: form.name ? form : null, close: function (name) { setForm(null); if (name) { setRound(round + 1); setOpen(name); } } }) : null,
				meetAsk ? h(MeetStart, { close: function () { setMeetAsk(false); }, open: open ? { case: open, title: ((rows.find(function (c) { return c.name === open; }) || {}).title) || open } : null }) : null);
		}
		// company-workbench-cases-v2 (the user, 2026-12-03: 「案例这个也怪怪的能不能只留一排不要跨行啊 那个检索筛选」): 案例类型、
		// 标签、颜色 each one row, never wrapping; what does not fit goes under 更多 ▾ at the row's end (it names the pick when the
		// pick is in there). The row measures a hidden copy of all its chips and keeps as many as fit, again whenever its width
		// changes (ResizeObserver) or the fonts arrive; after each render it checks the last one really ends inside the row and
		// gives one more to 更多 if not. The labels share one width, so the three rows start at the same place; 更多 sits at
		// the row's right end, so the three line up too (the user, 2026-12-04, on a narrower window: 「全屏才对」).
		function WbFacet(props) {
			const h = React.createElement;
			const list = props.list || [];
			const row = React.useRef(null);
			const meas = React.useRef(null);
			const [fit, setFit] = React.useState(list.length);
			const nameOf = function (x) { return typeof x === "string" ? x : x.name; };
			const dot = function (x) { return props.swatch ? h("i", { className: "wb-sw", style: { background: x.hex } }) : null; };
			React.useLayoutEffect(function () {
				const el = row.current;
				const m = meas.current;
				if (!el || !m) return undefined;
				const calc = function () {
					const kids = Array.prototype.slice.call(m.children); // 不限, every chip, 更多
					const width = el.clientWidth;
					if (!width || kids.length < 2) { setFit(list.length); return; }
					const gap = 6;
					const k = el.querySelector(".k");
					const room = width - (k ? k.offsetWidth + gap : 0) - kids[0].offsetWidth - gap;
					const ws = kids.slice(1, -1).map(function (c) { return c.offsetWidth + gap; });
					if (ws.reduce(function (a, b) { return a + b; }, 0) <= room) { setFit(list.length); return; }
					const more = kids[kids.length - 1].offsetWidth;
					let used = 0;
					let n = 0;
					while (n < ws.length && used + ws[n] + more <= room) { used += ws[n]; n += 1; }
					setFit(n);
				};
				calc();
				let live = true;
				const ro = typeof ResizeObserver === "function" ? new ResizeObserver(calc) : null;
				if (ro) { ro.observe(el); ro.observe(m); }
				if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (live) calc(); });
				return function () { live = false; if (ro) ro.disconnect(); };
			}, [list.length, props.cur]);
			React.useLayoutEffect(function () {
				const el = row.current;
				if (!el || !el.clientWidth || fit <= 0) return;
				const shown = Array.prototype.filter.call(el.children, function (c) { return !c.classList.contains("meas"); });
				const last = shown[shown.length - 1];
				if (last && last.getBoundingClientRect().right > el.getBoundingClientRect().right + 0.5) setFit(fit - 1);
			});
			const rest = list.slice(fit);
			const restOn = rest.find(function (x) { return nameOf(x) === props.cur; });
			return h("div", { className: "wb-facet", ref: row },
				h("span", { className: "k" }, props.label),
				h("button", { type: "button", className: "wb-chip" + (!props.cur ? " on" : ""), onClick: function () { props.set(""); } }, "不限"),
				list.slice(0, fit).map(function (x) {
					const name = nameOf(x);
					return h("button", { key: name, type: "button", className: "wb-chip" + (props.cur === name ? " on" : ""), onClick: function () { props.set(props.cur === name ? "" : name); } }, dot(x), name);
				}),
				rest.length ? h(WbDropdown, { className: "wb-chip mo" + (restOn ? " on" : ""), label: h(React.Fragment, null, restOn ? dot(restOn) : null, (restOn ? nameOf(restOn) : "更多") + " ▾"),
					items: rest.map(function (x) { const name = nameOf(x); return { label: h("span", { className: "wb-facetopt" + (props.cur === name ? " on" : "") }, dot(x), name), pick: function () { props.set(props.cur === name ? "" : name); } }; }) }) : null,
				h("div", { className: "meas", ref: meas, "aria-hidden": true },
					h("span", { className: "wb-chip" }, "不限"),
					list.map(function (x) { return h("span", { key: nameOf(x), className: "wb-chip" }, dot(x), nameOf(x)); }),
					h("span", { className: "wb-chip" }, (props.cur || "更多") + " ▾")));
		}
		// ---- company-meet-v1: 见客 (BIGDAY, 2026-12-04: 「见客的时候有一个见客按钮 … 开始录音 … 知道你在这个软件里面的所有操作」) ----
		// 「见客」 records the room (16 kHz mono, a WAV piece a minute to the server, server/meet_api.py) and notes what is on the
		// screen meanwhile: a case opened, a picture large, zoomed in, the case closed, each on the meeting's clock. The likes
		// are the server's: the words on their times against the case open then. 「复盘」 ends it: the last piece and the marks
		// go up, the server hears, reviews and writes the enquiry; the bar follows it and shows what came out.
		// The state lives here, not in a page: the recording goes on whatever page is open.
		const MEET_RATE = 16000;
		const MEET_PIECE = MEET_RATE * 60;
		const meet = { on: false, phase: "", id: "", guest: "", lead: "", folder: "", t0: 0, seq: 0, at: 0, buf: [], n: 0, queue: [], marks: [],
			live: [], err: "", sending: false, stream: null, ac: null, node: null, src: null, subs: [], view: null, root: null, hear: true };
		function meetEmit() { meet.subs.slice().forEach(function (f) { try { f(); } catch (err) {} }); }
		function meetSub(fn) { meet.subs.push(fn); return function () { meet.subs = meet.subs.filter(function (x) { return x !== fn; }); }; }
		function meetNow() { return meet.t0 ? Date.now() - meet.t0 : 0; }
		// A mark while recording (the case page and the viewer call it; nothing happens when no meeting is on).
		function meetMark(k, x) {
			if (!meet.on || meet.phase !== "rec") return;
			meet.marks.push(Object.assign({ t: meetNow(), k: k }, x || {}));
		}
		// Float samples at `rate` to 16 kHz 16-bit (each output sample the mean of the input it covers).
		function meetDown(f32, rate) {
			const ratio = rate / MEET_RATE;
			const n = Math.floor(f32.length / ratio);
			const out = new Int16Array(n);
			for (let i = 0; i < n; i++) {
				const a = Math.floor(i * ratio);
				const b = Math.max(a + 1, Math.floor((i + 1) * ratio));
				let s = 0;
				for (let j = a; j < b && j < f32.length; j++) s += f32[j];
				const v = Math.max(-1, Math.min(1, s / (b - a)));
				out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
			}
			return out;
		}
		function meetWav(pcm) {
			const out = new Uint8Array(44 + pcm.length * 2);
			const dv = new DataView(out.buffer);
			const tag = function (at, s) { for (let i = 0; i < 4; i++) out[at + i] = s.charCodeAt(i); };
			tag(0, "RIFF"); dv.setUint32(4, 36 + pcm.length * 2, true); tag(8, "WAVE"); tag(12, "fmt ");
			dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, MEET_RATE, true);
			dv.setUint32(28, MEET_RATE * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); tag(36, "data"); dv.setUint32(40, pcm.length * 2, true);
			for (let i = 0; i < pcm.length; i++) dv.setInt16(44 + i * 2, pcm[i], true);
			return out;
		}
		function meetB64(u8) {
			return new Promise(function (res, rej) {
				const fr = new FileReader();
				fr.onload = function () { res(String(fr.result).replace(/^data:[^,]*,/, "")); };
				fr.onerror = function () { rej(fr.error); };
				fr.readAsDataURL(new Blob([u8], { type: "audio/wav" }));
			});
		}
		function meetFlush() {
			if (!meet.n) return;
			const pcm = new Int16Array(meet.n);
			let at = 0;
			meet.buf.forEach(function (b) { pcm.set(b, at); at += b.length; });
			meet.buf = [];
			meet.n = 0;
			meet.queue.push({ seq: meet.seq, at: meet.at, wav: meetWav(pcm), tries: 0 });
			meet.seq += 1;
			meet.at += Math.round(pcm.length * 1000 / MEET_RATE);
			meetPump();
		}
		// The pieces go up one at a time, in order, with the marks made since; a piece that does not get there is tried
		// again in 8 seconds (the network in a shop comes and goes), the marks with it.
		function meetPump() {
			if (meet.sending || !meet.queue.length || !meet.id) return;
			meet.sending = true;
			const c = meet.queue[0];
			const ev = meet.marks.splice(0);
			meetB64(c.wav).then(function (data) {
				return wbCall("meet_chunk", { id: meet.id, seq: c.seq, at: c.at, data: data, events: ev });
			}).then(function (j) {
				meet.sending = false;
				if (j && j.ok) {
					meet.queue.shift();
					meet.live = j.live || meet.live;
					meet.err = "";
				} else {
					meet.marks = ev.concat(meet.marks);
					c.tries += 1;
					meet.err = (j && j.error) || "录音没传上去";
					if (j && j.httpStatus >= 400 && j.httpStatus < 500 && j.httpStatus !== 401 && c.tries >= 3) meet.queue.shift();
				}
				meetEmit();
				if (meet.queue.length) setTimeout(meetPump, j && j.ok ? 0 : 8000);
			}, function () {
				meet.sending = false;
				meet.marks = ev.concat(meet.marks);
				meet.err = "录音没传上去，稍后再试";
				meetEmit();
				setTimeout(meetPump, 8000);
			});
		}
		function meetStopMic() {
			try { if (meet.node) meet.node.disconnect(); } catch (err) {}
			try { if (meet.src) meet.src.disconnect(); } catch (err) {}
			try { if (meet.stream) meet.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (err) {}
			try { if (meet.ac) meet.ac.close(); } catch (err) {}
			meet.node = meet.src = meet.stream = meet.ac = null;
		}
		function meetLeave(e) { if (meet.on && meet.phase === "rec") { e.preventDefault(); e.returnValue = "见客还在录音"; return e.returnValue; } return undefined; }
		// The microphone first, and the recording starts at once (the guests are at the door); the server's meeting is
		// made meanwhile (its folder closed to the right people first, which can take a while): the pieces wait for it.
		function meetStart(opt) {
			if (meet.on) return Promise.resolve({ ok: false, error: "已经在见客了" });
			const md = navigator.mediaDevices;
			if (!md || !md.getUserMedia) return Promise.resolve({ ok: false, error: "这里用不了麦克风：请更新 TDH 后再试" });
			return md.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (stream) {
				const AC = window.AudioContext || window.webkitAudioContext;
				let ac = null;
				try { ac = new AC({ sampleRate: MEET_RATE }); } catch (err) { ac = new AC(); }
				Object.assign(meet, { on: true, phase: "rec", id: "", guest: opt.guest || "", lead: opt.lead || "", folder: "", t0: Date.now(),
					seq: 0, at: 0, buf: [], n: 0, queue: [], marks: [], live: [], err: "", hear: true, view: null, stream: stream, ac: ac });
				meet.src = ac.createMediaStreamSource(stream);
				meet.node = ac.createScriptProcessor(4096, 1, 1);
				meet.node.onaudioprocess = function (e) {
					if (meet.phase !== "rec") return;
					const s = meetDown(e.inputBuffer.getChannelData(0), ac.sampleRate);
					meet.buf.push(s);
					meet.n += s.length;
					if (meet.n >= MEET_PIECE) meetFlush();
				};
				meet.src.connect(meet.node);
				meet.node.connect(ac.destination);
				window.addEventListener("beforeunload", meetLeave);
				if (opt.open) meetMark("case_open", opt.open); // the case on the screen right now is the first mark
				meetMount();
				meetEmit();
				const t0 = meet.t0;
				wbCall("meet_start", { lead: opt.lead || "", guest: opt.guest || "" }).then(function (j) {
					if (meet.t0 !== t0) { if (j.ok) wbCall("meet_drop", { id: j.id }); return; }  // given up meanwhile
					if (!j.ok) { wbToast("见客没开始：" + (j.error || "服务器没回答")); meetReset(); return; }
					Object.assign(meet, { id: j.id, guest: j.guest || meet.guest, lead: j.lead || meet.lead, folder: j.folder || "", hear: !!j.hear,
						err: j.hear ? "" : "服务器还没有转写密钥：录音照样存" });
					meetEmit();
					meetPump();
				});
				return { ok: true };
			}, function (err) {
				return { ok: false, error: err && err.name === "NotAllowedError" ? "麦克风没有被允许：请在弹出的提示里点「允许」" : "麦克风没打开（" + ((err && err.name) || "未知") + "）" };
			});
		}
		function meetReset() {
			meetStopMic();
			window.removeEventListener("beforeunload", meetLeave);
			Object.assign(meet, { on: false, phase: "", id: "", guest: "", lead: "", folder: "", t0: 0, seq: 0, at: 0, buf: [], n: 0, queue: [], marks: [], live: [], err: "", view: null });
			meetEmit();
			if (meet.root) { const r = meet.root; meet.root = null; setTimeout(function () { try { r.unmount(); } catch (err) {} const el = document.querySelector("[data-cs-meet-host]"); if (el) el.remove(); }, 0); }
		}
		function meetFollow() {
			wbCall("meet_get", { id: meet.id }).then(function (j) {
				if (!meet.on) return;
				if (j.ok) {
					meet.view = j.meet;
					if (j.meet.state === "done") { meet.phase = "done"; meetEmit(); return; }
					if (j.meet.state === "failed") { meet.phase = "failed"; meet.err = j.meet.error || "复盘没做完"; meetEmit(); return; }
				}
				meetEmit();
				setTimeout(meetFollow, 2500);
			});
		}
		// 复盘: the last piece, every piece up (two minutes at most for a slow network), then the server's review.
		function meetReview() {
			if (!meet.on) return;
			if (meet.phase === "rec") {
				meetMark("case_close", {});
				meet.phase = "send";
				meetFlush();
				meetStopMic();
				meet.ended = meetNow();
				window.removeEventListener("beforeunload", meetLeave);
				meetEmit();
			}
			const until = Date.now() + 120000;
			const wait = function () {
				if ((meet.queue.length || !meet.id) && Date.now() < until) { meetPump(); setTimeout(wait, 500); return; }
				if (!meet.id) { meet.phase = "failed"; meet.err = "服务器一直没回答，这次见客没存上"; meetEmit(); return; }
				meet.phase = "review";
				meet.err = meet.queue.length ? "有 " + meet.queue.length + " 段录音没传上去，复盘先用已传的" : "";
				meetEmit();
				wbCall("meet_review", { id: meet.id, events: meet.marks.splice(0), ended: meet.ended || 0 }).then(function (j) {
					if (!j.ok) { meet.phase = "failed"; meet.err = j.error; meetEmit(); return; }
					meet.view = j.meet;
					meetFollow();
				});
			};
			wait();
		}
		function meetDrop() {
			const id = meet.id;
			meetReset();
			if (id) wbCall("meet_drop", { id: id });
		}
		function meetMount() {
			if (meet.root || !document.body) return;
			if (!document.getElementById("cs-meet-css")) {
				const st = document.createElement("style");
				st.id = "cs-meet-css";
				st.textContent = MEET_CSS;
				document.head.appendChild(st);
			}
			const el = document.createElement("div");
			el.setAttribute("data-cs-meet-host", "1");
			document.body.appendChild(el);
			if (ReactDOM.createRoot) { meet.root = ReactDOM.createRoot(el); meet.root.render(React.createElement(MeetBar)); }
			else { ReactDOM.render(React.createElement(MeetBar), el); meet.root = { unmount: function () { ReactDOM.unmountComponentAtNode(el); } }; }
		}
		const MEET_CSS = [
			".cs-meet-bar { position: fixed; top: 10px; left: 50%; transform: translateX(-50%); z-index: 1760; display: flex; align-items: center; gap: 10px; padding: 6px 8px 6px 14px;",
			"  border-radius: 22px; background: var(--look-glass, rgba(255,255,255,.6)); border: 1px solid var(--look-glass-line, rgba(255,255,255,.7)); color: var(--look-ink, #1c1c1e);",
			"  backdrop-filter: blur(22px) saturate(1.6); -webkit-backdrop-filter: blur(22px) saturate(1.6); box-shadow: 0 8px 30px rgba(0,0,0,.14); font-size: 13px; max-width: calc(100vw - 32px); }",
			".cs-meet-bar .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--look-red, #ff453a); animation: cs-meet-blink 1.4s ease-in-out infinite; flex: none; }",
			"@keyframes cs-meet-blink { 50% { opacity: .3; } }",
			".cs-meet-bar .tm { font-variant-numeric: tabular-nums; font-weight: 600; } .cs-meet-bar .who { color: var(--look-ink2, #6e6e73); max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-meet-bar .lk { color: var(--look-red, #ff453a); font-weight: 600; } .cs-meet-bar .er { color: var(--look-orange, #c26a00); font-size: 12px; max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".cs-meet-btn { height: 30px; padding: 0 14px; border-radius: 15px; border: 1px solid var(--look-glass-line, rgba(255,255,255,.7)); background: transparent; color: inherit; font: inherit; cursor: pointer; white-space: nowrap; }",
			".cs-meet-btn.main { background: var(--look-accent, #2f6fe4); border-color: transparent; color: #fff; font-weight: 600; } .cs-meet-btn:hover { filter: brightness(1.06); }",
			".cs-meet-btn.rec { background: var(--look-red, #ff453a); border-color: transparent; color: #fff; font-weight: 600; }",
			".cs-meet-mask { position: fixed; inset: 0; z-index: 1780; display: grid; place-items: center; background: rgba(20,28,48,.16); backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); }",
			".cs-meet-card { width: min(620px, calc(100vw - 32px)); max-height: calc(100vh - 60px); overflow: auto; border-radius: 24px; padding: 18px 20px; display: flex; flex-direction: column; gap: 12px;",
			"  background: var(--look-glass, rgba(255,255,255,.62)); border: 1px solid var(--look-glass-line, rgba(255,255,255,.78)); color: var(--look-ink, #1c1c1e);",
			"  backdrop-filter: blur(28px) saturate(1.6); -webkit-backdrop-filter: blur(28px) saturate(1.6); box-shadow: 0 18px 60px rgba(0,0,0,.2); font-size: 13.5px; }",
			".cs-meet-card h3 { margin: 0; font-size: 17px; } .cs-meet-card .sub { color: var(--look-ink2, #6e6e73); font-size: 12.5px; }",
			".cs-meet-card .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; } .cs-meet-card .end { justify-content: flex-end; }",
			".cs-meet-card input, .cs-meet-card select { height: 34px; border-radius: 12px; border: 1px solid var(--look-glass-line, rgba(0,0,0,.1)); background: var(--look-soft, rgba(120,120,128,.1));",
			"  color: inherit; font: inherit; padding: 0 12px; min-width: 0; flex: 1; outline: none; }",
			".cs-meet-pick { display: flex; flex-direction: column; gap: 4px; max-height: 220px; overflow: auto; }",
			".cs-meet-pick button { text-align: left; padding: 8px 12px; border-radius: 12px; border: 1px solid transparent; background: var(--look-soft, rgba(120,120,128,.1)); color: inherit; font: inherit; cursor: pointer; }",
			".cs-meet-pick button.on { border-color: var(--look-accent, #2f6fe4); background: color-mix(in srgb, var(--look-accent, #2f6fe4) 14%, transparent); }",
			".cs-meet-pick small { color: var(--look-ink2, #6e6e73); margin-left: 8px; }",
			".cs-meet-sec { display: flex; flex-direction: column; gap: 4px; } .cs-meet-sec b { font-size: 12.5px; color: var(--look-ink2, #6e6e73); font-weight: 600; }",
			".cs-meet-sec ul { margin: 0; padding-left: 18px; } .cs-meet-sec li { margin: 2px 0; }",
			".cs-meet-kv { display: grid; grid-template-columns: 56px 1fr; gap: 4px 10px; } .cs-meet-kv span { color: var(--look-ink2, #6e6e73); }",
			".cs-meet-like { display: flex; gap: 8px; align-items: baseline; } .cs-meet-like i { font-style: normal; color: var(--look-red, #ff453a); }",
			".cs-meet-shot { max-height: 52vh; overflow: auto; border-radius: 14px; background: var(--look-soft, rgba(120,120,128,.1)); display: grid; place-items: center; min-height: 120px; }",
			".cs-meet-shot img { width: 100%; display: block; }",
			".cs-meet-link { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12px; word-break: break-all; padding: 8px 10px; border-radius: 10px; background: var(--look-soft, rgba(120,120,128,.1)); }"
		].join("\n");
		function meetClock(ms) { const s = Math.max(0, Math.floor((ms || 0) / 1000)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); }
		function useMeet() {
			const [, tick] = React.useState(0);
			React.useEffect(function () { return meetSub(function () { tick(function (n) { return n + 1; }); }); }, []);
			return meet;
		}
		function MeetBar() {
			const h = React.createElement;
			const m = useMeet();
			const [, sec] = React.useState(0);
			React.useEffect(function () { const t = setInterval(function () { sec(function (n) { return n + 1; }); }, 1000); return function () { clearInterval(t); }; }, []);
			const [sure, setSure] = React.useState(false);
			if (!m.on) return null;
			const likes = (m.view && m.view.live && m.view.live.length ? m.view.live : m.live) || [];
			if (m.phase === "done" || m.phase === "failed") return ReactDOM.createPortal(h(MeetResult, { m: m }), document.body);
			const v = m.view || {};
			const working = m.phase === "send" ? "正在传录音" + (m.queue.length > 1 ? "（还有 " + m.queue.length + " 段）" : "") + "…"
				: m.phase === "review" ? (v.step === "hear" || !v.step ? "正在转写（" + (v.heard || 0) + " / " + (v.segs || m.seq) + " 分钟）…" : v.step === "review" ? "正在归纳重点…" : v.step === "lead" ? "正在写客资…" : "正在存档…") : "";
			return h("div", { className: "cs-meet-bar", role: "status", "data-cs-meet": m.phase },
				m.phase === "rec" ? h("span", { className: "dot" }) : null,
				h("span", null, m.phase === "rec" ? "见客中" : "复盘"),
				m.phase === "rec" ? h("span", { className: "tm" }, meetClock(meetNow())) : null,
				m.guest ? h("span", { className: "who" }, m.guest) : null,
				likes.length ? h("span", { className: "lk", title: "从录音里听出喜欢：" + likes.map(function (x) { return x.title; }).join("、") }, "♥ " + likes.length) : null,
				working ? h("span", { className: "who", style: { maxWidth: 260 } }, working) : null,
				m.err ? h("span", { className: "er", title: m.err }, m.err) : null,
				m.phase === "rec" && m.queue.length > 1 ? h("span", { className: "er" }, m.queue.length + " 段待上传") : null,
				m.phase === "rec" ? h("button", { type: "button", className: "cs-meet-btn main", onClick: meetReview }, "复盘") : null,
				m.phase === "rec" ? (sure ? h("button", { type: "button", className: "cs-meet-btn rec", onClick: meetDrop, onMouseLeave: function () { setSure(false); } }, "确认放弃录音")
					: h("button", { type: "button", className: "cs-meet-btn", onClick: function () { setSure(true); } }, "放弃")) : null);
		}
		function MeetResult(props) {
			const h = React.createElement;
			const m = props.m;
			const v = m.view || {};
			const r = v.result || {};
			const g = r.review || {};
			const lead = r.lead || {};
			const files = r.files || {};
			const likes = r.likes || [];
			const kv = [["婚期", g.date], ["场地", g.venue], ["预算", g.budget], ["桌数", g.tables], ["喜好", g.style], ["电话", g.phone]].filter(function (x) { return x[1]; });
			const list = function (title, xs) { return xs && xs.length ? h("div", { className: "cs-meet-sec" }, h("b", null, title), h("ul", null, xs.map(function (x, i) { return h("li", { key: i }, x); }))) : null; };
			return h("div", { className: "cs-meet-mask", "data-cs-meet": m.phase },
				h("div", { className: "cs-meet-card", role: "dialog", "aria-label": "见客复盘" },
					h("div", { className: "row" }, h("h3", { style: { flex: 1 } }, "见客复盘" + (m.guest || lead.customer ? "：" + (lead.customer || m.guest) : "")),
						h("button", { type: "button", className: "cs-meet-btn", onClick: meetReset }, "关闭")),
					m.phase === "failed" ? h(React.Fragment, null, h("div", { className: "sub", style: { color: "var(--look-orange)" } }, m.err || "复盘没做完"),
						h("div", { className: "row end" }, h("button", { type: "button", className: "cs-meet-btn main", onClick: function () { meet.phase = "review"; meet.err = ""; meetEmit(); meetReview(); } }, "再复盘一次"))) : null,
					m.phase === "done" ? h(React.Fragment, null,
						h("div", { className: "sub" }, (lead.ok ? (lead.made ? "已新建客资：" : "已写进客资的跟进记录：") + (lead.customer || lead.name) : "客资没写上：" + (lead.error || "")) +
							(files.ok ? " · 录音、转写、复盘存在公司盘 " + files.dir : files.error ? " · " + files.error : "")),
						!r.key ? h("div", { className: "sub", style: { color: "var(--look-orange)" } }, "服务器还没有转写密钥（runtime\\" + (r.key_name || "dashscope.key") + "），这次只存了录音和操作记录；放上密钥后再点复盘会补上转写。") : null,
						r.key && !r.model && r.lines ? h("div", { className: "sub" }, "模型没有回答，下面只有转写里能直接看出的内容。") : null,
						g.summary ? h("div", { className: "cs-meet-sec" }, h("b", null, "聊了什么"), h("div", null, g.summary)) : null,
						kv.length ? h("div", { className: "cs-meet-kv" }, kv.map(function (x) { return h(React.Fragment, { key: x[0] }, h("span", null, x[0]), h("div", null, x[1])); })) : null,
						likes.length ? h("div", { className: "cs-meet-sec" }, h("b", null, "喜欢的案例（自动标出）"), likes.map(function (x, i) {
							return h("div", { key: i, className: "cs-meet-like" }, h("i", null, "♥"), h("span", null, x.title), h("span", { className: "sub" }, meetClock(x.t) + (x.why ? " · " + x.why : "")));
						})) : null,
						list("客人喜好", g.prefs), list("待确认", g.todo),
						(r.cases || []).length ? h("div", { className: "cs-meet-sec" }, h("b", null, "看过的案例"), h("div", { className: "sub" },
							r.cases.map(function (c) { return c.title + " " + meetClock(c.ms); }).join(" · "))) : null,
						r.unheard && r.unheard.length ? h("div", { className: "sub" }, "有 " + r.unheard.length + " 分钟没转写出来（录音照样存了）。") : null) : null));
		}
		function MeetStart(props) {
			const h = React.createElement;
			const [guest, setGuest] = React.useState("");
			const [q, setQ] = React.useState("");
			const [rows, setRows] = React.useState([]);
			const [lead, setLead] = React.useState(null);
			const [busy, setBusy] = React.useState(false);
			const [err, setErr] = React.useState("");
			React.useEffect(function () {
				if (!q.trim()) { setRows([]); return undefined; }
				let live = true;
				const t = setTimeout(function () { wbCall("lead_list", { q: q.trim(), size: 15 }).then(function (j) { if (live && j.ok) setRows(j.rows || []); }); }, 300);
				return function () { live = false; clearTimeout(t); };
			}, [q]);
			const go = function () {
				setBusy(true);
				setErr("");
				meetStart({ lead: lead ? lead.name : "", guest: guest.trim() || (lead ? lead.customer : ""), open: props.open }).then(function (j) {
					setBusy(false);
					if (!j.ok) setErr(j.error || "没开始");
					else props.close();
				});
			};
			return ReactDOM.createPortal(h("div", { className: "cs-meet-mask", onMouseDown: function (e) { if (e.target === e.currentTarget) props.close(); } },
				h("div", { className: "cs-meet-card", role: "dialog", "aria-label": "开始见客" },
					h("h3", null, "见客"),
					h("div", { className: "sub" }, "开始后录下这次面谈，同时记下你翻了哪些案例、放大了哪张图。客人说喜欢哪个案例，复盘时会自动标出来。录音存进这台客自己的文件夹，只有管理员和这台客的负责人能看。"),
					h("div", { className: "row" }, h("input", { value: guest, placeholder: "客人怎么称呼（可以不填，复盘时从录音里认）", "aria-label": "客人称呼", onChange: function (e) { setGuest(e.target.value); } })),
					h("div", { className: "row" }, h("input", { value: q, placeholder: "已经是客资？搜名字或电话，选上就写进这条客资", "aria-label": "搜客资", onChange: function (e) { setQ(e.target.value); } })),
					rows.length ? h("div", { className: "cs-meet-pick" }, rows.map(function (r) {
						return h("button", { key: r.name, type: "button", className: lead && lead.name === r.name ? "on" : "", onClick: function () { setLead(lead && lead.name === r.name ? null : r); } },
							r.customer || r.name, h("small", null, [r.source, r.state].filter(Boolean).join(" · ")));
					})) : null,
					lead ? h("div", { className: "sub" }, "复盘会写进客资「" + (lead.customer || lead.name) + "」的跟进记录。") : h("div", { className: "sub" }, "不选客资：复盘时新建一条。"),
					err ? h("div", { className: "sub", style: { color: "var(--look-orange)" } }, err) : null,
					h("div", { className: "row end" },
						h("button", { type: "button", className: "cs-meet-btn", onClick: props.close }, "取消"),
						h("button", { type: "button", className: "cs-meet-btn rec", disabled: busy, onClick: go }, busy ? "正在打开麦克风…" : "开始见客")))), document.body);
		}

		// ---- company-meet-v1: 案例分享给客人 (the site, 2026-12-04: 「最好是一个在线链接；做不到的话，至少能把一个案例生成一张拼图」) ----
		// The collage: the case's name and words on top, up to 12 pictures in rows of one height (the case page's own
		// layout, wbJustify), 1080 wide, for WeChat. The pictures are this desk's own (/company/workbench/img), so the
		// canvas can be read back.
		const COLLAGE_W = 1080;
		function collagePlan(pics, head) {
			const P = 44;
			const G = 10;
			const list = (pics || []).filter(function (x) { return x && x.width > 0 && x.height > 0; }).slice(0, 12);
			const rows = wbJustify(list, COLLAGE_W - 2 * P, list.length <= 2 ? 560 : list.length <= 6 ? 340 : 280, G);
			let y = P + (head || 150);
			const cells = [];
			rows.forEach(function (r) {
				const used = r.items.reduce(function (a, x) { return a + x.w; }, 0) + G * (r.items.length - 1);
				let x = P + Math.max(0, Math.floor((COLLAGE_W - 2 * P - used) / 2));
				r.items.forEach(function (c) { cells.push({ it: c.it, x: x, y: Math.round(y), w: c.w, h: Math.round(r.h) }); x += c.w + G; });
				y += r.h + G;
			});
			return { w: COLLAGE_W, h: Math.round(y - G + 70), cells: cells, pad: P };
		}
		function caseCollage(o) {
			const load = function (src) {
				return new Promise(function (res) {
					const im = new Image();
					im.onload = function () { res(im); };
					im.onerror = function () { res(null); };
					im.src = src;
				});
			};
			return Promise.all((o.pics || []).slice(0, 12).map(function (p) { return load(p.src); })).then(function (ims) {
				const pics = ims.map(function (im) { return im ? { im: im, width: im.naturalWidth, height: im.naturalHeight } : null; }).filter(Boolean);
				if (!pics.length) throw new Error("这个案例的图片没读出来");
				const plan = collagePlan(pics, o.sub ? 150 : 112);
				const cv = document.createElement("canvas");
				cv.width = plan.w;
				cv.height = plan.h;
				const g = cv.getContext && cv.getContext("2d");
				if (!g) throw new Error("这里画不了图");
				const font = "'PingFang SC','Microsoft YaHei','Noto Sans CJK SC',sans-serif";
				g.fillStyle = "#f7f4ef";
				g.fillRect(0, 0, plan.w, plan.h);
				g.textBaseline = "top";
				g.fillStyle = "#8a8378";
				g.font = "500 24px " + font;
				if (o.brand) g.fillText(o.brand, plan.pad, plan.pad);
				g.fillStyle = "#1f1d1a";
				g.font = "600 46px " + font;
				let title = String(o.title || "");
				while (title.length > 1 && g.measureText(title).width > plan.w - 2 * plan.pad) title = title.slice(0, -2) + "…";
				g.fillText(title, plan.pad, plan.pad + 36);
				if (o.sub) {
					g.fillStyle = "#6d675f";
					g.font = "400 26px " + font;
					let sub = String(o.sub);
					while (sub.length > 1 && g.measureText(sub).width > plan.w - 2 * plan.pad) sub = sub.slice(0, -2) + "…";
					g.fillText(sub, plan.pad, plan.pad + 96);
				}
				plan.cells.forEach(function (c) {
					const im = c.it.im;
					const s = Math.max(c.w / im.naturalWidth, c.h / im.naturalHeight);
					const sw = c.w / s;
					const sh = c.h / s;
					g.save();
					g.beginPath();
					if (g.roundRect) g.roundRect(c.x, c.y, c.w, c.h, 12); else g.rect(c.x, c.y, c.w, c.h);
					g.clip();
					g.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, c.x, c.y, c.w, c.h);
					g.restore();
				});
				g.fillStyle = "#a39b90";
				g.font = "400 22px " + font;
				g.textAlign = "center";
				g.fillText((o.brand ? o.brand + " · " : "") + "案例", plan.w / 2, plan.h - 48);
				return cv;
			});
		}
		function WbShare(props) {
			const h = React.createElement;
			const r = props.rec;
			const [tab, setTab] = React.useState("pic");
			const [shot, setShot] = React.useState(null); // { url, jpg, png } or { err }
			const [fwd, setFwd] = React.useState(false);
			const [links, setLinks] = React.useState(null);
			const [days, setDays] = React.useState(7);
			const [made, setMade] = React.useState(null);
			const [busy, setBusy] = React.useState(false);
			const fileName = String(r.title || "案例").replace(/[\\/:*?"<>|\s&]+/g, "").slice(0, 40) + "-拼图.jpg";
			React.useEffect(function () {
				let live = true;
				let url = "";
				const sub = [r.kind, r.hotel, r.tags].filter(Boolean).join(" · ").replace(/[,，]/g, " ");
				caseCollage({ title: r.title, sub: sub, brand: SITE_BRAND_LABEL && SITE_BRAND_LABEL !== "TDHarness" ? SITE_BRAND_LABEL : "", pics: props.pics }).then(function (cv) {
					return new Promise(function (res) { cv.toBlob(function (jpg) { cv.toBlob(function (png) { res({ jpg: jpg, png: png }); }, "image/png"); }, "image/jpeg", 0.9); });
				}).then(function (b) {
					if (!b.jpg) throw new Error("这张拼图没生成出来");
					url = URL.createObjectURL(b.jpg);
					if (live) setShot({ url: url, jpg: b.jpg, png: b.png }); else URL.revokeObjectURL(url);
				}).catch(function (e) { if (live) setShot({ err: (e && e.message) || "拼图没做出来" }); });
				meetMark("share", { case: r.name, title: r.title });
				return function () { live = false; if (url) URL.revokeObjectURL(url); };
			}, [r.name]);
			const listLinks = function () { wbCall("case_share_list", { name: r.name }).then(function (j) { setLinks(j.ok ? j : { on: false, rows: [], error: j.error }); }); };
			React.useEffect(function () { if (tab === "link" && !links) listLinks(); }, [tab]);
			const save = function () {
				const a = document.createElement("a");
				a.href = shot.url;
				a.download = fileName;
				a.style.display = "none";
				document.body.appendChild(a);
				a.click();
				a.remove();
			};
			const copyPic = function () {
				try {
					navigator.clipboard.write([new ClipboardItem({ "image/png": shot.png })]).then(function () { wbToast("拼图已复制，到微信里粘贴就能发"); }, function () { wbToast("这里复制不了图片，请用「保存图片」"); });
				} catch (err) { wbToast("这里复制不了图片，请用「保存图片」"); }
			};
			const make = function () {
				setBusy(true);
				wbCall("case_share_make", { name: r.name, days: days }).then(function (j) {
					setBusy(false);
					if (!j.ok) { wbToast(j.error); return; }
					setMade(j);
					try { navigator.clipboard.writeText(j.url); wbToast("链接已复制，" + j.days + " 天内有效"); } catch (err) {}
					listLinks();
				});
			};
			return ReactDOM.createPortal(h("div", { className: "cs-meet-mask", "data-wb-share": "1", onMouseDown: function (e) { if (e.target === e.currentTarget) props.close(); } },
				h("div", { className: "cs-meet-card", role: "dialog", "aria-label": "分享给客人" },
					h("div", { className: "row" }, h("h3", { style: { flex: 1 } }, "分享给客人：" + r.title), h("button", { type: "button", className: "cs-meet-btn", onClick: props.close }, "关闭")),
					h("div", { className: "row" },
						h("button", { type: "button", className: "cs-meet-btn" + (tab === "pic" ? " main" : ""), onClick: function () { setTab("pic"); } }, "生成拼图"),
						h("button", { type: "button", className: "cs-meet-btn" + (tab === "link" ? " main" : ""), onClick: function () { setTab("link"); } }, "在线链接")),
					tab === "pic" ? h(React.Fragment, null,
						h("div", { className: "cs-meet-shot" }, !shot ? h("span", { className: "sub" }, "正在拼图…") : shot.err ? h("span", { className: "sub" }, shot.err) : h("img", { src: shot.url, alt: "拼图" })),
						h("div", { className: "row end" },
							h("button", { type: "button", className: "cs-meet-btn", disabled: !shot || !!shot.err, onClick: function () { setFwd(true); } }, "转发给同事"),
							h("button", { type: "button", className: "cs-meet-btn", disabled: !shot || !!shot.err || !shot.png, onClick: copyPic }, "复制图片"),
							h("button", { type: "button", className: "cs-meet-btn main", disabled: !shot || !!shot.err, onClick: save }, "保存图片"))) : null,
					tab === "link" ? h(React.Fragment, null,
						!links ? h("div", { className: "sub" }, "正在读取…") : !links.on ? h("div", { className: "sub" }, links.error || "在线链接没开。发给客人请用「生成拼图」。") : h(React.Fragment, null,
							h("div", { className: "sub" }, "链接用公司自己的地址：只有在公司网络里、装了公司证书的电脑和手机能打开（适合店里的平板、同事之间）。发给公司外的客人请用「生成拼图」。"),
							h("div", { className: "sub" }, "打开不用登录，只能看这一个案例（不含价格），到期自动失效，随时可以停用。"),
							h("div", { className: "row" }, h("select", { value: days, "aria-label": "有效期", style: { flex: "none", width: 120 }, onChange: function (e) { setDays(Number(e.target.value)); } },
								[3, 7, 30].map(function (d) { return h("option", { key: d, value: d }, d + " 天有效"); })),
								h("button", { type: "button", className: "cs-meet-btn main", disabled: busy, onClick: make }, "生成链接并复制")),
							made ? h("div", { className: "cs-meet-link" }, made.url) : null,
							(links.rows || []).length ? h("div", { className: "cs-meet-sec" }, h("b", null, "发过的链接"), links.rows.map(function (x) {
								return h("div", { key: x.token, className: "row" }, h("span", { className: "sub", style: { flex: 1 } }, x.made.slice(5, 16).replace("T", " ") + " 发 · " + (x.live ? x.until.slice(5, 10) + " 前有效" : x.stopped ? "已停用" : "已过期")),
									x.live ? h("button", { type: "button", className: "cs-meet-btn", onClick: function () { try { navigator.clipboard.writeText(x.url); wbToast("链接已复制"); } catch (err) {} } }, "复制") : null,
									x.live ? h("button", { type: "button", className: "cs-meet-btn", onClick: function () { wbCall("case_share_stop", { token: x.token }).then(function () { listLinks(); }); } }, "停用") : null);
							})) : null)) : null),
				fwd && shot && shot.jpg ? h(ForwardSheet, { item: { title: fileName, name: fileName }, send: function (topics, note) { return forwardFile(new File([shot.jpg], fileName, { type: "image/jpeg" }), topics, note); },
					onClose: function () { setFwd(false); } }) : null), document.body);
		}
		function WbCase(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const [j, setJ] = React.useState(null);
			const [big, setBig] = React.useState(null);
			const [share, setShare] = React.useState(false);
			React.useEffect(function () { wbCall("case_get", { name: props.name }).then(setJ); }, [props.name]);
			// company-meet-v1: while a meeting is on, the case on the screen is noted (open, closed), on the meeting's clock
			const shownTitle = j && j.ok ? String(j.record.title || "") : "";
			React.useEffect(function () {
				if (!shownTitle) return undefined;
				meetMark("case_open", { case: props.name, title: shownTitle });
				return function () { meetMark("case_close", { case: props.name }); };
			}, [props.name, shownTitle]);
			if (!j) return h(WbSheet, { title: "…", close: props.close }, h("div", { className: "wb-muted" }, "正在读取…"));
			if (!j.ok) return h(WbSheet, { title: "", close: props.close }, h("div", { className: "wb-err" }, j.error));
			const r = j.record;
			const keys = ["kind", "hotel", "price", "price_note", "tags", "colors", "music", "venue_note", "description", "story"];
			const links = String(r.video || "").split(/\s+/).filter(function (x) { return /^https?:\/\//i.test(x); });
			const pics = (j.images || []).map(function (im) { return { key: String(im.idx), width: im.width, height: im.height, alt: im.caption || r.title,
				thumb: wbImg("case", r.name + "~" + im.idx, "t"), src: wbImg("case", r.name + "~" + im.idx, "f") }; });
			const sharePics = pics.length ? pics.map(function (x) { return { src: x.thumb, width: x.width, height: x.height }; }) : r.cover ? [{ src: wbImg("case", r.name, "f") }] : [];
			return h(WbSheet, { title: r.title, close: props.close, tools: h(React.Fragment, null,
					h("button", { type: "button", className: "wb-btn main", title: "做成拼图，或生成一个客人不用登录就能看的链接", onClick: function () { setShare(true); } }, "分享给客人"),
					props.edit ? h("button", { type: "button", className: "wb-btn", onClick: function () { props.edit(r); } }, "编辑") : null) },
				share ? h(WbShare, { rec: r, pics: sharePics, close: function () { setShare(false); } }) : null,
				// company-workbench-cases-v4: the pictures at their own proportions, in rows that fill the width; with none, the cover
				!(j.images || []).length && r.cover ? h("button", { type: "button", className: "wb-photo", "aria-label": "看大图", onClick: function () { setBig("c"); } }, h("img", { alt: r.title, src: wbImg("case", r.name, "f") })) : null,
				(j.images || []).length ? h(WbJustified, { items: pics, open: setBig }) : null,
				big ? h(WbViewer, { items: (j.images || []).length ? pics.map(function (x) { return { key: x.key, src: x.src, alt: r.title, name: r.title, w: x.width, h: x.height }; })
					: [{ key: "c", src: wbImg("case", r.name, "f"), alt: r.title, name: r.title }], cur: big, pick: setBig, close: function () { setBig(null); },
					full: true, track: { case: r.name, title: r.title } }) : null,
				h("div", { className: "wb-fields" }, keys.filter(function (k) { return r[k]; }).map(function (k) { return h("div", { key: k, className: /story|description|venue_note/.test(k) ? "wide" : "" }, h("span", null, wbL(cfg, "case." + k)), h("b", { style: { whiteSpace: "pre-wrap" } }, String(r[k]))); }),
					links.length ? h("div", { className: "wide" }, h("span", null, wbL(cfg, "case.video", "视频链接")), h("b", null, links.map(function (u, i) { return h("a", { key: i, href: u, target: "_blank", rel: "noopener noreferrer", style: { display: "block", color: "var(--accent)", wordBreak: "break-all" } }, links.length > 1 ? "视频 " + (i + 1) : "打开视频"); }))) : null));
		}
		function WbCaseForm(props) {
			const cfg = props.cfg;
			const h = React.createElement;
			const rec = props.rec || {};
			const keys = ["title", "kind", "hotel", "price", "price_note", "tags", "colors", "video", "music", "venue_note", "description", "story"];
			const [v, setV] = React.useState(function () { const o = {}; keys.forEach(function (k) { o[k] = rec[k] == null ? "" : String(rec[k]); }); return o; });
			const [err, setErr] = React.useState("");
			return h(WbSheet, { title: rec.name ? "编辑案例" : "新增案例", close: function () { props.close(null); },
				tools: h("button", { type: "button", className: "wb-btn main", onClick: function () {
					wbCall("case_save", rec.name ? { name: rec.name, fields: v } : { fields: v }).then(function (j) { if (!j.ok) { setErr(j.error); return; } props.close(j.record.name); });
				} }, "保存") },
				err ? h("div", { className: "wb-err", style: { margin: 0 } }, err) : null,
				h("div", { className: "wb-form" }, keys.map(function (k) {
					const on = function (e) { const x = e.target.value; setV(function (o) { const n = Object.assign({}, o); n[k] = x; return n; }); };
					const input = k === "kind" ? h("select", { value: v[k], onChange: on }, [h("option", { key: "", value: "" }, "—")].concat((cfg.case_kinds || []).map(function (x) { return h("option", { key: x, value: x }, x); })))
						: /story|description|venue_note/.test(k) ? h("textarea", { value: v[k], onChange: on }) : h("input", { value: v[k], onChange: on, placeholder: k === "tags" || k === "colors" ? "多个用逗号隔开" : k === "video" ? "视频链接，多个用空格隔开" : "" });
					return h("label", { key: k, className: /story|description|venue_note/.test(k) ? "wide" : "" }, wbL(cfg, "case." + k), input);
				})),
				h("div", { className: "wb-muted", style: { fontSize: 12 } }, "图片先在 ERPNext 的案例单据里上传（TDH Case），这里会显示。"));
		}
		function WbGlyph(props) {
			const size = (props && props.size) || 16;
			return React.createElement("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinejoin: "round", strokeLinecap: "round", "aria-hidden": true },
				React.createElement("rect", { x: 2, y: 2.5, width: 12, height: 11, rx: 1.5 }), React.createElement("path", { d: "M2 6h12M5 9h3M5 11h5" }));
		}
		function CaseGlyph(props) {
			const size = (props && props.size) || 16;
			return React.createElement("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinejoin: "round", strokeLinecap: "round", "aria-hidden": true },
				React.createElement("rect", { x: 2, y: 2, width: 5, height: 5, rx: 1 }), React.createElement("rect", { x: 9, y: 2, width: 5, height: 5, rx: 1 }),
				React.createElement("rect", { x: 2, y: 9, width: 5, height: 5, rx: 1 }), React.createElement("rect", { x: 9, y: 9, width: 5, height: 5, rx: 1 }));
		}
		exports.WorkbenchPage = WorkbenchPage;
		exports.CasesPage = CasesPage;
		exports.meetState = meet; // company-meet-v1: for the proofs
		exports.meetMark = meetMark;
		exports.meetWav = meetWav;
		exports.meetDown = meetDown;
		exports.collagePlan = collagePlan;
		exports.browserNeeded = browserNeeded; // company-opencli-silent-v1: 「the browser is wanted now」 (搜一批; the proof)
		// company-mail-v1: 邮箱 (the user, 2026-11-21: "在TDH做一个邮箱管理系统 放在左上角跟ERP 工件 插件 定时任务 放在一起
		// 叫邮箱 ... 登陆多个企业邮箱 ... 可以可视化 也可以直接让AI帮忙管理邮件和回复邮件"). The person's mailboxes (every
		// one for an admin) at the company server's mail layer (server/mail_api.py, over the provider's IMAP and SMTP),
		// through this desk's host (/company/mail/call, a header a page elsewhere cannot send here without asking).
		// Three columns: mailboxes and folders, the list, the mail; writing in place of the mail. 让助手回复 opens a
		// session with the mail named; the agent shows a preview before it sends (company-mail skill).
		// company-library-v1: 素材库. The company's reference pictures (server/library_api.py): filtered by 户外 / 室内,
		// then the area, then materials and colours (only what can be measured: the user, 2026-12-03, 「风格很难说 每个人的
		// 标准不同 我们只做可以量化的分类」). Anyone likes a picture or turns it away; an admin brings one back. 搜一批 puts a
		// line in the assistant: it searches in this person's own Chrome and sends what it keeps through the same cleaning.
		const LIB_PANEL = "company-library";
		let libAskFn = null;
		let libGiveFn = null;
		let libUseFn = null; // company-library-v2: 用到设计意向 (the picture and the ask into the conversation being worked in) // company-library-viewer-v1: 交给助手 (a new chat with the picture in its input box)
		function libCall(route, body) {
			return deskPost("/company/library/call", { "X-TDH-Library": "1" }, route, body).then(function (j) {
				j = j || { ok: false, error: "没有回答" };
				if (j.error === "bad-token") j.error = "TDH 的登录过期了，请重新打开 TDH。";
				if (j.error === "header") j.error = "这个页面不能打开素材库。";
				// The desk answered but could not reach the site (LAN and the cloud entry both down): also worth retrying.
				// Or the desk's own proxy to the site failed (company-proxy ECONNREFUSED / socket hang up / a timeout).
				if (j.error === "这台电脑连不上公司服务器。" || /^company-proxy |ECONNREFUSED|ECONNRESET|socket hang up|ETIMEDOUT|EAI_AGAIN|ENOTFOUND/.test(String(j.error || ""))) {
					j.error = "这台电脑连不上公司服务器（局域网和云入口都没通），会自动再试。";
					j.transient = true;
				}
				return j;
			});
		}
		// company-library-grid-v1: the grid pictures were made again as 3:4 (480x640); the version mark keeps a desk from
		// showing the old ones it kept for a day.
		function libImg(id, size) { return "/company/library/img?id=" + encodeURIComponent(id) + "&s=" + (size === "f" || size === "o" ? size : "t&v=34"); }
		const LIB_CSS = [
			// company-library-skin-v1 (the user, 2026-12-03: 「背景色要求跟皮肤颜色统一！」「我说的是！素材的背景皮肤」): the page lets
			// the TDH wash show through (sky top left, apricot bottom right) like the 助手 page; the filters sit on a glass card
			// and the pictures on glass, as the 今天 cards; light and dark follow body[data-ds-dark-theme]'s --look-* values.
			".tl-root { width: 100%; height: 100%; display: flex; flex-direction: column; overflow: hidden; background: transparent; color: var(--look-ink); font-family: " + FONT + "; font-size: 13px; }",
			".tl-bar { flex: none; margin: 10px 14px 2px; padding: 12px 16px 10px; display: flex; flex-direction: column; gap: 8px; border-radius: 22px; background: var(--look-glass); border: 1px solid var(--look-glass-line);",
			"  box-shadow: var(--look-shadow); backdrop-filter: blur(20px) saturate(1.6); -webkit-backdrop-filter: blur(20px) saturate(1.6); }",
			".tl-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }",
			".tl-k { width: 38px; flex: none; color: var(--look-ink2); font-size: 12px; }",
			".tl-chip { border: 1px solid var(--look-glass-line); background: var(--look-soft); color: var(--look-ink); border-radius: 999px; padding: 3px 11px; font-size: 12px; cursor: pointer; font-family: inherit; transition: background .2s, transform .3s " + LOOK_SPRING + "; }",
			".tl-chip:hover { background: var(--look-card); }",
			".tl-chip.on { background: var(--look-ink); border-color: transparent; color: var(--look-page); }",
			".tl-chip i { font-style: normal; color: var(--look-ink3); margin-left: 3px; font-size: 11px; } .tl-chip.on i { color: inherit; opacity: .7; }",
			".tl-sw { width: 20px; height: 20px; border-radius: 50%; border: 1px solid var(--look-glass-line); box-shadow: inset 0 0 0 0.5px rgba(0,0,0,.12); cursor: pointer; padding: 0; }",
			".tl-sw.on { outline: 2px solid var(--look-ink); outline-offset: 2px; }",
			"body[data-ds-dark-theme] .tl-sw { box-shadow: inset 0 0 0 1px rgba(255,255,255,.28); }",
			// company-library-grid-v1: rows that line up (the user, 2026-12-03: 「为什么对不齐」). The old masonry (CSS columns)
			// inside a box one screen tall put one picture per column and ran off to the right; now a grid that scrolls
			// down, every thumbnail cut to 3:4 (the whole picture is in the detail view), the label on one line.
			".tl-grid { flex: 1; overflow: auto; padding: 12px 14px 24px; display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); grid-auto-rows: max-content; gap: 12px; align-content: start; }",
			".tl-grid > .tl-note { grid-column: 1 / -1; }",
			".tl-card { border-radius: 16px; overflow: hidden; background: var(--look-glass); border: 1px solid var(--look-glass-line); box-shadow: var(--look-shadow); cursor: zoom-in; position: relative; min-width: 0;",
			"  backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); transition: transform .4s " + LOOK_SPRING + ", background .2s; }",
			".tl-card:hover { transform: translateY(-2px); background: var(--look-card); }",
			".tl-card img { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; display: block; }",
			".tl-cap { padding: 6px 10px 8px; font-size: 11.5px; color: var(--look-ink2); display: flex; justify-content: space-between; align-items: center; gap: 6px; }",
			".tl-cap > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".tl-dots { display: flex; gap: 2px; flex-shrink: 0; } .tl-dots span { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }",
			".tl-view { position: fixed; inset: 0; background: rgba(12,12,14,.95); display: flex; z-index: 1700; font-family: " + FONT + "; font-size: 13px; color: var(--look-ink); }",
			// company-library-viewer-v1: the picture zooms (buttons, wheel, trackpad pinch, double click) and pans by dragging.
			".tl-stage { flex: 1; position: relative; overflow: hidden; min-width: 0; cursor: grab; touch-action: none; user-select: none; }",
			".tl-stage.drag { cursor: grabbing; }",
			".tl-stage > img { position: absolute; left: 50%; top: 50%; max-width: none; max-height: none; user-select: none; -webkit-user-drag: none; pointer-events: none; }",
			".tl-tools { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 2px; background: rgba(28,28,32,.88); border-radius: 10px; padding: 4px 6px; z-index: 2; box-shadow: 0 4px 18px rgba(0,0,0,.35); white-space: nowrap; }",
			".tl-tool { background: transparent; border: 0; color: #fff; font-family: inherit; font-size: 12.5px; padding: 6px 9px; border-radius: 7px; cursor: pointer; }",
			".tl-tool:hover { background: rgba(255,255,255,.14); } .tl-tool:disabled { opacity: .35; cursor: default; background: transparent; }",
			".tl-sep { width: 1px; height: 18px; background: rgba(255,255,255,.22); margin: 0 4px; }",
			".tl-pct { color: rgba(255,255,255,.8); min-width: 46px; text-align: center; font-size: 12px; }",
			".tl-nav { position: absolute; top: 50%; transform: translateY(-50%); width: 42px; height: 68px; border: 0; border-radius: 10px; background: rgba(28,28,32,.55); color: #fff; font-size: 26px; line-height: 1; cursor: pointer; z-index: 2; }",
			".tl-nav:hover { background: rgba(28,28,32,.85); } .tl-nav.l { left: 14px; } .tl-nav.r { right: 14px; }",
			".tl-side { width: 300px; flex: none; padding: 16px; background: var(--look-card); color: var(--look-ink); overflow: auto; display: flex; flex-direction: column; gap: 10px; }",
			".tl-btn { border: 1px solid var(--look-glass-line); background: var(--look-glass); color: var(--look-ink); border-radius: 12px; padding: 6px 12px; font-size: 12.5px; cursor: pointer; font-family: inherit;",
			"  backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); transition: transform .3s " + LOOK_SPRING + ", background .2s; }",
			".tl-btn:hover { background: var(--look-card); } .tl-side .tl-btn { background: var(--look-soft); }",
			".tl-btn.main { background: var(--look-ink); color: var(--look-page); border-color: transparent; font-weight: 600; }",
			".tl-btn.main:hover { background: var(--look-ink); transform: translateY(-1px); }",
			".tl-note { font-size: 12px; color: var(--look-ink2); line-height: 1.6; }",
			// company-library-v2: 好 / 不好 / 删除 on a card (shown on hover, and always once voted), the drop area, reconnecting.
			".tl-qa { position: absolute; right: 8px; top: 8px; display: flex; gap: 4px; opacity: 0; transition: opacity .15s; }",
			".tl-card:hover .tl-qa, .tl-qa.has { opacity: 1; }",
			".tl-qa button { border: 1px solid var(--look-glass-line); background: var(--look-glass); color: var(--look-ink); border-radius: 999px; padding: 3px 9px; font-size: 11.5px; cursor: pointer; font-family: inherit;",
			"  backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); box-shadow: var(--look-shadow); }",
			".tl-qa button.on { background: var(--look-ink); color: var(--look-page); border-color: transparent; }",
			".tl-qa button.warn { background: #d9473f; color: #fff; border-color: transparent; }",
			".tl-drop { position: absolute; inset: 10px; z-index: 5; border: 2px dashed var(--look-ink2); border-radius: 22px; display: flex; align-items: center; justify-content: center;",
			"  background: var(--look-glass); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); font-size: 15px; color: var(--look-ink); pointer-events: none; }",
			".tl-offline { font-size: 12px; color: var(--look-ink); background: var(--look-soft); border-radius: 10px; padding: 6px 10px; }",
			".tl-oops { margin: 40px auto; max-width: 420px; padding: 18px 20px; border-radius: 22px; background: var(--look-glass); border: 1px solid var(--look-glass-line); color: var(--look-ink);",
			"  box-shadow: var(--look-shadow); font-family: " + FONT + "; font-size: 13px; line-height: 1.7; }",
			// company-meet-v1: the cases' viewer full screen: the picture alone, its buttons on dark glass over it, gone while
			// the mouse rests; the desk's own columns hidden while it is open
			".tl-view.wb-full { background: #000; }",
			".wb-fv-bar { position: absolute; top: 12px; right: 14px; z-index: 3; display: flex; align-items: center; gap: 6px; padding: 6px 6px 6px 14px; border-radius: 20px; max-width: 48vw;",
			"  background: rgba(30,30,34,.42); border: 1px solid rgba(255,255,255,.14); color: #fff; backdrop-filter: blur(20px) saturate(1.5); -webkit-backdrop-filter: blur(20px) saturate(1.5);",
			"  transition: opacity .35s; box-shadow: 0 6px 24px rgba(0,0,0,.3); }",
			".wb-fv-bar .t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; } .wb-fv-bar .n { flex: none; color: rgba(255,255,255,.7); font-variant-numeric: tabular-nums; margin-right: 4px; }",
			".wb-fv-bar .tl-btn { flex: none; background: rgba(255,255,255,.12); border-color: rgba(255,255,255,.16); color: #fff; }",
			".wb-fv-bar .tl-btn:hover { background: rgba(255,255,255,.22); } .wb-fv-bar .tl-btn.main { background: var(--look-accent); border-color: transparent; color: #fff; }",
			".tl-view.wb-full .tl-tools, .tl-view.wb-full .tl-nav { transition: opacity .35s; }",
			".tl-view.wb-full.idle .wb-fv-bar, .tl-view.wb-full.idle .tl-tools, .tl-view.wb-full.idle .tl-nav { opacity: 0; pointer-events: none; }",
			".tl-view.wb-full.idle .tl-stage { cursor: none; }",
			"html[data-cs-view-full] .cs-chat-dock, html[data-cs-view-full] [data-rightbar-col], html[data-cs-view-full] .cs-mid-switch { visibility: hidden !important; }"
		].join("\n");
		function LibGlyph(props) {
			const size = (props && props.size) || 16;
			return React.createElement("svg", {
				width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.3,
				strokeLinejoin: "round", strokeLinecap: "round", "aria-hidden": true
			},
				React.createElement("rect", { x: 1.8, y: 2.6, width: 12.4, height: 10.8, rx: 1.8 }),
				React.createElement("circle", { cx: 5.6, cy: 6.2, r: 1.3 }),
				React.createElement("path", { d: "M2.4 12.2 6.6 8.4l2.6 2.4 1.8-1.6 2.6 2.4" })
			);
		}
		// company-library-viewer-v1 (the user, 2026-12-03: 「点击应该放大 和 缩小 转发等功能包括发给AI」): the big picture of the
		// 素材库. Fit to the window first; 放大 / 缩小 / 适应窗口 / 1:1, the wheel or a trackpad pinch zooms where the pointer
		// is, a double click switches fit and 1:1, dragging moves it. ← → the one before / after, Esc closes, + - 0 zoom.
		function LibViewer(props) {
			const h = React.createElement;
			const stage = React.useRef(null);
			const [nat, setNat] = React.useState(null);
			const [z, setZ] = React.useState({ s: 0, x: 0, y: 0 }); // s 0: fit to the window
			const [dragging, setDragging] = React.useState(false);
			const [box, setBox] = React.useState(null);
			const drag = React.useRef(null);
			const live = React.useRef({});
			React.useEffect(function () { setNat(null); setZ({ s: 0, x: 0, y: 0 }); }, [props.src]);
			function fit() {
				const el = stage.current;
				if (!el || !nat) return 1;
				return Math.max(0.02, Math.min((el.clientWidth - 40) / nat[0], (el.clientHeight - 90) / nat[1]));
			}
			const scale = z.s || fit();
			function zoomTo(next, cx, cy) {
				const el = stage.current;
				if (!el || !nat) return;
				const cur = z.s || fit();
				const s2 = Math.max(0.05, Math.min(8, next));
				if (props.onZoom) props.onZoom(s2 / fit()); // company-meet-v1: the cases' viewer notes a zoom during a meeting
				const px = (cx == null ? el.clientWidth / 2 : cx) - el.clientWidth / 2;
				const py = (cy == null ? el.clientHeight / 2 : cy) - el.clientHeight / 2;
				setZ({ s: s2, x: px - (px - z.x) * s2 / cur, y: py - (py - z.y) * s2 / cur });
			}
			live.current = { zoomTo: zoomTo, scale: scale, props: props, fitNow: function () { setZ({ s: 0, x: 0, y: 0 }); } };
			React.useEffect(function () {
				const el = stage.current;
				if (!el) return undefined;
				const onWheel = function (e) {
					e.preventDefault();
					const L = live.current;
					const r = el.getBoundingClientRect();
					const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0022));
					L.zoomTo(L.scale * k, e.clientX - r.left, e.clientY - r.top);
				};
				el.addEventListener("wheel", onWheel, { passive: false });
				const onKey = function (e) {
					const L = live.current;
					if (L.props.busy && L.props.busy()) return; // the forward sheet is open: its Esc is its own
					const t = e.target && e.target.tagName;
					if (t === "INPUT" || t === "TEXTAREA" || t === "SELECT") return;
					if (e.key === "Escape") { e.preventDefault(); L.props.onClose(); }
					else if (e.key === "ArrowLeft") { e.preventDefault(); L.props.onPrev(); }
					else if (e.key === "ArrowRight") { e.preventDefault(); L.props.onNext(); }
					else if (e.key === "+" || e.key === "=") L.zoomTo(L.scale * 1.25);
					else if (e.key === "-") L.zoomTo(L.scale / 1.25);
					else if (e.key === "0") L.fitNow();
				};
				window.addEventListener("keydown", onKey);
				const onResize = function () { setBox([el.clientWidth, el.clientHeight]); };
				window.addEventListener("resize", onResize);
				onResize();
				return function () { el.removeEventListener("wheel", onWheel); window.removeEventListener("keydown", onKey); window.removeEventListener("resize", onResize); };
			}, []);
			function down(e) {
				if (e.button !== 0) return;
				drag.current = { x0: e.clientX, y0: e.clientY, x: z.x, y: z.y, s: scale };
				setDragging(true);
				try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
			}
			function move(e) {
				const d = drag.current;
				if (!d) return;
				setZ({ s: d.s, x: d.x + e.clientX - d.x0, y: d.y + e.clientY - d.y0 });
			}
			function up() { drag.current = null; setDragging(false); }
			function dbl(e) {
				const r = stage.current.getBoundingClientRect();
				if (z.s && Math.abs(z.s - 1) < 0.01) setZ({ s: 0, x: 0, y: 0 });
				else zoomTo(1, e.clientX - r.left, e.clientY - r.top);
			}
			const tool = function (label, title, onClick, disabled) {
				return h("button", { type: "button", className: "tl-tool", title: title, disabled: !!disabled, onClick: function (e) { e.stopPropagation(); onClick(); } }, label);
			};
			const keep = function (e) { e.stopPropagation(); };
			const imgStyle = nat ? { width: nat[0] * scale + "px", height: nat[1] * scale + "px", transform: "translate(calc(-50% + " + z.x + "px), calc(-50% + " + z.y + "px))" } : { visibility: "hidden" };
			return h("div", { className: "tl-stage" + (dragging ? " drag" : ""), ref: stage, "data-box": box ? box.join("x") : "", onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up, onDoubleClick: dbl },
				h("img", { src: props.src, alt: props.alt || "", draggable: false, style: imgStyle, onLoad: function (e) { setNat([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight]); } }),
				h("div", { className: "tl-tools", onPointerDown: keep, onDoubleClick: keep },
					tool("‹ 上一张", "上一张（←）", props.onPrev, !props.hasPrev),
					tool("下一张 ›", "下一张（→）", props.onNext, !props.hasNext),
					h("span", { className: "tl-sep" }),
					tool("−", "缩小（-）", function () { zoomTo(scale / 1.25); }),
					h("span", { className: "tl-pct" }, Math.round(scale * 100) + "%"),
					tool("+", "放大（+）", function () { zoomTo(scale * 1.25); }),
					tool("适应窗口", "整张放进窗口（0）", function () { setZ({ s: 0, x: 0, y: 0 }); }),
					tool("1:1", "原始大小", function () { zoomTo(1); }),
					h("span", { className: "tl-sep" }),
					tool("关闭", "关闭（Esc）", props.onClose)),
				props.hasPrev ? h("button", { type: "button", className: "tl-nav l", title: "上一张（←）", onPointerDown: keep, onDoubleClick: keep, onClick: props.onPrev }, "‹") : null,
				props.hasNext ? h("button", { type: "button", className: "tl-nav r", title: "下一张（→）", onPointerDown: keep, onDoubleClick: keep, onClick: props.onNext }, "›") : null);
		}
		function LibraryPage() {
			const h = React.createElement;
			const [facets, setFacets] = React.useState(null);
			const [scene, setScene] = React.useState("");
			const [zone, setZone] = React.useState("");
			const [mats, setMats] = React.useState([]);
			const [cols, setCols] = React.useState([]);
			const [status, setStatus] = React.useState("ok");
			const [sort, setSort] = React.useState("score");
			const [list, setList] = React.useState(null);
			const [err, setErr] = React.useState("");
			const [sel, setSel] = React.useState(null);
			// company-upscale-v1: 「看原图」 — the picture as it came in, next to the AI-upscaled one the library keeps.
			const [orig, setOrig] = React.useState(false);
			React.useEffect(function () { setOrig(false); }, [sel && sel.id]);
			const [queue, setQueue] = React.useState(null);
			const seq = React.useRef(0);
			// company-library-v2: reconnecting after a failed call (the pictures already shown stay), pictures being added,
			// a file dragged over the page, the card whose 删除 waits for a second press.
			const [offline, setOffline] = React.useState(false);
			const [tick, setTick] = React.useState(0);
			const [adding, setAdding] = React.useState(0);
			const [dragOn, setDragOn] = React.useState(false);
			const [confirmDel, setConfirmDel] = React.useState("");
			const fileIn = React.useRef(null);
			const tax = (facets && facets.taxonomy) || { scenes: [], zones: {}, materials: [], colors: [] };
			const counts = (facets && facets.counts) || { scene: {}, zone: {}, material: {} };
			const admin = !!(facets && facets.admin);
			function loadFacets() {
				return libCall("facets", {}).then(function (j) {
					if (!j || !j.ok) { setErr((j && j.error) || "素材库没打开"); setOffline(!!(j && j.transient)); return; }
					setErr(""); setOffline(false); setFacets(j);
				});
			}
			function loadList() {
				const n = ++seq.current;
				more.current = false;
				return libCall("list", { scene: scene, zone: zone, materials: mats, colors: cols, status: status, sort: sort, limit: 120 }).then(function (j) {
					if (n !== seq.current) return;
					// company-library-v2: a failed call does not empty the page (bobi saw it all go: 「大家都没了」); it reconnects.
					if (!j || !j.ok) {
						setErr((j && j.error) || "图片没打开");
						setOffline(!!(j && j.transient));
						setList(function (old) { return old && old.items && old.items.length ? old : { items: [], total: 0, failed: true }; });
						return;
					}
					setErr(""); setOffline(false); setList(j);
				});
			}
			// company-library-grid-v1: the next 120 when the grid is scrolled near its end (one page used to be all).
			const more = React.useRef(false);
			function loadMore() {
				if (more.current || !list || list.items.length >= list.total) return;
				more.current = true;
				const n = seq.current;
				libCall("list", { scene: scene, zone: zone, materials: mats, colors: cols, status: status, sort: sort, limit: 120, offset: list.items.length }).then(function (j) {
					more.current = false;
					if (n !== seq.current || !j || !j.ok) return;
					setList(function (old) {
						const have = {};
						old.items.forEach(function (it) { have[it.id] = 1; });
						return Object.assign({}, j, { items: old.items.concat(j.items.filter(function (it) { return !have[it.id]; })) });
					});
				}, function () { more.current = false; });
			}
			function onGridScroll(e) {
				const g = e.currentTarget;
				if (g.scrollTop + g.clientHeight > g.scrollHeight - 800) loadMore();
			}
			function loadQueue() {
				return libCall("status", {}).then(function (j) { if (j && j.ok) setQueue(j); });
			}
			React.useEffect(function () {
				const st = document.createElement("style");
				st.textContent = LIB_CSS;
				document.head.appendChild(st);
				loadFacets(); loadQueue();
				const t = setInterval(loadQueue, 20000);
				return function () { clearInterval(t); st.remove(); };
			}, []);
			React.useEffect(function () { loadList(); }, [scene, zone, mats.join("|"), cols.join("|"), status, sort]);
			// company-library-v2: while the desk or the site is away, try again every 8 s until it answers.
			React.useEffect(function () {
				if (!offline) return undefined;
				const t = setTimeout(function () { loadFacets(); loadList(); loadQueue(); setTick(function (x) { return x + 1; }); }, 8000);
				return function () { clearTimeout(t); };
			}, [offline, tick]);
			// Pictures pasted while the 素材库 is in front (not into a text box) are added.
			React.useEffect(function () {
				const onPaste = function (e) {
					const root = document.querySelector(".tl-root");
					if (!root || !root.offsetParent || sel) return;
					const a = document.activeElement;
					if (a && a !== document.body && !root.contains(a)) return;
					if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable)) return;
					const files = e.clipboardData && e.clipboardData.files;
					if (files && files.length) { e.preventDefault(); addFiles(files); }
				};
				document.addEventListener("paste", onPaste);
				return function () { document.removeEventListener("paste", onPaste); };
			});
			function toggle(arr, setArr, v) { setArr(arr.indexOf(v) >= 0 ? arr.filter(function (x) { return x !== v; }) : arr.concat([v])); }
			function chip(label, on, onClick, n) {
				return h("button", { key: label, className: "tl-chip" + (on ? " on" : ""), onClick: onClick }, label, n != null ? h("i", null, n) : null);
			}
			function act(id, action) {
				return libCall("feedback", { id: id, action: action }).then(function (j) {
					if (!j || !j.ok) { setErr((j && j.error) || "没改成"); return; }
					// company-library-v2: the card changes in place (a deleted one leaves the 在库 grid), no reload of the page.
					setSel(function (old) { return old && old.id === id ? j.item : old; });
					setList(function (old) {
						if (!old) return old;
						const gone = action === "delete" && status === "ok";
						return Object.assign({}, old, {
							total: gone ? Math.max(0, old.total - 1) : old.total,
							items: old.items.filter(function (x) { return !(gone && x.id === id); }).map(function (x) {
								return x.id === id ? Object.assign({}, x, { likes: j.item.likes, dislikes: j.item.dislikes, liked: j.item.liked, disliked: j.item.disliked, status: j.item.status }) : x;
							})
						});
					});
					if (action === "delete" || action === "restore") loadFacets();
				});
			}
			// One vote a person: pressing 好 again takes it back; 不好 the same.
			function vote(it, kind) {
				return act(it.id, kind === "good" ? (it.liked ? "clear" : "good") : (it.disliked ? "clear" : "bad"));
			}
			function del(it) {
				if (confirmDel !== it.id) {
					setConfirmDel(it.id);
					setTimeout(function () { setConfirmDel(function (c) { return c === it.id ? "" : c; }); }, 3000);
					return;
				}
				setConfirmDel("");
				act(it.id, "delete").then(function () { csToast("删掉了（在「已淘汰」里，管理员能放回来）"); });
			}
			// company-library-v2: 添加图片 — chosen, dragged in or pasted; each one through the same cleaning as 同事分享.
			function libPictureData(file) {
				const plain = /^image\/(jpeg|png|webp|bmp)$/.test(file.type) && file.size <= 12 * 1024 * 1024;
				const asUrl = function (blob) {
					return new Promise(function (res, rej) { const fr = new FileReader(); fr.onload = function () { res(String(fr.result)); }; fr.onerror = function () { rej(new Error("read")); }; fr.readAsDataURL(blob); });
				};
				if (plain) return asUrl(file);
				return createImageBitmap(file).then(function (bmp) {
					const k = Math.min(1, 4096 / Math.max(bmp.width, bmp.height));
					const c = document.createElement("canvas");
					c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
					c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
					return new Promise(function (res) { c.toBlob(res, "image/jpeg", 0.92); });
				}).then(asUrl);
			}
			function addFiles(fileList) {
				const pics = Array.prototype.filter.call(fileList || [], function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|bmp)$/i.test(f.name || ""); });
				if (!pics.length) { csToast("没有能收的图片（JPG、PNG、WebP）"); return Promise.resolve(0); }
				setAdding(function (n) { return n + pics.length; });
				let okN = 0;
				const bad = [];
				return pics.reduce(function (chain, f) {
					return chain.then(function () {
						return libPictureData(f).then(function (url) { return libCall("upload", { name: f.name || "picture", image: url }); }).then(function (j) {
							if (j && j.ok) okN++; else bad.push((j && j.error) || "没传上");
						}, function () { bad.push("这张读不了"); }).then(function () { setAdding(function (n) { return Math.max(0, n - 1); }); });
					});
				}, Promise.resolve()).then(function () {
					csToast(okN ? "收到 " + okN + " 张：正在去水印、补清晰度、打标签，几分钟后出现在库里" + (bad.length ? "；" + bad.length + " 张没收：" + bad[0] : "") : "没收进来：" + (bad[0] || "不是图片"));
					loadQueue();
					return okN;
				});
			}
			function retag(id, patch) {
				return libCall("tag", Object.assign({ id: id }, patch)).then(function (j) {
					if (!j || !j.ok) { setErr((j && j.error) || "没改成"); return; }
					setSel(j.item); loadList(); loadFacets();
				});
			}
			function open(it) {
				const want = it.id;
				openId.current = want;
				setSel(function (old) { return old && old.id === want ? old : Object.assign({ notes: {}, materials: [], color_shares: [] }, it); });
				libCall("item", { id: want }).then(function (j) { if (j && j.ok && openId.current === want) setSel(j.item); });
			}
			// company-library-viewer-v1: the one before / after in the grid as it is (the next 120 come when near the end).
			const openId = React.useRef("");
			const [fwd, setFwd] = React.useState(false);
			const fwdOpen = React.useRef(false);
			fwdOpen.current = fwd;
			const items = list ? list.items : [];
			const at = sel ? items.findIndex(function (it) { return it.id === sel.id; }) : -1;
			function step(d) {
				const j = at + d;
				if (at < 0 || j < 0 || j >= items.length) return;
				if (j >= items.length - 5) loadMore();
				open(items[j]);
			}
			function selName() {
				const base = [sel.zone, sel.label].filter(Boolean).join("-").replace(/[\\/:*?"<>|\s&]+/g, "") || "素材";
				return base.slice(0, 40) + "-" + sel.id + (orig ? "-原图" : "") + ".jpg";
			}
			function selFile() {
				const name = selName();
				return fetch(libImg(sel.id, orig ? "o" : "f"), { credentials: "same-origin" }).then(function (r) {
					if (!r.ok) throw new Error("HTTP " + r.status);
					return r.blob();
				}).then(function (b) { return new File([b], name, { type: b.type || "image/jpeg" }); });
			}
			function download() {
				const a = document.createElement("a");
				a.href = libImg(sel.id, orig ? "o" : "f");
				a.download = selName();
				a.style.display = "none";
				document.body.appendChild(a);
				a.click();
				a.remove();
			}
			function give() {
				if (!libGiveFn) return;
				selFile().then(function (f) {
					libCall("used", { ids: [sel.id] });
					setSel(null);
					return libGiveFn(f);
				}, function () { csToast("这张图没读出来，稍后再试"); });
			}
			// company-library-v2: 用到设计意向 (bobi: 「如果意向做得不好 哪一part需要替换 我在这里面选择 我可以直接告诉AI」): the
			// picture goes into the conversation being worked in, with the ask; the person names which part, the
			// wedding-design-intent skill swaps that one picture and makes the PDF again.
			function useInIntent() {
				if (!libUseFn) return;
				const what = [sel.zone, sel.label].filter(Boolean).join(" · ") || "素材库的图";
				const line = "用这张素材库的图（" + what + "）替换设计意向里的「 」那一块（例如 主仪式第 2 张），别的不动，改完重新出 PDF。";
				selFile().then(function (f) {
					libCall("used", { ids: [sel.id] });
					setSel(null);
					return libUseFn(f, line);
				}, function () { csToast("这张图没读出来，稍后再试"); });
			}
			function askSearch() {
				const where = [scene || "户外", zone].filter(Boolean).join(" ");
				const line = "帮我给素材库搜一批「" + (where || "婚礼") + (mats.length ? " " + mats.join(" ") : "") + "」的真实婚礼现场图片：用我的 Chrome 在小红书和 Pinterest 搜，挑好的下载进素材库（按 material-library 技能做）。";
				if (libAskFn) libAskFn(line);
				browserNeeded();               // company-opencli-silent-v1: the browser is wanted now: say so if it is not connected
			}
			const zones = scene ? (tax.zones[scene] || []) : [];
			const waiting = queue && queue.waiting ? queue.waiting.length : 0;
			const bar = h("div", { className: "tl-bar" },
				h("div", { className: "tl-row" },
					h("span", { className: "tl-k" }, "场景"),
					chip("全部", !scene, function () { setScene(""); setZone(""); }),
					tax.scenes.map(function (s) { return chip(s, scene === s, function () { setScene(s); setZone(""); }, counts.scene[s] || 0); }),
					h("span", { style: { flex: 1 } }),
					h("span", { className: "tl-note" }, (facets ? facets.total : 0) + " 张" + (waiting ? " · 还有 " + waiting + " 批在处理" : "")),
					h("select", { className: "tl-btn", value: sort, onChange: function (e) { setSort(e.target.value); } },
						h("option", { value: "score" }, "综合评分"), h("option", { value: "people" }, "大家觉得好"), h("option", { value: "new" }, "最新"), h("option", { value: "used" }, "最常用")),
					h("select", { className: "tl-btn", value: status, onChange: function (e) { setStatus(e.target.value); } },
						h("option", { value: "ok" }, "在库"), h("option", { value: "rejected" }, "已淘汰"), h("option", { value: "pending" }, "待打标签")),
					h("button", { className: "tl-btn", title: "群里看到的好图：选文件，或直接拖进来、粘贴", onClick: function () { if (fileIn.current) fileIn.current.click(); } }, adding ? "添加中… " + adding : "添加图片"),
					h("input", { ref: fileIn, type: "file", accept: "image/*", multiple: true, style: { display: "none" }, onChange: function (e) { addFiles(e.target.files); e.target.value = ""; } }),
					h("button", { className: "tl-btn main", onClick: askSearch }, "搜一批")),
				scene ? h("div", { className: "tl-row" },
					h("span", { className: "tl-k" }, "区域"),
					chip("全部", !zone, function () { setZone(""); }),
					zones.map(function (z) { return chip(z, zone === z, function () { setZone(z); }, counts.zone[scene + "/" + z] || 0); })) : null,
				h("div", { className: "tl-row" },
					h("span", { className: "tl-k" }, "材质"),
					tax.materials.map(function (m) { return chip(m, mats.indexOf(m) >= 0, function () { toggle(mats, setMats, m); }, counts.material[m] || 0); })),
				h("div", { className: "tl-row" },
					h("span", { className: "tl-k" }, "颜色"),
					tax.colors.map(function (c) {
						return h("button", { key: c.name, title: c.name, className: "tl-sw" + (cols.indexOf(c.name) >= 0 ? " on" : ""), style: { background: c.hex }, onClick: function () { toggle(cols, setCols, c.name); } });
					}),
					cols.length ? h("button", { className: "tl-chip", onClick: function () { setCols([]); } }, "清除颜色") : null),
				offline ? h("div", { className: "tl-offline" }, "正在重连… " + err + " 已有的图照常看。") :
					err ? h("div", { className: "tl-note", style: { color: T.err } }, err) : null);
			const grid = h("div", { className: "tl-grid", onScroll: onGridScroll },
				list && !list.items.length ? h("div", { className: "tl-note" }, list.failed || err ? "图片还没取到，连上后会自动出现。" :
					status === "ok" ? "这个条件下还没有图。点「搜一批」让助手去找，或者点「添加图片」把群里看到的好图加进来。" : "没有。") : null,
				(list ? list.items : []).map(function (it) {
					const stop = function (fn) { return function (e) { e.stopPropagation(); fn(); }; };
					return h("div", { key: it.id, className: "tl-card", onClick: function () { open(it); } },
						h("img", { src: libImg(it.id, "t"), loading: "lazy", alt: it.label || "" }),
						status === "ok" ? h("div", { className: "tl-qa" + (it.liked || it.disliked || confirmDel === it.id ? " has" : "") },
							h("button", { type: "button", className: it.liked ? "on" : "", title: "我觉得好（再点一下取消）", onClick: stop(function () { vote(it, "good"); }) }, "好" + (it.likes ? " " + it.likes : "")),
							h("button", { type: "button", className: it.disliked ? "on" : "", title: "我觉得不好（再点一下取消）", onClick: stop(function () { vote(it, "bad"); }) }, "不好" + (it.dislikes ? " " + it.dislikes : "")),
							h("button", { type: "button", className: confirmDel === it.id ? "warn" : "", title: "删掉这张（管理员能从「已淘汰」放回来）", onClick: stop(function () { del(it); }) }, confirmDel === it.id ? "确认删除" : "删除")) : null,
						h("div", { className: "tl-cap" },
							h("span", { title: [it.zone, it.label].filter(Boolean).join(" · ") || it.scene }, [it.zone, it.label].filter(Boolean).join(" · ") || it.scene),
							h("span", { className: "tl-dots" }, (it.colors || []).slice(0, 4).map(function (c, i) { return h("span", { key: i, style: { background: c } }); }))));
				}),
				list && list.items.length ? h("div", { className: "tl-note", style: { textAlign: "center", padding: "6px 0 2px" } },
					list.items.length < list.total ? "已显示 " + list.items.length + " / " + list.total + " 张，往下滚接着加载" : "共 " + list.total + " 张，到底了") : null);
			let view = null;
			if (sel) {
				const zs = tax.zones[sel.scene] || [];
				view = ReactDOM.createPortal(h("div", { className: "tl-view", "data-tdh-no-media-bar": "1" },
					h(LibViewer, { src: libImg(sel.id, orig ? "o" : "f"), alt: sel.label || "", hasPrev: at > 0, hasNext: at >= 0 && at < items.length - 1,
						onPrev: function () { step(-1); }, onNext: function () { step(1); }, onClose: function () { setSel(null); },
						busy: function () { return fwdOpen.current; } }),
					h("div", { className: "tl-side" },
						h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
							h("b", null, sel.label || "（没有标签）"), h("button", { className: "tl-btn", onClick: function () { setSel(null); } }, "关闭")),
						// company-library-viewer-v1: what to do with it — to the assistant, to a colleague or a chat, to this computer.
						h("div", { className: "tl-row" },
							h("button", { className: "tl-btn main", title: "开一个新对话，把这张图放进输入框", onClick: give }, "交给助手"),
							h("button", { className: "tl-btn", title: "放进正在做设计意向的对话，告诉助手替换意向里的哪一块", onClick: useInIntent }, "用到设计意向"),
							h("button", { className: "tl-btn", title: "发给同事或群聊", onClick: function () { setFwd(true); } }, "转发"),
							h("button", { className: "tl-btn", title: "下载这张图", onClick: download }, "下载")),
						h("div", { className: "tl-note" }, "评分 " + sel.score + (sel.status !== "ok" ? " · " + (sel.reason || sel.status) : "") + " · " + sel.w + "×" + sel.h +
							(sel.notes && sel.notes.watermark ? " · 已去水印" : "") + (sel.notes && sel.notes.upscaled ? " · " + sel.notes.upscaled : "")),
						sel.notes && /^AI 放大/.test(String(sel.notes.upscaled || "")) ? h("div", { className: "tl-row" },
							h("span", { className: "tl-chip on", title: "这张图原来像素不够，服务器用 AI 放大过：远看更清楚，细看小花、纹理可能被重画过" }, "AI 放大"),
							h("button", { className: "tl-btn", onClick: function () { setOrig(!orig); } }, orig ? "看放大后的" : "看原图"),
							orig ? h("span", { className: "tl-note" }, (sel.src_w || "") + (sel.src_w ? "×" + sel.src_h : "") + " 原图") : null) : null,
						h("label", { className: "tl-note" }, "场景 ",
							h("select", { className: "tl-btn", value: sel.scene, onChange: function (e) { retag(sel.id, { scene: e.target.value, zone: "" }); } },
								h("option", { value: "" }, "—"), tax.scenes.map(function (s) { return h("option", { key: s, value: s }, s); }))),
						h("label", { className: "tl-note" }, "区域 ",
							h("select", { className: "tl-btn", value: sel.zone, onChange: function (e) { retag(sel.id, { zone: e.target.value }); } },
								h("option", { value: "" }, "—"), zs.map(function (z) { return h("option", { key: z, value: z }, z); }))),
						h("div", { className: "tl-row" }, tax.materials.map(function (m) {
							const on = (sel.materials || []).indexOf(m) >= 0;
							return chip(m, on, function () { retag(sel.id, { materials: on ? sel.materials.filter(function (x) { return x !== m; }) : (sel.materials || []).concat([m]) }); });
						})),
						h("div", { className: "tl-row" }, (sel.color_shares || []).map(function (c, i) {
							return h("span", { key: i, className: "tl-note", style: { display: "inline-flex", alignItems: "center", gap: 4 } },
								h("span", { style: { width: 14, height: 14, borderRadius: 7, background: c.hex, display: "inline-block" } }), Math.round(c.share * 100) + "%");
						})),
						h("div", { className: "tl-note" }, "来源：" + (sel.source || "") + (sel.author ? " · " + sel.author : "") + (sel.source_likes ? " · 原帖收藏 / 赞 " + sel.source_likes : "")),
						sel.source_url ? h("a", { className: "tl-note", href: sel.source_url, target: "_blank", rel: "noreferrer" }, "打开原帖") : null,
						h("div", { className: "tl-row" },
							h("button", { className: "tl-btn" + (sel.liked ? " main" : ""), title: "我觉得好（再点一下取消）", onClick: function () { vote(sel, "good"); } }, "好 " + (sel.likes || 0)),
							h("button", { className: "tl-btn" + (sel.disliked ? " main" : ""), title: "我觉得不好（再点一下取消）", onClick: function () { vote(sel, "bad"); } }, "不好 " + (sel.dislikes || 0)),
							sel.status === "ok" ? h("button", { className: "tl-btn", title: "删掉这张（管理员能从「已淘汰」放回来）", onClick: function () { del(sel); } }, confirmDel === sel.id ? "确认删除" : "删除") : null,
							sel.status !== "ok" && admin ? h("button", { className: "tl-btn", onClick: function () { act(sel.id, "restore"); } }, "放回库里") : null))), document.body);
			}
			const sheet = fwd && sel ? h(ForwardSheet, { item: { title: selName(), name: selName() },
				send: function (topics, note) { return selFile().then(function (f) { return forwardFile(f, topics, note); }); },
				onClose: function () { setFwd(false); } }) : null;
			// data-tdh-no-media-bar: no 超分 / 局部修改 on these pictures (the viewer is the way in).
			const dropOn = function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); setDragOn(true); } };
			return h("div", { className: "tl-root", "data-tdh-no-media-bar": "1", style: { position: "relative" },
				onDragOver: dropOn, onDragEnter: dropOn,
				onDragLeave: function (e) { if (!e.currentTarget.contains(e.relatedTarget)) setDragOn(false); },
				onDrop: function (e) { if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); setDragOn(false); addFiles(e.dataTransfer.files); } } },
				bar, grid, view, sheet, dragOn ? h("div", { className: "tl-drop" }, "松手就加进素材库（去水印、补清晰度、打标签）") : null);
		}
		// company-library-v2 (B3: 「它就翻白屏了」): if the page ever throws while drawing, the 素材库 shows a card to reopen it
		// instead of taking the whole window down with it.
		// (Made on first use: a React without Component, as in the desk proofs' stand-in, just draws the page.)
		let LibBoundary = null;
		function libBoundary() {
			if (LibBoundary || typeof React.Component !== "function") return LibBoundary;
			LibBoundary = class extends React.Component {
				constructor(props) { super(props); this.state = { err: null }; }
				static getDerivedStateFromError(err) { return { err: err }; }
				componentDidCatch(err) { try { console.error("[素材库]", err); } catch (e) {} }
				render() {
					if (!this.state.err) return this.props.children;
					const self = this;
					return React.createElement("div", { className: "tl-oops" },
						React.createElement("b", null, "素材库这一页出了点问题"),
						React.createElement("div", null, "别的页面不受影响。点下面重新打开；一直这样，把这句话发给管理员：" + String((this.state.err && this.state.err.message) || this.state.err).slice(0, 160)),
						React.createElement("button", { type: "button", className: "tl-btn main", style: { marginTop: 8 }, onClick: function () { self.setState({ err: null }); } }, "重新打开素材库"));
				}
			};
			return LibBoundary;
		}
		function LibraryPanel() {
			const B = libBoundary();
			return B ? React.createElement(B, null, React.createElement(LibraryPage)) : React.createElement(LibraryPage);
		}
		const MAIL_PANEL = "company-mail";
		const MAIL_UPLOAD_MAX = 11 * 1024 * 1024;
		let mailAskFn = null;
		function mailCall(route, body) {
			return fetch("/company/mail/call", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Accept": "application/json", "Content-Type": "application/json", "X-TDH-Mail": "1" },
				body: JSON.stringify({ route: "/" + route, body: body || {} })
			}).then(function (res) {
				return res.json().catch(function () { return { ok: false, error: "这台电脑连不上公司服务器。" }; }).then(function (j) {
					if (j && j.error === "bad-token") j.error = "TDH 的登录过期了，请重新打开 TDH。";
					if (j && j.error === "header") j.error = "这个页面不能打开邮箱。";
					return j || { ok: false, error: "没有回答" };
				});
			}, function () { return { ok: false, error: "这台电脑连不上公司服务器。" }; });
		}
		function mailWho(a) {
			if (!a) return "";
			return a.name || a.address || "";
		}
		function mailAddr(a) {
			if (!a || !a.address) return "";
			return a.name ? a.name + " <" + a.address + ">" : a.address;
		}
		function mailWhen(d) {
			const s = String(d || "");
			if (!s) return "";
			const now = new Date();
			const pad = function (n) { return (n < 10 ? "0" : "") + n; };
			const today = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
			if (s.slice(0, 10) === today) return s.slice(11, 16);
			if (s.slice(0, 4) === String(now.getFullYear())) return s.slice(5, 10);
			return s.slice(0, 10);
		}
		function mailSize(n) {
			n = Number(n) || 0;
			if (n >= 1048576) return (n / 1048576).toFixed(1) + " MB";
			if (n >= 1024) return Math.round(n / 1024) + " KB";
			return n + " B";
		}
		function mailAsk(line) {
			if (mailAskFn) mailAskFn(line);
		}
		const MAIL_CSS = [
			".tm-root { width: 100%; height: 100%; min-width: 0; min-height: 0; display: flex; overflow: hidden; background: " + T.base + "; color: " + T.label + "; font-family: " + FONT + "; font-size: 13px; }",
			".tm-col { display: flex; flex-direction: column; min-height: 0; border-right: 0.5px solid " + T.border1 + "; box-sizing: border-box; }",
			".tm-read { flex: 1; min-width: 0; border-right: 0; }",
			".tm-head { height: 44px; flex: none; display: flex; align-items: center; gap: 6px; padding: 0 10px; border-bottom: 0.5px solid " + T.border1 + "; box-sizing: border-box; }",
			".tm-title { font-weight: 600; font-size: 14px; }",
			".tm-scroll { flex: 1; min-height: 0; overflow-y: auto; }",
			".tm-btn { height: 28px; padding: 0 10px; border-radius: 7px; border: 0.5px solid " + T.border2 + "; background: transparent; color: " + T.label + "; font: inherit; font-size: 12.5px; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; }",
			".tm-btn:hover { background: " + QUIET + "; }",
			".tm-btn:disabled { opacity: .5; cursor: default; }",
			".tm-btn.is-main { background: " + T.brand + "; border-color: " + T.brand + "; color: #fff; }",
			".tm-btn.is-main:hover { filter: brightness(1.06); }",
			".tm-btn.is-danger { color: " + T.err + "; }",
			".tm-icon { width: 28px; padding: 0; justify-content: center; }",
			".tm-count { font-size: 11px; color: " + T.label2 + "; }",
			".tm-search { flex: 1; min-width: 0; height: 28px; border-radius: 7px; border: 0.5px solid " + T.border2 + "; background: transparent; color: " + T.label + "; font: inherit; font-size: 12.5px; padding: 0 8px; box-sizing: border-box; outline: none; }",
			".tm-search:focus { border-color: " + T.brand + "; }",
			".tm-empty { padding: 28px 16px; color: " + T.label2 + "; text-align: center; line-height: 1.7; }",
			".tm-err { margin: 8px 10px; padding: 8px 10px; border-radius: 8px; background: " + tint(T.err, 10) + "; color: " + T.err + "; font-size: 12px; line-height: 1.6; }",
			".tm-ok { margin: 8px 10px; padding: 8px 10px; border-radius: 8px; background: " + tint(T.ok, 12) + "; color: " + T.ok + "; font-size: 12px; }",
			".tm-subject { font-size: 17px; font-weight: 600; line-height: 1.4; padding: 14px 18px 4px; word-break: break-word; }",
			".tm-hdr { padding: 2px 18px; font-size: 12px; color: " + T.label2 + "; line-height: 1.7; word-break: break-all; }",
			".tm-hdr b { color: " + T.label + "; font-weight: 500; }",
			".tm-tools { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 18px; border-bottom: 0.5px solid " + T.border1 + "; }",
			".tm-atts { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 18px 0; }",
			".tm-att { max-width: 260px; height: 30px; padding: 0 10px; border-radius: 8px; border: 0.5px solid " + T.border2 + "; background: transparent; color: " + T.label + "; font: inherit; font-size: 12px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }",
			".tm-att:hover { background: " + QUIET + "; }",
			".tm-att span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
			".tm-body { flex: 1; min-height: 0; display: flex; flex-direction: column; }",
			".tm-text { padding: 16px 18px 28px; white-space: pre-wrap; word-break: break-word; line-height: 1.7; font-size: 14px; }",
			".tm-frame { flex: 1; width: 100%; min-height: 0; border: 0; display: block; background: #fff; }",
			".tm-imgbar { margin: 10px 18px 0; padding: 6px 10px; border-radius: 8px; background: " + QUIET + "; font-size: 12px; color: " + T.label2 + "; display: flex; align-items: center; gap: 8px; }",
			".tm-form { padding: 14px 18px; display: flex; flex-direction: column; gap: 8px; overflow-y: auto; flex: 1; min-height: 0; }",
			".tm-field { display: flex; align-items: center; gap: 8px; }",
			".tm-field > label { width: 64px; flex: none; color: " + T.label2 + "; font-size: 12.5px; }",
			".tm-in { flex: 1; min-width: 0; height: 30px; border-radius: 7px; border: 0.5px solid " + T.border2 + "; background: transparent; color: " + T.label + "; font: inherit; font-size: 13px; padding: 0 8px; box-sizing: border-box; outline: none; }",
			".tm-in:focus, .tm-area:focus { border-color: " + T.brand + "; }",
			"select.tm-in { padding: 0 4px; }",
			".tm-area { flex: 1; min-height: 220px; border-radius: 7px; border: 0.5px solid " + T.border2 + "; background: transparent; color: " + T.label + "; font: inherit; font-size: 14px; line-height: 1.7; padding: 8px 10px; box-sizing: border-box; outline: none; resize: none; }",
			".tm-note { font-size: 12px; color: " + T.label2 + "; line-height: 1.6; }",
			".tm-chips { display: flex; flex-wrap: wrap; gap: 6px; }",
			".tm-chip { display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 4px 0 9px; border-radius: 13px; background: " + QUIET + "; font-size: 12px; }",
			".tm-chip button { border: 0; background: transparent; color: " + T.label2 + "; cursor: pointer; font-size: 13px; }",
			".tm-mask { position: absolute; inset: 0; background: rgba(0,0,0,.28); display: flex; align-items: center; justify-content: center; z-index: 20; }",
			".tm-dialog { width: min(460px, calc(100% - 32px)); max-height: calc(100% - 40px); overflow-y: auto; border-radius: 12px; background: " + T.base + "; border: 0.5px solid " + T.border2 + "; box-shadow: 0 12px 40px rgba(0,0,0,.25); padding: 18px 20px; box-sizing: border-box; display: flex; flex-direction: column; gap: 10px; }",
			".tm-dialog h3 { margin: 0 0 4px; font-size: 15px; }",
			".tm-row-end { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }",
			".tm-more { display: block; width: calc(100% - 24px); margin: 10px 12px 16px; }",
			".tm-page { flex: 1; min-width: 0; border-right: 0; }",
			".tm-wrap { flex-wrap: wrap; height: auto; min-height: 44px; padding: 7px 12px; row-gap: 6px; }",
			".tm-acct-pick { flex: 0 1 280px; height: 28px; font-size: 12.5px; }",
			".tm-searchbox { display: flex; flex: 0 1 220px; min-width: 120px; }",
			".tm-tabs { flex: none; display: flex; gap: 2px; padding: 0 8px; border-bottom: 0.5px solid " + T.border1 + "; overflow-x: auto; scrollbar-width: none; }",
			".tm-tab { flex: none; height: 34px; padding: 0 10px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: " + T.label2 + "; font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 5px; box-sizing: border-box; }",
			".tm-tab:hover { color: " + T.label + "; }",
			".tm-tab.is-on { color: " + T.label + "; font-weight: 600; border-bottom-color: " + T.brand + "; }",
			".tm-count { font-size: 11px; color: " + T.label2 + "; font-weight: 400; }",
			".tm-tab.is-on .tm-count { color: " + T.brand + "; }",
			".tm-row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 16px 10px 26px; border: 0; border-bottom: 0.5px solid " + T.border1 + "; background: transparent; color: " + T.label + "; font: inherit; text-align: left; cursor: pointer; position: relative; box-sizing: border-box; }",
			".tm-row:hover { background: " + QUIET + "; }",
			".tm-row.is-on { background: " + tint(T.brand, 10) + "; }",
			".tm-row.is-new::before { content: ''; position: absolute; left: 11px; top: 50%; margin-top: -3.5px; width: 7px; height: 7px; border-radius: 50%; background: " + T.brand + "; }",
			".tm-row.is-new .tm-from, .tm-row.is-new .tm-subj { font-weight: 600; }",
			".tm-from { width: 168px; flex: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }",
			".tm-subj { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }",
			".tm-date { flex: none; font-size: 11.5px; color: " + T.label2 + "; }",
			".tm-meta { font-size: 11px; color: " + T.label2 + "; font-weight: 400; }",
			".tm-root { container-type: inline-size; }",
			"@container (max-width: 560px) { .tm-row { flex-wrap: wrap; row-gap: 2px; } .tm-from { width: auto; flex: 1; } .tm-subj { order: 3; flex-basis: 100%; } }"
		].join("\n");
		function MailGlyph(props) {
			const size = (props && props.size) || 16;
			return React.createElement("svg", {
				width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.3,
				strokeLinejoin: "round", strokeLinecap: "round", "aria-hidden": true
			},
				React.createElement("rect", { x: 1.8, y: 3.2, width: 12.4, height: 9.6, rx: 1.6 }),
				React.createElement("path", { d: "M2.3 4.2 8 8.6l5.7-4.4" })
			);
		}
		function mailFrameDoc(html, images) {
			const csp = "default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:" + (images ? " https: http:" : "");
			return "<!doctype html><html><head><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"" + csp + "\">" +
				"<base target=\"_blank\"><style>body{margin:16px 18px 28px;font-family:-apple-system,BlinkMacSystemFont,\"PingFang SC\",\"Microsoft YaHei\",sans-serif;" +
				"font-size:14px;line-height:1.6;color:#1f1f1f;background:#fff;word-break:break-word}img{max-width:100%;height:auto}" +
				"pre{white-space:pre-wrap}blockquote{margin:0 0 0 6px;padding-left:10px;border-left:3px solid #ddd;color:#555}</style></head><body>" +
				html + "</body></html>";
		}
		function MailAccountDialog(props) {
			const info = props.info || {};
			const edit = props.edit || null;
			const presets = info.presets || [];
			const [provider, setProvider] = React.useState(edit ? edit.provider : "exmail");
			const [address, setAddress] = React.useState(edit ? edit.address : "");
			const [password, setPassword] = React.useState("");
			const [label, setLabel] = React.useState(edit ? edit.label : "");
			const [owner, setOwner] = React.useState(edit ? edit.owner : info.me);
			const [imapHost, setImapHost] = React.useState(edit ? edit.imap_host : "");
			const [smtpHost, setSmtpHost] = React.useState(edit ? edit.smtp_host : "");
			const [busy, setBusy] = React.useState(false);
			const [err, setErr] = React.useState("");
			function submit(ev) {
				if (ev) ev.preventDefault();
				setErr("");
				setBusy(true);
				const body = edit ? { account: edit.id, label: label } : { address: address, password: password, provider: provider, label: label, owner: owner };
				if (edit && password) body.password = password;
				if (edit && info.admin && owner !== edit.owner) body.owner = owner;
				if (provider === "custom") { body.provider = "custom"; body.imap_host = imapHost; body.smtp_host = smtpHost; }
				mailCall(edit ? "update" : "add", body).then(function (j) {
					setBusy(false);
					if (j && j.ok) props.onDone(j.account && j.account.id);
					else setErr((j && j.error) || "没加上");
				});
			}
			function remove() {
				if (!window.confirm("从 TDH 里移除 " + edit.address + "？邮箱里的邮件不会动。")) return;
				setBusy(true);
				mailCall("remove", { account: edit.id }).then(function (j) {
					setBusy(false);
					if (j && j.ok) props.onDone(null);
					else setErr((j && j.error) || "没移除");
				});
			}
			const h = React.createElement;
			return h("div", { className: "tm-mask", onMouseDown: function (e) { if (e.target === e.currentTarget && !busy) props.onClose(); } },
				h("form", { className: "tm-dialog", onSubmit: submit, "data-company-mail-dialog": edit ? "edit" : "add" },
					h("h3", null, edit ? "邮箱设置" : "添加邮箱"),
					edit ? null : h("div", { className: "tm-note" },
						"腾讯企业邮箱：先在网页版「设置 → 客户端设置」里打开 IMAP/SMTP；开了微信安全登录的，到「设置 → 账户 → 客户端专用密码」生成一个，填在下面。密码只存在公司服务器上，加密保存，谁也看不到。"),
					h("div", { className: "tm-field" }, h("label", null, "服务商"),
						h("select", { className: "tm-in", value: provider, disabled: !!edit, onChange: function (e) { setProvider(e.target.value); } },
							presets.map(function (p) { return h("option", { key: p.id, value: p.id }, p.name); }))),
					h("div", { className: "tm-field" }, h("label", null, "邮箱地址"),
						h("input", { className: "tm-in", value: address, disabled: !!edit, placeholder: "name@company.com", autoFocus: !edit,
							onChange: function (e) { setAddress(e.target.value.trim()); } })),
					h("div", { className: "tm-field" }, h("label", null, edit ? "新密码" : "密码"),
						h("input", { className: "tm-in", type: "password", value: password, autoComplete: "new-password",
							placeholder: edit ? "不改就留空" : "客户端专用密码 / 授权码", onChange: function (e) { setPassword(e.target.value); } })),
					provider === "custom" ? h("div", { className: "tm-field" }, h("label", null, "收信服务器"),
						h("input", { className: "tm-in", value: imapHost, placeholder: "imap.example.com（端口 993）", onChange: function (e) { setImapHost(e.target.value.trim()); } })) : null,
					provider === "custom" ? h("div", { className: "tm-field" }, h("label", null, "发信服务器"),
						h("input", { className: "tm-in", value: smtpHost, placeholder: "smtp.example.com（端口 465）", onChange: function (e) { setSmtpHost(e.target.value.trim()); } })) : null,
					h("div", { className: "tm-field" }, h("label", null, "显示名称"),
						h("input", { className: "tm-in", value: label, placeholder: "发信时对方看到的名字，可不填", onChange: function (e) { setLabel(e.target.value); } })),
					info.admin ? h("div", { className: "tm-field" }, h("label", null, "归谁"),
						h("select", { className: "tm-in", value: owner, onChange: function (e) { setOwner(e.target.value); } },
							(info.owners || []).map(function (o) { return h("option", { key: o.login, value: o.login }, o.name + "（" + o.login + "）"); }))) : null,
					h("div", { className: "tm-note" }, "这个邮箱只有归属人自己和管理员能看。"),
					err ? h("div", { className: "tm-err", style: { margin: 0 } }, err) : null,
					h("div", { className: "tm-row-end" },
						edit ? h("button", { type: "button", className: "tm-btn is-danger", disabled: busy, onClick: remove, style: { marginRight: "auto" } }, "移除") : null,
						h("button", { type: "button", className: "tm-btn", disabled: busy, onClick: props.onClose }, "取消"),
						h("button", { type: "submit", className: "tm-btn is-main", disabled: busy || (!edit && (!address || !password)) },
							busy ? "正在连接邮箱…" : edit ? "保存" : "添加"))
				)
			);
		}
		function MailCompose(props) {
			const init = props.init || {};
			const accounts = props.accounts || [];
			const [account, setAccount] = React.useState(init.account || (accounts[0] && accounts[0].id) || "");
			const [to, setTo] = React.useState(init.to || "");
			const [cc, setCc] = React.useState(init.cc || "");
			const [bcc, setBcc] = React.useState("");
			const [showBcc, setShowBcc] = React.useState(false);
			const [subject, setSubject] = React.useState(init.subject || "");
			const [text, setText] = React.useState(init.text || "");
			const [files, setFiles] = React.useState([]);
			const [busy, setBusy] = React.useState("");
			const [err, setErr] = React.useState("");
			const fileRef = React.useRef(null);
			const h = React.createElement;
			function pick(ev) {
				const list = Array.prototype.slice.call((ev.target && ev.target.files) || []);
				ev.target.value = "";
				list.forEach(function (f) {
					const r = new FileReader();
					r.onload = function () {
						const s = String(r.result || "");
						const data = s.slice(s.indexOf(",") + 1);
						setFiles(function (cur) {
							const total = cur.reduce(function (n, x) { return n + x.size; }, 0) + f.size;
							if (total > MAIL_UPLOAD_MAX) {
								setErr("附件加起来超过 11 MB。大文件请放进公司盘，让 TDH 助手附上。");
								return cur;
							}
							return cur.concat([{ name: f.name, size: f.size, data: data }]);
						});
					};
					r.readAsDataURL(f);
				});
			}
			function body() {
				const b = { account: account, to: to, cc: cc, bcc: bcc, subject: subject, text: text,
					attachments: files.map(function (f) { return { name: f.name, data: f.data }; }) };
				if (init.reply_to) b.reply_to = init.reply_to;
				if (init.forward) b.forward = init.forward;
				if (init.draft) b.draft = init.draft;
				return b;
			}
			function send() {
				setErr("");
				setBusy("send");
				mailCall("send", body()).then(function (j) {
					if (j && j.need_confirm && j.confirm) return mailCall("send", { confirm: j.confirm });
					return j;
				}).then(function (j) {
					setBusy("");
					if (j && j.ok && j.sent) props.onDone("已发出：" + (j.subject || ""));
					else setErr((j && j.error) || "没发出去");
				});
			}
			function draft() {
				setErr("");
				setBusy("draft");
				const b = body();
				if (init.draft) b.replace = init.draft;
				mailCall("draft", b).then(function (j) {
					setBusy("");
					if (j && j.ok) props.onDone("已存进草稿箱");
					else setErr((j && j.error) || "没存上");
				});
			}
			const title = init.reply_to ? "回复" : init.forward ? "转发" : init.draft ? "编辑草稿" : "写邮件";
			return h("div", { className: "tm-col tm-read", "data-company-mail-compose": title },
				h("div", { className: "tm-head" },
					h("span", { className: "tm-title" }, title),
					h("span", { style: { flex: 1 } }),
					h("button", { type: "button", className: "tm-btn", disabled: !!busy, onClick: props.onClose }, "取消"),
					h("button", { type: "button", className: "tm-btn", disabled: !!busy, onClick: draft }, busy === "draft" ? "正在存…" : "存草稿"),
					h("button", { type: "button", className: "tm-btn is-main", disabled: !!busy || !account || !(to || cc || bcc || init.reply_to), onClick: send },
						busy === "send" ? "正在发送…" : "发送")),
				h("div", { className: "tm-form" },
					accounts.length > 1 ? h("div", { className: "tm-field" }, h("label", null, "发件邮箱"),
						h("select", { className: "tm-in", value: account, disabled: !!(init.reply_to || init.forward), onChange: function (e) { setAccount(e.target.value); } },
							accounts.map(function (a) { return h("option", { key: a.id, value: a.id }, a.address + (a.owner_name ? "（" + a.owner_name + "）" : "")); }))) : null,
					h("div", { className: "tm-field" }, h("label", null, "收件人"),
						h("input", { className: "tm-in", value: to, autoFocus: !to, placeholder: "多个用逗号隔开", onChange: function (e) { setTo(e.target.value); } }),
						showBcc ? null : h("button", { type: "button", className: "tm-btn", onClick: function () { setShowBcc(true); } }, "密送")),
					h("div", { className: "tm-field" }, h("label", null, "抄送"),
						h("input", { className: "tm-in", value: cc, onChange: function (e) { setCc(e.target.value); } })),
					showBcc ? h("div", { className: "tm-field" }, h("label", null, "密送"),
						h("input", { className: "tm-in", value: bcc, onChange: function (e) { setBcc(e.target.value); } })) : null,
					h("div", { className: "tm-field" }, h("label", null, "主题"),
						h("input", { className: "tm-in", value: subject, onChange: function (e) { setSubject(e.target.value); } })),
					h("div", { className: "tm-field" }, h("label", null, "附件"),
						h("div", { className: "tm-chips", style: { flex: 1 } },
							files.map(function (f, i) {
								return h("span", { key: i, className: "tm-chip" }, f.name + " · " + mailSize(f.size),
									h("button", { type: "button", "aria-label": "去掉", onClick: function () { setFiles(files.filter(function (_, k) { return k !== i; })); } }, "×"));
							}),
							h("button", { type: "button", className: "tm-btn", onClick: function () { if (fileRef.current) fileRef.current.click(); } }, "添加附件"),
							h("input", { type: "file", multiple: true, ref: fileRef, style: { display: "none" }, onChange: pick }))),
					init.reply_to ? h("div", { className: "tm-note" }, "原邮件会引用在正文下面。") : null,
					init.forward ? h("div", { className: "tm-note" }, "原邮件的正文和附件会一起转发。") : null,
					err ? h("div", { className: "tm-err", style: { margin: 0 } }, err) : null,
					h("textarea", { className: "tm-area", value: text, autoFocus: !!to, placeholder: "正文", onChange: function (e) { setText(e.target.value); } })
				)
			);
		}
		function MailPage() {
			const h = React.createElement;
			const [info, setInfo] = React.useState(null);
			const [acct, setAcct] = React.useState("");
			const [folders, setFolders] = React.useState([]);
			const [folder, setFolder] = React.useState("");
			const [list, setList] = React.useState(null);
			const [sel, setSel] = React.useState(null);
			const [msg, setMsg] = React.useState(null);
			const [images, setImages] = React.useState(false);
			const [q, setQ] = React.useState("");
			const [searching, setSearching] = React.useState("");
			const [busy, setBusy] = React.useState("");
			const [err, setErr] = React.useState("");
			const [note, setNote] = React.useState("");
			const [compose, setCompose] = React.useState(null);
			const [dialog, setDialog] = React.useState(null);
			const listSeq = React.useRef(0);
			const accounts = (info && info.accounts) || [];
			const current = accounts.find(function (a) { return a.id === acct; }) || null;
			function flash(t) {
				setNote(t);
				setTimeout(function () { setNote(function (cur) { return cur === t ? "" : cur; }); }, 4000);
			}
			function loadAccounts(pickId) {
				return mailCall("accounts", {}).then(function (j) {
					if (!j || !j.ok) { setErr((j && j.error) || "邮箱没打开"); setInfo({ accounts: [], presets: [], owners: [] }); return; }
					setInfo(j);
					const ids = (j.accounts || []).map(function (a) { return a.id; });
					const next = pickId && ids.indexOf(pickId) >= 0 ? pickId : ids.indexOf(acct) >= 0 ? acct : ids[0] || "";
					setAcct(next);
					if (!next) { setFolders([]); setList(null); setMsg(null); }
				});
			}
			function loadFolders(id, keep) {
				return mailCall("folders", { account: id }).then(function (j) {
					if (!j || !j.ok) { setErr((j && j.error) || "文件夹没打开"); setFolders([]); return ""; }
					setFolders(j.folders || []);
					const names = (j.folders || []).map(function (f) { return f.name; });
					const f = keep && names.indexOf(keep) >= 0 ? keep : ((j.folders || []).find(function (x) { return x.role === "inbox"; }) || {}).name || names[0] || "INBOX";
					return f;
				});
			}
			function loadList(id, f, before, quiet) {
				const seq = ++listSeq.current;
				if (!quiet) setBusy("list");
				return mailCall("list", { account: id, folder: f, limit: 40, before: before || undefined }).then(function (j) {
					if (seq !== listSeq.current) return;
					setBusy("");
					if (!j || !j.ok) { setErr((j && j.error) || "邮件列表没打开"); if (!before) setList(null); return; }
					setErr("");
					const rows = (j.messages || []).map(function (m) { return Object.assign({ folder: j.folder, account: id }, m); });
					setList(function (cur) {
						if (before && cur) return Object.assign({}, j, { messages: cur.messages.concat(rows) });
						return Object.assign({}, j, { messages: rows });
					});
				});
			}
			function openFolder(id, f) {
				setFolder(f);
				setSearching("");
				setSel(null);
				setMsg(null);
				setCompose(null);
				loadList(id, f);
			}
			React.useEffect(function () { loadAccounts(); }, []);
			React.useEffect(function () {
				if (!acct) return;
				setErr("");
				setList(null);
				setMsg(null);
				setSel(null);
				loadFolders(acct).then(function (f) { if (f) openFolder(acct, f); });
			}, [acct]);
			React.useEffect(function () {
				const t = setInterval(function () {
					if (document.hidden || !acct || !folder || searching || busy) return;
					loadList(acct, folder, null, true);
					loadFolders(acct, folder);
				}, 120000);
				return function () { clearInterval(t); };
			}, [acct, folder, searching, busy]);
			function openMsg(m) {
				setSel(m.uid + "@" + m.folder + "@" + m.account);
				setCompose(null);
				setImages(false);
				setMsg({ loading: true, subject: m.subject });
				if (m.draft || (folders.find(function (f) { return f.name === m.folder; }) || {}).role === "drafts") {
					mailCall("read", { account: m.account, folder: m.folder, uid: m.uid, view: "page", seen: false }).then(function (j) {
						if (j && j.ok) {
							setMsg(null);
							setCompose({ account: m.account, to: (j.to || []).map(mailAddr).join(", "), cc: (j.cc || []).map(mailAddr).join(", "),
								subject: j.subject === "（无主题）" ? "" : j.subject, text: j.text || "", draft: m.uid });
						} else setMsg({ error: (j && j.error) || "没打开" });
					});
					return;
				}
				mailCall("read", { account: m.account, folder: m.folder, uid: m.uid, view: "page" }).then(function (j) {
					if (!j || !j.ok) { setMsg({ error: (j && j.error) || "这封邮件没打开" }); return; }
					setMsg(j);
					if (!m.seen) {
						setList(function (cur) {
							if (!cur) return cur;
							return Object.assign({}, cur, { messages: cur.messages.map(function (x) { return x === m ? Object.assign({}, x, { seen: true }) : x; }) });
						});
						setFolders(function (cur) { return cur.map(function (f) { return f.name === m.folder && f.unread > 0 ? Object.assign({}, f, { unread: f.unread - 1 }) : f; }); });
					}
				});
			}
			function search(ev) {
				if (ev) ev.preventDefault();
				const word = q.trim();
				if (!word) { if (searching) openFolder(acct, folder); return; }
				setSearching(word);
				setSel(null);
				setMsg(null);
				setBusy("list");
				const seq = ++listSeq.current;
				mailCall("search", { account: acct, q: word, days: 180, limit: 100 }).then(function (j) {
					if (seq !== listSeq.current) return;
					setBusy("");
					if (!j || !j.ok) { setErr((j && j.error) || "没搜到"); return; }
					setErr("");
					setList({ messages: j.messages || [], more: false, total: j.found, note: j.note });
				});
			}
			function act(route, body, after) {
				setBusy(route);
				return mailCall(route, body).then(function (j) {
					setBusy("");
					if (!j || !j.ok) { setErr((j && j.error) || "没做成"); return; }
					if (after) after(j);
				});
			}
			function removeMsg() {
				if (!msg || !msg.uid) return;
				const m = msg;
				act("move", { account: m.account, folder: m.folder, uids: [m.uid], to: "trash" }, function () {
					flash("已移到「已删除」");
					setMsg(null);
					setSel(null);
					setList(function (cur) { return cur ? Object.assign({}, cur, { messages: cur.messages.filter(function (x) { return !(x.uid === m.uid && x.folder === m.folder); }) }) : cur; });
				});
			}
			function markUnread() {
				const m = msg;
				act("flag", { account: m.account, folder: m.folder, uids: [m.uid], seen: false }, function () {
					setList(function (cur) { return cur ? Object.assign({}, cur, { messages: cur.messages.map(function (x) { return x.uid === m.uid && x.folder === m.folder ? Object.assign({}, x, { seen: false }) : x; }) }) : cur; });
					setFolders(function (cur) { return cur.map(function (f) { return f.name === m.folder ? Object.assign({}, f, { unread: (f.unread || 0) + 1 }) : f; }); });
					flash("已标为未读");
				});
			}
			function download(i, a) {
				act("attachment", { account: msg.account, folder: msg.folder, uid: msg.uid, index: i }, function (j) {
					try {
						const bin = atob(j.data);
						const bytes = new Uint8Array(bin.length);
						for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
						const url = URL.createObjectURL(new Blob([bytes], { type: j.type || "application/octet-stream" }));
						const el = document.createElement("a");
						el.href = url;
						el.download = j.name || a.name;
						document.body.appendChild(el);
						el.click();
						el.remove();
						setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
					} catch (e) { setErr("附件没下载下来，可以点「存到公司盘」。"); }
				});
			}
			function saveAll() {
				act("save_attachment", { account: msg.account, folder: msg.folder, uid: msg.uid }, function (j) {
					flash("已存到公司盘：" + (j.files || []).join("、"));
				});
			}
			function reply(all) {
				const m = msg;
				const me = String((current && current.address) || "").toLowerCase();
				const back = (m.reply_to && m.reply_to.length ? m.reply_to : [m.from]).filter(function (a) { return a && a.address; });
				const have = {};
				back.forEach(function (a) { have[a.address.toLowerCase()] = 1; });
				const cc = all ? (m.to || []).concat(m.cc || []).filter(function (a) {
					const k = String(a.address || "").toLowerCase();
					if (!k || k === me || have[k]) return false;
					have[k] = 1;
					return true;
				}) : [];
				const subj = /^(re|回复)\s*[:：]/i.test(m.subject) ? m.subject : "Re: " + m.subject;
				setCompose({ account: m.account, to: back.map(mailAddr).join(", "), cc: cc.map(mailAddr).join(", "), subject: subj,
					reply_to: { folder: m.folder, uid: m.uid } });
			}
			function forward() {
				const m = msg;
				setCompose({ account: m.account, subject: "Fwd: " + m.subject, forward: { folder: m.folder, uid: m.uid } });
			}
			function askAgent() {
				const m = msg;
				mailAsk("请帮我回复这封邮件：邮箱 " + m.address + "，文件夹 " + m.folder + "，uid " + m.uid + "（主题「" + m.subject + "」，发件人 " +
					mailAddr(m.from) + "）。先用 company-mail 读这封邮件，按我的口吻写好回复，给我看预览，我确认了再发。");
			}

			// company-mail-onepage-v1 (the user, 2026-11-22: "内嵌在TDH里的 如果展开的话左边有工作区 右边有聊天区 你这里还有
			// 三页展开 太多了 ... 邮箱页跟邮件页 不同时出现"): one page at a time in the desk's middle column. The list
			// (mailbox and folders in its top bar), or a mail (← 返回 back to the list), or writing (取消 back).
			const folderOf = function (name) { return folders.find(function (f) { return f.name === name; }) || {}; };
			const dialogEl = dialog ? h(MailAccountDialog, { info: info, edit: dialog.edit, onClose: function () { setDialog(null); },
				onDone: function (id) { setDialog(null); flash(dialog.edit ? (id ? "已保存" : "已移除") : "邮箱已添加"); loadAccounts(id || undefined); } }) : null;
			const root = function (view, children) {
				return h("div", { className: "tm-root", "data-company-mail": info ? accounts.length : "opening", "data-company-mail-view": view,
					style: { position: "relative" } }, h("style", null, MAIL_CSS), children, dialogEl);
			};
			const banner = [err ? h("div", { key: "e", className: "tm-err" }, err) : null, note ? h("div", { key: "n", className: "tm-ok" }, note) : null];

			// ---- writing ----
			if (compose) {
				return root("compose", h(MailCompose, { key: JSON.stringify(compose), init: compose, accounts: accounts,
					onClose: function () { setCompose(null); },
					onDone: function (t) {
						setCompose(null);
						setMsg(null);
						flash(t);
						if (folder && !searching) { loadList(acct, folder, null, true); loadFolders(acct, folder); }
					} }));
			}

			// ---- one mail ----
			if (msg) {
				const back = h("button", { type: "button", className: "tm-btn", onClick: function () { setMsg(null); } },
					"← " + (searching ? "搜索结果" : (folderOf(msg.folder || folder).label || "返回")));
				if (msg.loading || msg.error) {
					return root("read", h("div", { className: "tm-col tm-page" },
						h("div", { className: "tm-head" }, back),
						msg.error ? h("div", { className: "tm-err" }, msg.error) : h("div", { className: "tm-empty", style: { marginTop: 60 } }, "正在打开「" + (msg.subject || "") + "」…")));
				}
				const remote = /<img[^>]+src\s*=\s*["']?https?:/i.test(msg.html || "");
				return root("read", h("div", { className: "tm-col tm-page", "data-company-mail-read": msg.uid },
					h("div", { className: "tm-head tm-wrap" },
						back,
						h("span", { style: { flex: 1 } }),
						h("button", { type: "button", className: "tm-btn", onClick: function () { reply(false); } }, "回复"),
						h("button", { type: "button", className: "tm-btn", onClick: function () { reply(true); } }, "回复全部"),
						h("button", { type: "button", className: "tm-btn", onClick: forward }, "转发"),
						h("button", { type: "button", className: "tm-btn is-main", onClick: askAgent, title: "开一个新会话，让 TDH 助手读这封邮件、写回复，给你看过再发" }, "让助手回复"),
						h("button", { type: "button", className: "tm-btn", disabled: !!busy, onClick: markUnread }, "标为未读"),
						h("button", { type: "button", className: "tm-btn is-danger", disabled: !!busy, onClick: removeMsg }, "删除")),
					banner,
					h("div", { className: "tm-subject" }, msg.subject),
					h("div", { className: "tm-hdr" }, h("b", null, mailAddr(msg.from)), "　", msg.date),
					msg.to && msg.to.length ? h("div", { className: "tm-hdr" }, "收件人：" + msg.to.map(mailAddr).join("、")) : null,
					msg.cc && msg.cc.length ? h("div", { className: "tm-hdr" }, "抄送：" + msg.cc.map(mailAddr).join("、")) : null,
					msg.attachments && msg.attachments.length ? h("div", { className: "tm-atts" },
						msg.attachments.map(function (a, i) {
							return h("button", { key: i, type: "button", className: "tm-att", title: "下载 " + a.name, onClick: function () { download(i, a); } },
								"📎", h("span", null, a.name), h("small", { style: { color: T.label2 } }, mailSize(a.size)));
						}),
						h("button", { type: "button", className: "tm-btn", disabled: !!busy, onClick: saveAll }, "存到公司盘")) : null,
					remote && !images ? h("div", { className: "tm-imgbar" }, "邮件里的网络图片没有显示（打开图片会让发件人知道你看了邮件）。",
						h("button", { type: "button", className: "tm-btn", onClick: function () { setImages(true); } }, "显示图片")) : null,
					h("div", { className: "tm-body", style: { borderTop: "0.5px solid " + T.border1, marginTop: 10 } },
						msg.html ? h("iframe", { key: msg.uid + (images ? "i" : ""), className: "tm-frame", title: msg.subject, sandbox: "allow-popups allow-popups-to-escape-sandbox",
							srcDoc: mailFrameDoc(msg.html, images) })
							: h("div", { className: "tm-scroll" }, h("div", { className: "tm-text" }, msg.text || "（没有正文）")))));
			}

			// ---- the list ----
			const rows = (list && list.messages) || [];
			const top = h("div", { className: "tm-head tm-wrap" },
				h(MailGlyph, { size: 15 }),
				accounts.length > 1
					? h("select", { className: "tm-in tm-acct-pick", value: acct, title: "切换邮箱", onChange: function (e) { setAcct(e.target.value); } },
						accounts.map(function (a) {
							return h("option", { key: a.id, value: a.id }, a.address + (info && info.admin && a.owner !== info.me ? "（" + a.owner_name + "）" : ""));
						}))
					: h("span", { className: "tm-title", title: current ? current.address : "" }, current ? current.address : "邮箱"),
				current ? h("button", { type: "button", className: "tm-btn tm-icon", title: "邮箱设置", "aria-label": "邮箱设置",
					onClick: function () { setDialog({ edit: current }); } }, "⋯") : null,
				h("button", { type: "button", className: "tm-btn", title: "添加邮箱", onClick: function () { setDialog({}); } }, "+ 添加邮箱"),
				h("span", { style: { flex: 1 } }),
				h("form", { className: "tm-searchbox", onSubmit: search },
					h("input", { className: "tm-search", value: q, placeholder: "搜主题、发件人", onChange: function (e) { setQ(e.target.value); } })),
				h("button", { type: "button", className: "tm-btn tm-icon", title: "刷新", "aria-label": "刷新", disabled: !acct || busy === "list",
					onClick: function () { setQ(""); if (folder) { loadFolders(acct, folder); openFolder(acct, folder); } } }, "↻"),
				h("button", { type: "button", className: "tm-btn is-main", disabled: !accounts.length, onClick: function () { setCompose({ account: acct }); } }, "写邮件"));
			const tabs = acct && folders.length ? h("div", { className: "tm-tabs", role: "tablist" },
				folders.map(function (f) {
					const on = f.name === folder && !searching;
					return h("button", { key: f.name, type: "button", role: "tab", "aria-selected": on, className: "tm-tab" + (on ? " is-on" : ""),
						title: f.name, onClick: function () { setQ(""); openFolder(acct, f.name); } },
						f.label, f.unread ? h("span", { className: "tm-count" }, f.unread) : null);
				}),
				searching ? h("span", { className: "tm-tab is-on" }, "搜索：" + searching) : null) : null;
			return root("list", h("div", { className: "tm-col tm-page" },
				top, tabs, banner,
				h("div", { className: "tm-scroll", "data-company-mail-list": list ? rows.length : "loading" },
					list && (searching ? list.note : list.total != null) ? h("div", { className: "tm-meta", style: { padding: "8px 16px 4px" } },
						searching ? "找到 " + rows.length + " 封（" + list.note + "）" : "共 " + list.total + " 封") : null,
					!info ? h("div", { className: "tm-empty" }, "正在打开邮箱…")
						: !accounts.length ? h("div", { className: "tm-empty" }, "还没有邮箱。", h("br"), "点上面「+ 添加邮箱」，填企业邮箱地址和客户端专用密码。")
							: busy === "list" && !rows.length ? h("div", { className: "tm-empty" }, "正在收取…")
								: list && !rows.length ? h("div", { className: "tm-empty" }, searching ? "没找到。" : "这里没有邮件。")
									: rows.map(function (m) {
										const key = m.uid + "@" + m.folder + "@" + m.account;
										const role = folderOf(m.folder).role;
										const who = role === "sent" || role === "drafts" ? "给 " + ((m.to || []).map(mailWho).join("、") || "（没写收件人）") : mailWho(m.from);
										return h("button", { key: key, type: "button", className: "tm-row" + (sel === key ? " is-on" : "") + (m.seen ? "" : " is-new"),
											onClick: function () { openMsg(m); } },
											h("span", { className: "tm-from", title: m.from && m.from.address }, who),
											h("span", { className: "tm-subj" }, (m.answered ? "↩ " : "") + m.subject,
												searching && accounts.length > 1 ? h("span", { className: "tm-meta" }, "　" + m.address) : null),
											h("span", { className: "tm-date" }, (m.attachments ? "📎 " : "") + mailWhen(m.date)));
									}),
					list && list.more && !searching ? h("button", { type: "button", className: "tm-btn tm-more", disabled: busy === "list",
						onClick: function () { loadList(acct, folder, list.next_before); } }, busy === "list" ? "正在收取…" : "更早的邮件") : null)));
		}
		// company-chat-dock-v1: the right sidebar no longer offers 聊天 (it has its own column). A 聊天 tab a desk
		// saved before that still comes back with the session's layout: while the column is there, the tab closes
		// itself (the last tab closes the sidebar with it); in a window too narrow for the column it is the chat.
		function ChatTab(props) {
			const info = props && typeof props.useTabInfo === "function" ? props.useTabInfo() : null;
			const docked = React.useSyncExternalStore(chatDockSubscribe, chatDocked);
			const actions = info && info.tab ? info.tab.actions : null;
			React.useEffect(function () {
				if (!docked || !actions || typeof actions.close !== "function") return;
				try { actions.close(); } catch (err) {}
			}, [docked, actions]);
			if (docked) return null;
			return React.createElement(ChatFrame);
		}

		// company-phone-layout-v1: the person's server desk inside the phone app (mobile/ios, user agent TDH-iOS). The app
		// draws the tab bar, the session list, settings and the artifact list itself; this page is only the conversation,
		// full width, and answers the app through window.tdhPhone (posting "state" to the app whenever the list moves).
		const PHONE = (function () {
			try { return /TDH-iOS/.test(String(navigator.userAgent || "")); } catch (err) { return false; }
		})();
		// company-phone-file-open-v1 (the user, 2026-11-28: 「手机端 有一个蓝色的链接文件名 手机端点击也打不开」): a file named in
		// a reply (its blue link) or a file card opens in the right column on a computer; the phone page has no column,
		// so the tap did nothing. On the phone the file is fetched instead (the kernel's /sidebar/file, as a download):
		// the app takes the download and shows it full screen (iPhone) or hands it to the phone's apps (Android).
		function phoneFileUrl(address) {
			const m = /^dsh-resource:\/\/file\/session\/([^/]*)\/(.+)$/.exec(String(address || ""));
			if (!m) return "";
			let sid = "";
			let file = "";
			try { sid = decodeURIComponent(m[1]); file = m[2].split("/").map(decodeURIComponent).join("/"); } catch (err) { return ""; }
			if (!file) return "";
			const q = new URLSearchParams({ sessionId: sid, path: file, download: "1" });
			return "/sidebar/file?" + q.toString();
		}
		// company-art-open-kinds-v1, on the computer: a file named in a reply or on a file card that the column cannot show
		// (a drawing, a 3D model, an Office document, an archive) opens with this computer's own program, else it is
		// downloaded, instead of a 「不支持预览」 page or a page of its bytes as code. What the column shows opens there.
		function fileAddressParts(address) {
			const m = /^dsh-resource:\/\/file\/session\/([^/]*)\/(.+)$/.exec(String(address || ""));
			if (!m) return null;
			try { return { sid: decodeURIComponent(m[1]), path: m[2].split("/").map(decodeURIComponent).join("/") }; } catch (err) { return null; }
		}
		function deskFileOpens(service) {
			if (!service || service.__csDeskFiles || typeof service.openResource !== "function") return;
			const real = service.openResource.bind(service);
			service.openResource = function (address) {
				const parts = fileAddressParts(address);
				const name = parts ? parts.path.split("/").pop() : "";
				const ext = artExt(name);
				if (parts && name && ext && ART_PREVIEW.test(ext)) artCurrent = { path: parts.path, name: name, session: parts.sid };
				if (!parts || !name || !ext || ART_PREVIEW.test(ext)) return real.apply(null, arguments);
				let abs = parts.path;
				if (!/^([A-Za-z]:\/|\/)/.test(abs)) {
					let cwd = "";
					try { const snap = sessionListFn() || {}; cwd = String(((snap.byId || {})[parts.sid] || {}).cwd || ""); } catch (err) {}
					if (!cwd) return real.apply(null, arguments);
					abs = cwd.replace(/\\/g, "/").replace(/\/+$/, "") + "/" + abs.replace(/^\.\//, "");
				}
				artOpenHere({ path: abs, name: name, session: parts.sid });
				return undefined;
			};
			service.__csDeskFiles = true;
		}
		function phoneFileOpens(service) {
			if (!service || service.__csPhoneFiles || typeof service.openResource !== "function") return;
			const real = service.openResource.bind(service);
			service.openResource = function (address) {
				const url = phoneFileUrl(address);
				if (!url) return real.apply(null, arguments);
				try {
					const a = document.createElement("a");
					a.href = url;
					a.download = "";
					a.style.display = "none";
					document.body.appendChild(a);
					a.click();
					a.remove();
				} catch (err) {}
				return undefined;
			};
			service.__csPhoneFiles = true;
		}
		function installPhone(ctx) {
			if (!PHONE || window.tdhPhone) return;
			try {
				document.documentElement.classList.add("cs-phone");
				const st = document.createElement("style");
				st.id = "company-phone-layout-v1";
				st.textContent = [
					"html.cs-phone [class*='_sidebarCol'], html.cs-phone .cs-mid-switch, html.cs-phone .cs-me-menu,",
					"html.cs-phone .cs-theme-btn, html.cs-phone .cs-chat-dock, html.cs-phone header[data-window-drag] { display: none !important; }",
					"html.cs-phone [data-dsh-center-col] { grid-column: 1 / -1 !important; width: 100vw !important; max-width: 100vw !important; left: 0 !important; }",
					"html.cs-phone [class*='_frame'][data-sidebar-collapsed] { grid-template-columns: 0 1fr 0 !important; }",
					"html.cs-phone:not(.cs-phone-art) [data-sidebar-right-panel] { display: none !important; }",
					"html.cs-phone.cs-phone-art [data-sidebar-right-panel] { position: fixed !important; inset: 0 !important; width: 100vw !important; z-index: 1400 !important; }",
					"html.cs-phone body { -webkit-text-size-adjust: 100%; overscroll-behavior: none; }",
					// company-phone-clear-glass-v1 (the user, 2026-12-04: 「一起改」, of this person's own words in grey): the bubble is
					// see-through glass, light by day, dark at night.
					"html.cs-phone [data-chat-flow-kind=user] [class*='_bubble'] { background: rgba(255,255,255,.42) !important; -webkit-backdrop-filter: blur(18px) saturate(160%) !important; backdrop-filter: blur(18px) saturate(160%) !important; border: .5px solid rgba(255,255,255,.75) !important; box-shadow: 0 4px 16px rgba(30,40,70,.08) !important; }",
					"html.cs-phone body[data-ds-dark-theme] [data-chat-flow-kind=user] [class*='_bubble'] { background: rgba(255,255,255,.07) !important; border-color: rgba(255,255,255,.22) !important; box-shadow: 0 4px 16px rgba(0,0,0,.18) !important; }",
					// company-phone-clear-glass-v1 (the user, 2026-12-04: 「包括那个向下的按钮」): 回到底部 is see-through glass, not grey.
					"html.cs-phone [class*='_toBottom'] { background: rgba(255,255,255,.08) !important; -webkit-backdrop-filter: blur(18px) saturate(160%) !important; backdrop-filter: blur(18px) saturate(160%) !important; border: .5px solid rgba(255,255,255,.28) !important; box-shadow: 0 6px 18px rgba(0,0,0,.16) !important; }",
					// The app lays the page under its glass bars and passes their heights; the conversation scrolls beneath them.
					"html.cs-phone [data-conversation-scroll] { padding-top: var(--tdh-top, 0px) !important; scroll-padding-top: var(--tdh-top, 0px); }",
					"html.cs-phone [data-composer-seat] { padding-bottom: calc(var(--tdh-bottom, 0px) + 8px) !important; }",
					// company-phone-answers-v1 (the user, 2026-11-25: 「不显示工具调用这些进程 直接出结果和答案 但是流式输出」): on the
					// phone the work behind an answer is not shown (the turn's process row, tool and command steps, the turn's
					// tail, the task list); while it works there is only a typing bubble, then the answer streams in.
					"html.cs-phone [data-turn-process], html.cs-phone [data-chat-flow] > [data-chat-group-key]:has([data-process-activity]),",
					"html.cs-phone [data-turn-tail], html.cs-phone [data-testid='todo-panel'], html.cs-phone [data-chat-running] { display: none !important; }",
					".cs-typing { display: flex; gap: 5px; align-items: center; width: fit-content; margin: 6px 0 14px; padding: 12px 16px; border-radius: 18px;",
					"  background: rgba(255,255,255,.82); box-shadow: 0 4px 16px rgba(30,50,90,.08); animation: cs-typing-in .45s cubic-bezier(.22,1.2,.36,1) both; }",
					".cs-typing i { width: 7px; height: 7px; border-radius: 50%; background: #8a93a6; animation: cs-typing-dot 1.2s ease-in-out infinite; }",
					".cs-typing i:nth-child(2) { animation-delay: .16s; } .cs-typing i:nth-child(3) { animation-delay: .32s; }",
					"@keyframes cs-typing-dot { 0%, 60%, 100% { transform: translateY(0); opacity: .45; } 30% { transform: translateY(-4px); opacity: 1; } }",
					"@keyframes cs-typing-in { from { opacity: 0; transform: translateY(8px) scale(.9); } to { opacity: 1; transform: none; } }"
				].join("\n");
				document.head.appendChild(st);
			} catch (err) {}
			const post = function (msg) {
				try {
					const h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.tdh;
					if (h) h.postMessage(msg);
				} catch (err) {}
			};
			const sessions = function () {
				const snap = sessionListFn() || {};
				const byId = snap.byId || {};
				const ws = workspaceListFn() || {};
				const archived = {};
				(ws.archivedSessionIds || []).forEach(function (id) { archived[id] = true; });
				const cur = current();
				const ids = Array.isArray(snap.ids) ? snap.ids : Object.keys(byId);
				// A blank session (nothing asked in it yet) is left out unless it is the open one.
				return ids.filter(function (id) {
					const r = byId[id] || {};
					return !archived[id] && (!r.blank || id === cur);
				}).map(function (id) {
					const r = byId[id] || {};
					return {
						id: id,
						title: r.blank ? "新会话" : String(r.displayTitle || r.title || "未命名会话"),
						updated: Number(r.updatedAt || 0),
						busy: !!r.running
					};
				}).sort(function (a, b) { return b.updated - a.updated; });
			};
			const ui = typeof ctx.get === "function" ? ctx.get("uiWorkspace") : null;
			const current = function () {
				// The chat the conversation shows (the kernel marks its root), else the selection the kernel keeps.
				try {
					const el = document.querySelector("[data-conversation-session]");
					const id = el ? String(el.getAttribute("data-conversation-session") || "") : "";
					if (id) return id;
				} catch (err) {}
				try {
					const sel = ui && ui.selection && ui.selection.getSnapshot();
					if (sel && sel.sessionId) return String(sel.sessionId);
				} catch (err) {}
				return String((sessionListFn() || {}).current || "");
			};
			const state = function () {
				return { type: "state", current: current(), sessions: sessions() };
			};
			let timer = null;
			const tell = function () {
				if (timer) return;
				timer = setTimeout(function () { timer = null; post(state()); }, 250);
			};
			// The typing bubble: while the open chat works and its answer has not begun (the flow ends on the person's
			// message or on hidden steps, not on the assistant's text).
			let typingRaf = 0;
			const typing = function () {
				if (typingRaf) return;
				typingRaf = requestAnimationFrame(function () {
					typingRaf = 0;
					try {
						const flow = document.querySelector("[data-conversation-scroll] [data-chat-flow]");
						const old = document.querySelector(".cs-typing");
						const snap = sessionListFn() || {};
						const row = (snap.byId || {})[current()] || {};
						let answering = false;
						if (flow) {
							const items = flow.querySelectorAll(":scope > [data-chat-anchor-key]");
							const last = items.length ? items[items.length - 1] : null;
							answering = !!(last && /assistant-step/.test(String(last.getAttribute("data-chat-anchor-key") || "")) && !last.querySelector("[data-turn-process]"));
						}
						const busy = !!row.running || !!document.querySelector("[data-conversation-scroll] [data-chat-running='true']");
						const want = !!(flow && busy && !answering);
						if (want && !old) {
							const b = document.createElement("div");
							b.className = "cs-typing";
							b.setAttribute("aria-label", "正在回答");
							b.innerHTML = "<i></i><i></i><i></i>";
							flow.appendChild(b);
						} else if (want && old && old.parentNode === flow && old !== flow.lastElementChild) {
							flow.appendChild(old);
						} else if (!want && old) {
							old.remove();
						}
					} catch (err) {}
				});
			};
			watchers.add(tell);
			watchers.add(typing);
			try {
				new MutationObserver(function (list) {
					for (let i = 0; i < list.length; i++) { const n = list[i].target; if (n && n.classList && n.classList.contains("cs-typing")) return; }
					typing();
				}).observe(document.body, { subtree: true, childList: true });
			} catch (err) {}
			try { if (ui && ui.selection && typeof ui.selection.subscribe === "function") ui.selection.subscribe(tell); } catch (err) {}
			try {
				new MutationObserver(tell).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-conversation-session"] });
			} catch (err) {}
			window.tdhPhone = {
				state: state,
				open: function (id) {
					document.documentElement.classList.remove("cs-phone-art");
					if (!id) return;
					openSessionFn(id);
					// On a phone, opening a chat must not bring the keyboard up (the kernel focuses its composer).
					const calm = function () { try { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); } catch (err) {} };
					setTimeout(calm, 60); setTimeout(calm, 400); setTimeout(calm, 1200);
					tell();
				},
				newChat: function () {
					document.documentElement.classList.remove("cs-phone-art");
					startSessionFn(personalWorkspaceId() || undefined);
				},
				artifacts: function () {
					return artFetch().then(function (list) {
						artStore.list = list;
						artCacheWrite(list);
						return list.filter(function (a) { return !a.file; }).map(function (a) { return { id: a.path, title: a.title || a.name, kind: "html", path: a.path, name: a.name, updated: a.modified }; });
					}).catch(function () {
						return (artStore.list || []).filter(function (a) { return !a.file; }).map(function (a) { return { id: a.path, title: a.title || a.name, kind: "html", path: a.path, name: a.name, updated: a.modified }; });
					});
				},
				readArtifact: function (path) {
					const a = (artStore.list || []).find(function (x) { return x.path === path; }) || { path: path, modified: 0 };
					return artBodyFor(a).then(function (b) { return { ok: true, title: b.title || a.title || "", content: b.content }; }, function (err) { return { ok: false, error: String((err && err.message) || err) }; });
				},
				chats: function () { return chatTopicsGet(); },
				forwardArtifact: function (path, topics, note) {
					const a = (artStore.list || []).find(function (x) { return x.path === path; }) || { path: path, modified: 0 };
					return forwardArtifact(a, topics || [], note || "").catch(function (err) { return { ok: false, error: String((err && err.message) || err) }; });
				},
				// A file from the phone's chat (company-chat-view-v1): into chats, or into the composer.
				forwardFile: function (name, mime, b64, topics, note) {
					return fetch("/company/chat/forward", {
						method: "POST",
						credentials: "same-origin",
						headers: Object.assign({ "content-type": "application/json" }, CHAT_H),
						body: JSON.stringify({ topics: topics || [], name: String(name || "文件"), mime: String(mime || "application/octet-stream"), title: String(name || "文件"), note: note || "", base64: String(b64 || "") })
					}).then(function (r) { return r.json(); }).catch(function (err) { return { ok: false, error: String((err && err.message) || err) }; });
				},
				askFile: function (name, mime, b64) {
					try {
						const bin = atob(String(b64 || ""));
						const bytes = new Uint8Array(bin.length);
						for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
						const f = new File([bytes], String(name || "文件"), { type: String(mime || "application/octet-stream") });
						document.documentElement.classList.remove("cs-phone-art");
						return landDeskFiles([f]).then(function (n) { return { ok: n > 0 }; }, function () { return { ok: false }; });
					} catch (err) { return Promise.resolve({ ok: false }); }
				},
				askArtifact: function (path) {
					const a = (artStore.list || []).find(function (x) { return x.path === path; }) || { path: path, modified: 0 };
					document.documentElement.classList.remove("cs-phone-art");
					return artifactAsFile(a).then(function (f) { return landDeskFiles([f]); }).then(function (n) { return { ok: n > 0 }; }, function () { return { ok: false }; });
				},
				showArtifacts: function () {
					document.documentElement.classList.add("cs-phone-art");
					rightbarOpenArtifacts();
				},
				closeArtifacts: function () {
					document.documentElement.classList.remove("cs-phone-art");
					rightbarToggle(false);
				},
				ask: function (text) { return insertDeskTextFn(String(text || ""), undefined, true); },
				// company-phone-history-swipe-v1 (the user, 2026-11-25: 「归档或者删除怎么解决 左滑？」): History's swipe on the
				// phone. What the kernel offers is asked first (can), so the phone shows only what will work.
				can: function () {
					const w = ctx.workspaces || {};
					// The kernel archives a session (and brings it back); it has no way to delete one (2026-11-25: its session
					// service offers none), so the phone offers what the desks do: 归档.
					return { archive: typeof w.archiveSession === "function", remove: typeof w.deleteSession === "function" };
				},
				archive: function (id) {
					const w = ctx.workspaces || {};
					if (!id || typeof w.archiveSession !== "function") return Promise.resolve({ ok: false, error: "no-archive" });
					return Promise.resolve().then(function () { return w.archiveSession(String(id)); })
						.then(function () { tell(); return { ok: true }; }, function (err) { return { ok: false, error: String((err && err.message) || err) }; });
				},
				remove: function (id) {
					const w = ctx.workspaces || {};
					if (!id || typeof w.deleteSession !== "function") return Promise.resolve({ ok: false, error: "no-delete" });
					return Promise.resolve().then(function () { return w.deleteSession(String(id)); })
						.then(function () { tell(); return { ok: true }; }, function (err) { return { ok: false, error: String((err && err.message) || err) }; });
				},
				insets: function (top, bottom) {
					const st = document.documentElement.style;
					st.setProperty("--tdh-top", Math.max(0, Number(top) || 0) + "px");
					st.setProperty("--tdh-bottom", Math.max(0, Number(bottom) || 0) + "px");
				}
			};
			post({ type: "ready" });
			tell();
		}

		function apply(ctx) {
			shellRole = readDeskRole();
			fetchLoginRole();
			closeDetailsFn = function () {
				if (ctx.layout && typeof ctx.layout.closeDetails === "function") {
					ctx.layout.closeDetails();
				}
			};
			startSessionFn = function (workspaceId) {
				deskStartSession(ctx, workspaceId);
			};
			// The kernel moved opening and clearing to its uiWorkspace service (ctx.sessions.open / .clear are gone).
			openSessionFn = function (sessionId) {
				if (!sessionId) return;
				const ui = typeof ctx.get === "function" ? ctx.get("uiWorkspace") : null;
				if (ui && typeof ui.openSession === "function") ui.openSession(sessionId);
				else if (typeof ctx.sessions.open === "function") ctx.sessions.open(sessionId);
			};
			clearSessionFn = function () {
				const ui = typeof ctx.get === "function" ? ctx.get("uiWorkspace") : null;
				if (ui && typeof ui.clearMain === "function") ui.clearMain();
				else if (typeof ctx.sessions.clear === "function") ctx.sessions.clear();
			};
			sessionListFn = function () {
				return ctx.sessions.list.getSnapshot();
			};
			insertDeskTextFn = function (chunk, sessionId, replace) {
				try {
					const snap = ctx.sessions.list.getSnapshot() || {};
					const id = sessionId || composerSessionId || snap.current || "";
					if (!id) return false;
					const actx = ctx.sessions.scope(id);
					const conversation = typeof actx.get === "function" ? actx.get("conversation") : null;
					if (!conversation || !conversation.input) return false;
					const input = conversation.input.for(actx);
					const state = input.state.getSnapshot();
					const draft = String(state.draft || "");
					// The trailing space ends the @-token, so the file picker that the
					// "@" opens closes again instead of sitting over the composer.
					// replace: the chunk becomes the whole draft (an opening line must
					// not pile onto one left from an earlier try).
					const text = replace ? chunk : (draft && !/\s$/.test(draft) ? " " : "") + chunk + " ";
					actx.emit("slash/input-insert-text", {
						text: text,
						span: {
							start: replace ? 0 : draft.length,
							end: draft.length,
							draftRev: state.draftRev || 0
						}
					});
					return true;
				} catch (err) {
					return false;
				}
			};
			installDeskFileDrop();
			ctx.slots.inject("conversation.input.left", function () {
				return ctx.slots.register({
					name: "conversation.input.left",
					id: "company-desk-files",
					order: 0,
					inject: function (sessionId) {
						return { sessionId: sessionId };
					}
				}, DeskFileButton);
			});
			workspaceListFn = function () {
				try {
					if (!ctx.workspaces || !ctx.workspaces.list) return null;
					return ctx.workspaces.list.getSnapshot();
				} catch (err) {
					return null;
				}
			};
			unarchiveFn = function (sessionId) {
				if (!ctx.workspaces || typeof ctx.workspaces.unarchiveSession !== "function") return Promise.reject(new Error("no-unarchive"));
				return ctx.workspaces.unarchiveSession(sessionId);
			};
			try {
				const remote = typeof ctx.get === "function" ? ctx.get("remote.artifact") : undefined;
				if (remote && typeof remote.listArtifacts === "function") {
					listArtifactsFn = function (q) { return remote.listArtifacts(q || {}); };
				}
			} catch (err) {}
			pullHungArtifacts();
			installPhone(ctx);
			if (ctx.sessions.list && typeof ctx.sessions.list.subscribe === "function") {
				ctx.sessions.list.subscribe(function () {
					claimAwaitingSession();
					pulse();
				});
			}
			if (ctx.workspaces.list && typeof ctx.workspaces.list.subscribe === "function") {
				ctx.workspaces.list.subscribe(function () { pulse(); });
			}

			// company-erp-desk-v1: ERPNext under 聊天 (opens in the browser, logged in with the TDH account).
			ctx.slots.inject("main", function () {
				return ctx.slots.register({
					name: "main",
					key: ERP_PANEL
				}, ErpPage);
			});
			ctx.slots.inject("sidebar.panellist", function () {
				return ctx.slots.register({
					name: "sidebar.panellist",
					id: ERP_PANEL,
					order: 31,
					label: function () { return "ERPNext"; }
				}, ErpGlyph);
			});

			// company-mail-v1: 邮箱 next to ERPNext; 让助手回复 opens a session in the person's own workspace with the mail named.
			mailAskFn = function (line) {
				try { ctx.layout.selectPanel(null); } catch (err) {}
				startSessionFn(personalWorkspaceId() || undefined);
				let tries = 0;
				const put = function () {
					tries++;
					if (insertDeskTextFn(line, composerSessionId || undefined, true)) return;
					if (tries < 8) setTimeout(put, 250);
				};
				setTimeout(put, 400);
			};
			ctx.slots.inject("main", function () {
				return ctx.slots.register({
					name: "main",
					key: MAIL_PANEL
				}, MailPage);
			});
			ctx.slots.inject("sidebar.panellist", function () {
				return ctx.slots.register({
					name: "sidebar.panellist",
					id: MAIL_PANEL,
					order: 32,
					label: function () { return "邮箱"; }
				}, MailGlyph);
			});

			// company-library-v1: 素材库 next to 邮箱; 搜一批 opens a session in the person's own workspace with the ask filled in.
			libAskFn = function (line) {
				try { ctx.layout.selectPanel(null); } catch (err) {}
				startSessionFn(personalWorkspaceId() || undefined);
				let tries = 0;
				const put = function () {
					tries++;
					if (insertDeskTextFn(line, composerSessionId || undefined, true)) return;
					if (tries < 8) setTimeout(put, 250);
				};
				setTimeout(put, 400);
			};
			// company-library-viewer-v1: 交给助手 from the big picture: to the assistant, a new chat, the picture in its box.
			libUseFn = function (file, line) {
				try { ctx.layout.selectPanel(null); } catch (err) {}
				const have = composerSessionId;
				return (have ? Promise.resolve(true) : artNewChat()).then(function () { return landDeskFiles([file], composerSessionId || undefined); }).then(function (n) {
					setTimeout(function () { insertDeskTextFn(" " + line, composerSessionId || undefined, false); }, 300);
					if (n) csToast(have ? "图放进了当前对话：在「 」里写清楚换哪一块，再发送" : "开了新对话：先说是哪份设计意向，再写清楚换哪一块");
					return n;
				}, function () { csToast("这张图没放进去，稍后再试"); return 0; });
			};
			libGiveFn = function (file) {
				try { ctx.layout.selectPanel(null); } catch (err) {}
				return artNewChat().then(function () { return landDeskFiles([file]); }).then(function (n) {
					if (n) csToast("已放进助手对话框，说说要怎么用这张图");
					return n;
				}, function () { csToast("这张图没放进去，稍后再试"); return 0; });
			};
			ctx.slots.inject("main", function () {
				return ctx.slots.register({
					name: "main",
					key: LIB_PANEL
				}, LibraryPanel);
			});
			ctx.slots.inject("sidebar.panellist", function () {
				return ctx.slots.register({
					name: "sidebar.panellist",
					id: LIB_PANEL,
					order: 33,
					label: function () { return "素材库"; }
				}, LibGlyph);
			});

			// company-workbench-v1: 工作台 (the ERP seat) and 案例; 设置 → ERPNext's own pages.
			wbErpFn = function () { try { ctx.layout.selectPanel(ERP_PANEL); } catch (err) {} };
			wbSelectFn = function () { try { ctx.layout.selectPanel(WB_PANEL); } catch (err) {} };
			ctx.slots.inject("main", function () {
				return ctx.slots.register({
					name: "main",
					key: WB_PANEL
				}, WorkbenchPage);
			});
			ctx.slots.inject("main", function () {
				return ctx.slots.register({
					name: "main",
					key: CASE_PANEL
				}, CasesPage);
			});

			// company-chat-desk-v1: 聊天, the company chat (Tinode on the site). company-chat-dock-v1: in a column of
			// its own at the window's right edge, always there (ChatDock); in a window too narrow for that column, as
			// a panel in the left column. Both show the chat page this desk's host relays (chat-relay.js), on a port
			// of its own: a separate origin from this page, already logged in as the person at this desk.
			ctx.slots.inject("shell.overlay", function () {
				return ctx.slots.register({
					name: "shell.overlay",
					id: "company-chat-dock",
					order: 29,
					inject: function () {
						return {
							panelInfo: ctx.layout.panelInfo,
							selectPanel: function (id) { try { ctx.layout.selectPanel(id); } catch (err) {} },
							toggleSidebar: function () { try { ctx.layout.toggleSidebar(); } catch (err) {} }
						};
					}
				}, ChatDock);
			});
			ctx.slots.inject("main", function () {
				return ctx.slots.register({
					name: "main",
					key: CHAT_PANEL
				}, ChatPage);
			});
			ctx.slots.inject("shell.overlay", function () {
				return ctx.slots.register({
					name: "shell.overlay",
					id: "company-chat-toast",
					order: 30,
					inject: function () {
						// With its column on screen the chat is already open there.
						return { openChat: function () { if (chatDocked()) return; try { ctx.layout.selectPanel(CHAT_PANEL); } catch (err) {} } };
					}
				}, ChatToast);
			});
			startChatPoll();
			startDeskSeen();
			ctx.slots.inject("sidebar.panellist", function () {
				return ctx.slots.register({
					name: "sidebar.panellist",
					id: CHAT_PANEL,
					order: 30,
					label: function () { return "聊天"; }
				}, ChatIcon);
			});
			if (typeof ctx.inject === "function") {
				ctx.inject(["slots", "sidebarRightTabs"], function (rctx) {
					rctx.effect(function () {
						// No guide entry (company-chat-dock-v1): the right sidebar's start page offers files, browser
						// and terminal; the type stays for a 聊天 tab a desk saved before (see ChatTab).
						return rctx.sidebarRightTabs.register({
							id: CHAT_TAB,
							kind: CHAT_TAB,
							priority: "extension",
							keepMounted: true,
							title: function () { return "聊天"; }
						});
					}, "company-shell: chat tab type");
					rctx.slots.inject("sidebar.right.pane.tab", function () {
						return rctx.slots.register({
							name: "sidebar.right.pane.tab",
							key: CHAT_TAB
						}, ChatTab);
					});
				});
			}

			// Global panels (the official plugin manager registers "plugins" here).
			// The shipped sidebar row used to list them; ours does now, above the
			// workspaces, the same way.
			const PANEL_NAMES = { plugins: "插件", schedules: "定时任务", artifacts: "工件", "company-chat": "聊天", "company-erp": "ERPNext", "company-mail": "邮箱" };
			const panelSubs = new Set();
			let panelRows = [];
			function syncPanels() {
				let next = [];
				try {
					next = ctx.slots.entriesOfSlot("sidebar.panellist").map(function (entry) {
						const o = (entry && entry.options) || {};
						let label = o.label;
						try { if (typeof label === "function") label = label(); } catch (err) { label = ""; }
						return { id: o.id, order: o.order || 0, label: PANEL_NAMES[o.id] || String(label || o.id || "") };
					}).filter(function (r) { return !!r.id; }).sort(function (a, b) { return a.order - b.order; });
				} catch (err) {
					next = [];
				}
				const same = next.length === panelRows.length && next.every(function (r, i) {
					return r.id === panelRows[i].id && r.label === panelRows[i].label;
				});
				if (same) return;
				panelRows = next;
				panelSubs.forEach(function (fn) { fn(); });
			}
			const panelStore = {
				subscribe: function (fn) {
					panelSubs.add(fn);
					return function () { panelSubs.delete(fn); };
				},
				getSnapshot: function () { return panelRows; }
			};
			try { ctx.slots.subscribe("sidebar.panellist", syncPanels); } catch (err) {}

			ctx.slots.inject("sidebar", function () {
				return ctx.slots.register({
					name: "sidebar",
					id: "company-sidebar",
					// Owning the area means re-declaring what the shipped row used to
					// declare. All five surveyed children keep their homes, so every
					// shipped occupant (workspace tree, settings, brand, footer) still
					// has somewhere to land.
					children: {
						"sidebar.panellist": { kind: "list", scope: "root" },
						"sidebar.workspaces": { kind: "single", scope: "root" },
						"sidebar.settings": { kind: "single", scope: "root" },
						"sidebar.footer.action": { kind: "list", scope: "root" },
						"sidebar.brand.mark": { kind: "single", scope: "root" },
						"sidebar.brand.name": { kind: "single", scope: "root" }
					},
					inject: function () {
						return {
							startSession: function (workspaceId) {
								deskStartSession(ctx, workspaceId);
							},
							toggleSidebar: function () {
								ctx.layout.toggleSidebar();
							},
							selectPanel: function (id) {
								try { ctx.layout.selectPanel(id); } catch (err) {}
							},
							panelStore: panelStore,
							panelInfo: ctx.layout.panelInfo
						};
					}
				}, CompanySidebar);
			});
			syncPanels();

			ctx.slots.inject("shell.overlay", function () {
				return ctx.slots.register({
					name: "shell.overlay",
					id: "company-mid-switch",
					order: 19,
					inject: function () {
						return {
							panelInfo: ctx.layout.panelInfo,
							selectPanel: function (id) { try { ctx.layout.selectPanel(id); } catch (err) {} }
						};
					}
				}, MidSwitch);
			});
			// company-look-today-v1: the running line says 正在思考, not the kernel's 深度求索中 (its dictionary cannot be
			// registered twice); the clock after it stays. Rewritten where it is drawn, before the frame is painted.
			try {
				const thinkWords = function (root) {
					const rows = root && root.querySelectorAll ? root.querySelectorAll("[data-chat-running]") : [];
					for (let i = 0; i < rows.length; i++) {
						const icon = rows[i].querySelector("[class*='_runningIcon']");
						if (icon && !icon.querySelector(".cs-lava")) {
							icon.appendChild(lavaNode());
						}
						const walk = document.createTreeWalker(rows[i], NodeFilter.SHOW_TEXT);
						for (let n = walk.nextNode(); n; n = walk.nextNode()) {
							const v = n.nodeValue || "";
							if (v.indexOf("深度求索中") >= 0) n.nodeValue = v.replace(/深度求索中/g, "正在思考");
							else if (/Deep diving/.test(v)) n.nodeValue = v.replace(/Deep diving/g, "Thinking");
						}
					}
				};
				if (typeof MutationObserver === "function" && document.body) {
					new MutationObserver(function (list) {
						for (let i = 0; i < list.length; i++) {
							const tgt = list[i].target;
							const el = tgt && (tgt.nodeType === 1 ? tgt : tgt.parentElement);
							if (el && el.closest && el.closest("[data-chat-running]")) { thinkWords(el.closest("[data-chat-running]").parentElement); continue; }
							if (list[i].addedNodes && list[i].addedNodes.length) thinkWords(el);
						}
					}).observe(document.body, { childList: true, subtree: true, characterData: true });
				}
			} catch (err) {}
			// The kernel's right column is 0 wide but its pane still lays out (365px); focusing the composer then scrolled the
			// whole frame sideways and pushed the left column off the window. The frame never scrolls sideways (CSS clips it
			// where the engine knows overflow: clip; this puts it back where it does not, e.g. macOS 12's WebKit).
			try {
				document.addEventListener("scroll", function (ev) {
					const el = ev.target;
					if (el && el.nodeType === 1 && el.scrollLeft && /(^|\s)\S*_frame(\s|$)/.test(String(el.className || ""))) el.scrollLeft = 0;
				}, true);
			} catch (err) {}
			if (typeof ctx.inject === "function") {
				artifactRemoteGet = function () { return typeof ctx.get === "function" ? ctx.get("remote.artifact") : null; };
				ctx.inject(["sidebarRight"], function (sctx) {
					rightbarService = sctx.sidebarRight || null;
					if (PHONE && rightbarService) phoneFileOpens(rightbarService);
					if (!PHONE && rightbarService) deskFileOpens(rightbarService);
					if (!PHONE && rightbarService && !window.__csGuideWatch) {
						window.__csGuideWatch = setInterval(guideWatch, 200);
						if (typeof sctx.effect === "function") sctx.effect(function () { return function () { clearInterval(window.__csGuideWatch); window.__csGuideWatch = null; }; }, "company-shell: no start page");
					}
					if (typeof sctx.effect === "function") sctx.effect(function () { return function () { rightbarService = null; }; }, "company-shell: right sidebar service");
				});
				ctx.inject(["slots", "theme"], function (tctx) {
					tctx.slots.inject("shell.overlay", function () {
						return tctx.slots.register({
							name: "shell.overlay",
							id: "company-theme-toggle",
							order: 20,
							inject: function () { return { theme: tctx.theme }; }
						}, ThemeToggle);
					});
				});
			}
			ctx.slots.inject("shell.overlay", function () {
				return ctx.slots.register({
					name: "shell.overlay",
					id: "company-task-inspector",
					order: 20
				}, TaskInspector);
			});
			ctx.slots.inject("shell.overlay", function () {
				return ctx.slots.register({
					name: "shell.overlay",
					id: "company-chat-viewer",
					order: 30
				}, ChatViewerHost);
			});

			ctx.slots.inject("settings.section", function () {
				return ctx.slots.register({
					name: "settings.section",
					id: "company-account",
					order: 15,
					label: "账号"
				}, AccountSection);
			});
			ctx.slots.inject("settings.section", function () {
				return ctx.slots.register({
					name: "settings.section",
					id: "company-people",
					order: 20,
					label: "人员"
				}, PeopleSection);
			});
			ctx.slots.inject("settings.section", function () {
				return ctx.slots.register({
					name: "settings.section",
					id: "company-floor",
					order: 18,
					label: "同事"
				}, FloorSection);
			});

			installChromeLinks();
			ctx.slots.inject("sidebar.brand.mark", function () {
				return ctx.slots.register({
					name: "sidebar.brand.mark",
					id: "company-brand-mark"
				}, BrandMark);
			});
			ctx.slots.inject("sidebar.brand.name", function () {
				return ctx.slots.register({
					name: "sidebar.brand.name",
					id: "company-brand-name"
				}, BrandName);
			});
			ctx.slots.inject("conversation.hero.brand.mark", function () {
				return ctx.slots.register({
					name: "conversation.hero.brand.mark",
					id: "company-hero-mark"
				}, BrandMark);
			});
			ctx.slots.inject("conversation.input.left", function () {
				return ctx.slots.register({
					name: "conversation.input.left",
					id: "company-task-inject",
					order: 0
				}, ComposerInjector);
			});
			ctx.slots.inject("conversation.session.header.actions", function () {
				return ctx.slots.register({
					name: "conversation.session.header.actions",
					id: "company-task-assoc",
					order: 0,
					label: "关联任务"
				}, AssociateTaskControl);
			});
		}

		// company-panels-for-all-v1: the left column's panels for this person: 工件、定时任务、聊天 are everyone's. Until
		// 2026-11-20 the whole row was the admin's, and an employee's desk (seen on Windows) had no 聊天 in the left column
		// at all. 插件 was the admin's; company-hide-models-v1 (the user, 2026-11-29: 「所有客户看不到后台用的是什么模型」):
		// it names the kernel's parts (grok-fast-mode, company-grok-media…), so it is nobody's.
		function panelsForRole(role, panels) {
			const list = Array.isArray(panels) ? panels : [];
			return list.filter(function (p) { return p && p.id !== "plugins"; });
		}
		// company-chat-dock-v1: and while 聊天 has its own column at the right edge, the left column does not list it
		// a second time.
		function panelsForDesk(role, panels, chatDock) {
			const list = panelsForRole(role, panels);
			return chatDock ? list.filter(function (p) { return p && p.id !== CHAT_PANEL; }) : list;
		}
		exports.panelsForRole = panelsForRole;
		exports.MailPage = MailPage;
		exports.TodayPane = TodayPane;          // company-schedule-v1: its proof renders it
		exports.SchedTabLabel = SchedTabLabel;  // company-schedule-tab-v1: and the 今天 tab's name
		exports.panelsForDesk = panelsForDesk;
		exports.workspaceKeeper = workspaceKeeper;
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
