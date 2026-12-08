export {};

import type { SiteConfig } from "./types/config";
import type { panelManager } from "./components/modules/shell-panels/panel-manager";
import type { onPageLifecycle } from "./utils/page-lifecycle";

type SwupHookName =
	| "animation:out:start"
	| "animation:in:start"
	| "content:replace"
	| "history:popstate"
	| "link:click"
	| "page:view"
	| "visit:start"
	| "visit:end";

type RuntimeSiteConfig = {
	toc?: Partial<SiteConfig["toc"]>;
};

interface SwupInstance {
	hooks: {
		on: (
			event: SwupHookName | string,
			callback: (...args: unknown[]) => void,
		) => void;
		off: (
			event: SwupHookName | string,
			callback?: (...args: unknown[]) => void,
		) => void;
	};
	navigate: (url: string, options?: { history?: boolean }) => void;
	preload?: (url: string) => void;
}

declare global {
	interface HTMLElementTagNameMap {
		"table-of-contents": HTMLElement & {
			init?: () => void;
			refreshRuntimeHeadings?: (root?: Element) => void;
			regenerateTOC?: (retryCount?: number, root?: Element) => void;
		};
	}

	interface Window {
		// Define swup type directly since @swup/astro doesn't export AstroIntegration
		swup: SwupInstance;
		pagefind?: PagefindInstance;
		__pagefindLoadPromise?: Promise<PagefindInstance>;

		CryptoJS?: {
			AES: {
				decrypt: (
					content: string,
					password: string,
				) => {
					toString: (encoder: unknown) => string;
				};
			};
			enc: {
				Utf8: unknown;
			};
		};
		Fancybox?: {
			bind?: (selector: string, options: Record<string, unknown>) => void;
			unbind?: (selector: string) => void;
		};
		__initFilterTabs?: () => void;
		__refreshFancybox?: () => void | Promise<void>;
		__mermaidRuntimeUrl?: string;
		hljs?: {
			highlightElement: (element: Element) => void;
		};
		mobileTOCInit?: (runtimeRoot?: Element) => void;
		renderMermaidDiagrams?: () => void | Promise<void>;
		themeOptimizer?: {
			hideCodeBlocksDuringTransition: boolean;
		};
		CodeBlockCollapser?: unknown;
		codeBlockCollapser?: unknown;
		initSemifullScrollDetection?: () => void;
		applyWallpaperMode?: () => void;
		onPageLifecycle?: typeof onPageLifecycle;
		sakuraInitialized?: boolean;
		semifullScrollHandler?: EventListener;
		panelManager?: typeof panelManager;
		umamiStats?: {
			getSiteStats: () => Promise<{
				pageviews?: number;
				visits?: number;
				visitors?: number;
			}>;
			getPageStats: (path: string) => Promise<{
				pageviews?: number;
				visits?: number;
				visitors?: number;
			}>;
			clearCache: () => void;
		};
		siteConfig: RuntimeSiteConfig;
	}
}

export interface PagefindInstance {
	search: (query: string) => Promise<{
		results: Array<{
			data: () => Promise<SearchResult>;
		}>;
	}>;
	options?: (options: { excerptLength?: number }) => Promise<void> | void;
}

export interface SearchResult {
	url: string;
	meta: {
		title: string;
	};
	excerpt: string;
	content?: string;
	word_count?: number;
	filters?: Record<string, unknown>;
	anchors?: Array<{
		element: string;
		id: string;
		text: string;
		location: number;
	}>;
	weighted_locations?: Array<{
		weight: number;
		balanced_score: number;
		location: number;
	}>;
	locations?: number[];
	raw_content?: string;
	raw_url?: string;
	sub_results?: SearchResult[];
}

export { SearchResult };
