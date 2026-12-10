import sitemap from "@astrojs/sitemap";
import svelte, { vitePreprocess } from "@astrojs/svelte";
import tailwindcss from "@tailwindcss/vite";
import { pluginCollapsibleSections } from "@expressive-code/plugin-collapsible-sections";
import { pluginLineNumbers } from "@expressive-code/plugin-line-numbers";
import swup from "@swup/astro";
import { defineConfig, fontProviders } from "astro/config";
import expressiveCode from "astro-expressive-code";
import icon from "astro-icon";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeComponents from "rehype-components";
import rehypeKatex from "rehype-katex";
import rehypeSlug from "rehype-slug";
import remarkDirective from "remark-directive";
import remarkMath from "remark-math";
import remarkSectionize from "remark-sectionize";
import { siteConfig } from "./src/config.ts";
import { buildDatasetSnapshotIntegration } from "./src/integrations/build-dataset-snapshot.ts";
import { pluginCustomCopyButton } from "./src/plugins/expressive-code/custom-copy-button.ts";
import { pluginLanguageBadge } from "./src/plugins/expressive-code/language-badge.ts";
import { AdmonitionComponent } from "./src/plugins/rehype-component-admonition.ts";
import { GithubCardComponent } from "./src/plugins/rehype-component-github-card.ts";
import { ImageGridComponent } from "./src/plugins/rehype-component-image-grid.ts";
import { rehypeMermaid } from "./src/plugins/rehype-mermaid.ts";
import { rehypeWrapTable } from "./src/plugins/rehype-wrap-table.ts";
import { parseDirectiveNode } from "./src/plugins/remark-directive-rehype.ts";
import { remarkMermaid } from "./src/plugins/remark-mermaid.ts";
import { remarkContent } from "./src/plugins/remark-content.ts";
import { rehypeImageWidth } from "./src/plugins/rehype-image-width.ts";
import rehypeExternalLinks from "rehype-external-links";
import { remarkFixGithubAdmonitions } from "./src/plugins/remark-fix-github-admonitions.ts";
import { FONT_BUILD_DIR, FONT_PACKAGES } from "./scripts/fonts/config.mjs";

const fonts = FONT_PACKAGES.map((fontPackage) => ({
	name: fontPackage.family,
	cssVariable: fontPackage.cssVariable,
	provider: fontProviders.local(),
	options: {
		variants: [
			{
				src: [`./${FONT_BUILD_DIR}/${fontPackage.output}`],
				weight: String(fontPackage.weight),
				style: fontPackage.style,
				unicodeRange: fontPackage.unicodeRange,
			},
		],
	},
	fallbacks: [],
	optimizedFallbacks: false,
}));

// https://astro.build/config
export default defineConfig({
	experimental: {
		fonts,
	},
	site: siteConfig.siteURL,
	base: "/",
	trailingSlash: "always",

	output: "static",
	redirects: {
		"/posts/site-feature-guide": "/about/#如何浏览",
		"/posts/appearance-and-shell": "/about/#如何浏览",
		"/posts/activity-center-guide": "/about/#如何浏览",
		"/posts/albums-and-diary": "/about/#如何浏览",
		"/posts/toc-guide": "/about/#如何浏览",
		"/posts/feeds-seo-and-og": "/about/#如何浏览",
		"/posts/agent-docs-skill":
			"/posts/coding-agent-skills/#agent-docs文档规范化与经验复用",
		"/posts/agent-workspace-skill":
			"/posts/coding-agent-skills/#agent-workspace运行环境与信息边界",
		"/posts/agent-project-sidecar-skill":
			"/posts/coding-agent-skills/#agent-project-sidecar开发留痕与进度恢复",
		"/posts/categories-and-tags": "/posts/markdown-writing/#分类和标签",
		"/posts/markdown-extended": "/posts/markdown-writing/#组织正文和目录",
		"/posts/image-grid-gallery": "/posts/markdown-writing/#图片和画廊",
		"/posts/markdown-mermaid":
			"/posts/markdown-writing/#用-mermaid-表达流程",
		"/posts/embedded-video": "/posts/markdown-writing/#嵌入视频",
	},

	integrations: [
		buildDatasetSnapshotIntegration(),
		swup({
			theme: false,
			animationClass: "transition-swup-",
			containers: ["#swup-container"],
			smoothScrolling: false, // 页面级滚动由 Shell runtime 统一管理
			cache: true,
			preload: true, // swup 默认鼠标悬停预加载
			progress: false,
			accessibility: true,
			updateHead: true,
			updateBodyClass: false,
			globalInstance: true,
			// 滚动相关配置优化
			resolveUrl: (url) => url,
			animateHistoryBrowsing: false,
			skipPopStateHandling: (event) => {
				// 跳过锚点链接的处理，让浏览器原生处理
				return (
					event.state &&
					event.state.url &&
					event.state.url.includes("#")
				);
			},
		}),
		icon(),
		expressiveCode({
			themes: ["github-light", "github-dark"],
			plugins: [
				pluginCollapsibleSections(),
				pluginLineNumbers(),
				pluginLanguageBadge(),
				pluginCustomCopyButton(),
			],
			defaultProps: {
				wrap: true,
				overridesByLang: {
					shellsession: { showLineNumbers: false },
					bash: { frame: "code" },
					shell: { frame: "code" },
					sh: { frame: "code" },
					zsh: { frame: "code" },
				},
			},
			styleOverrides: {
				codeBackground: "var(--codeblock-bg)",
				borderRadius: "0.75rem",
				borderColor: "none",
				codeFontSize: "0.875rem",
				codeFontFamily:
					"'JetBrains Mono Variable', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
				codeLineHeight: "1.5rem",
				frames: {
					editorBackground: "var(--codeblock-bg)",
					terminalBackground: "var(--codeblock-bg)",
					terminalTitlebarBackground: "var(--codeblock-bg)",
					editorTabBarBackground: "var(--codeblock-bg)",
					editorActiveTabBackground: "none",
					editorActiveTabIndicatorBottomColor: "var(--primary)",
					editorActiveTabIndicatorTopColor: "none",
					editorTabBarBorderBottomColor: "var(--codeblock-bg)",
					terminalTitlebarBorderBottomColor: "none",
				},
				textMarkers: {
					delHue: 0,
					insHue: 180,
					markHue: 250,
				},
			},
			frames: {
				showCopyToClipboardButton: false,
			},
		}),
		svelte({
			preprocess: vitePreprocess(),
		}),
		sitemap({
			filter: (page) =>
				new URL(page).pathname !== "/posts/encrypted-example/",
		}),
	],
	markdown: {
		remarkPlugins: [
			remarkMath,
			remarkContent,
			remarkFixGithubAdmonitions,
			remarkDirective,
			remarkSectionize,
			parseDirectiveNode,
			remarkMermaid,
		],
		rehypePlugins: [
			rehypeKatex,
			[
				rehypeExternalLinks,
				{
					target: "_blank",
					rel: ["nofollow", "noopener", "noreferrer"],
				},
			],
			rehypeSlug,
			rehypeWrapTable,
			rehypeMermaid,
			rehypeImageWidth,
			[
				rehypeComponents,
				{
					components: {
						github: GithubCardComponent,
						grid: ImageGridComponent,
						note: (x, y) => AdmonitionComponent(x, y, "note"),
						tip: (x, y) => AdmonitionComponent(x, y, "tip"),
						important: (x, y) =>
							AdmonitionComponent(x, y, "important"),
						caution: (x, y) => AdmonitionComponent(x, y, "caution"),
						warning: (x, y) => AdmonitionComponent(x, y, "warning"),
					},
				},
			],
			[
				rehypeAutolinkHeadings,
				{
					behavior: "append",
					properties: {
						className: ["anchor"],
					},
					content: {
						type: "element",
						tagName: "span",
						properties: {
							className: ["anchor-icon"],
							"data-pagefind-ignore": true,
						},
						children: [{ type: "text", value: "#" }],
					},
				},
			],
		],
	},
	vite: {
		plugins: [tailwindcss()],
		build: {
			// 静态资源处理优化，防止小图片转 base64 导致 HTML 体积过大（可选，根据需要调整）
			assetsInlineLimit: 4096,

			rollupOptions: {
				onwarn(warning, warn) {
					if (
						warning.message.includes(
							"is dynamically imported by",
						) &&
						warning.message.includes(
							"but also statically imported by",
						)
					) {
						return;
					}
					warn(warning);
				},
			},
		},
	},
});
