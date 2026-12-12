import { expect, test } from "@playwright/test";
import type { DesktopTocViewState } from "../../../src/components/post-toc/toc-desktop-state";
import { resolveTocTransitionPlan } from "../../../src/components/post-toc/toc-transition-plan";
import { E2E_POSTS } from "../../support/content-fixtures";
import { gotoPage } from "../../support/navigation";

test("desktop TOC root boundary switches rebind highlight in place", () => {
	const childState: DesktopTocViewState = {
		mode: "normal",
		activeIndex: 2,
		activeRootIndex: 1,
		highlightIndex: 2,
		expandedRootIndex: 1,
		transitionType: "same-node",
		scrollDirection: "down",
		rootsOnlyReason: null,
		scrollAnchor: "active",
	};
	const branchSwitchState: DesktopTocViewState = {
		mode: "normal",
		activeIndex: 6,
		activeRootIndex: 5,
		highlightIndex: 6,
		expandedRootIndex: 5,
		transitionType: "root-switch",
		scrollDirection: "up",
		rootsOnlyReason: null,
		scrollAnchor: "bottom",
	};
	const childToRootState: DesktopTocViewState = {
		...childState,
		activeIndex: 1,
		highlightIndex: 1,
		transitionType: "same-node",
		scrollDirection: "up",
	};
	const rootToChildState: DesktopTocViewState = {
		...childState,
		scrollDirection: "down",
	};

	const branchSwitchPlan = resolveTocTransitionPlan(
		childState,
		branchSwitchState,
	);
	const childToRootPlan = resolveTocTransitionPlan(
		childState,
		childToRootState,
	);
	const rootToChildPlan = resolveTocTransitionPlan(
		childToRootState,
		rootToChildState,
	);

	expect(branchSwitchPlan.slotAction).toBe("switch");
	expect(branchSwitchPlan.highlightMode).toBe("fade-in-place");
	expect(branchSwitchPlan.deferHighlightUntilSlotSettled).toBe(false);
	expect(branchSwitchPlan.deferIndicatorUntilSlotSettled).toBe(true);
	expect(childToRootPlan.slotAction).toBe("none");
	expect(childToRootPlan.highlightMode).toBe("fade-in-place");
	expect(childToRootPlan.deferHighlightUntilSlotSettled).toBe(false);
	expect(childToRootPlan.deferIndicatorUntilSlotSettled).toBe(false);
	expect(rootToChildPlan.slotAction).toBe("none");
	expect(rootToChildPlan.highlightMode).toBe("move");
	expect(rootToChildPlan.deferHighlightUntilSlotSettled).toBe(false);
	expect(rootToChildPlan.deferIndicatorUntilSlotSettled).toBe(false);
});

test("post detail components render through the thin route", async ({
	page,
}) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await gotoPage(page, E2E_POSTS.writing.path);

	await expect(page.locator(".post-detail__shell")).toBeVisible();
	await expect(page.locator(".post-detail__header h1")).toBeVisible();
	const breadcrumb = page.getByRole("navigation", { name: "面包屑" });
	await expect(
		breadcrumb.getByRole("link", { name: "首页" }),
	).toHaveAttribute("href", "/");
	await expect(
		breadcrumb.getByRole("link", { name: "文章" }),
	).toHaveAttribute("href", "/posts/");
	await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText(
		await page.locator(".post-detail__title").innerText(),
	);
	const header = page.locator(".post-detail__header");
	const primary = header.locator(".post-meta__primary");
	const tags = header.getByRole("list", { name: "文章标签" });
	await expect(primary.locator("time").first()).toHaveAttribute(
		"datetime",
		/\d{4}-\d{2}-\d{2}/,
	);
	await expect(primary.locator(".post-meta__category")).toHaveAttribute(
		"href",
		/\/categories\//,
	);
	await expect(tags.locator("a").first()).toHaveAttribute("href", /\?tag=/);
	const layout = await header.evaluate((node) => {
		const rects = [
			...node.querySelectorAll(
				"nav, h1, .post-meta__primary, .post-meta__tags",
			),
		].map((item) => item.getBoundingClientRect());
		return (
			rects.every(
				(rect, index) =>
					index === 0 || rect.top >= rects[index - 1].bottom,
			) && node.scrollWidth <= node.clientWidth
		);
	});
	expect(layout).toBe(true);
	await expect(page.locator(".post-detail__content")).toBeVisible();
	await expect(page.locator(".post-detail__navigation")).toBeVisible();
	await expect(page.locator("#post-container")).toHaveCount(1);
	await expect(
		page.locator(
			"#post-cover.onload-animation, #share-component.onload-animation, .license-container.onload-animation",
		),
	).toHaveCount(0);

	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.reload();
	expect(errors).toEqual([]);
});

test("article stats refresh once per freshness window and survive Swup restoration", async ({
	page,
}) => {
	await page.route("**/js/umami-share.js", (route) =>
		route.fulfill({
			status: 200,
			contentType: "text/javascript",
			body: "",
		}),
	);
	await page.addInitScript(() => {
		const trackedWindow = window as unknown as Window & {
			__umamiCalls: string[];
			__failStats: boolean;
		};
		trackedWindow.__umamiCalls = [];
		trackedWindow.__failStats = false;
		window.umamiStats = {
			getSiteStats: async () => ({
				pageviews: 0,
				visitors: 0,
				visits: 0,
			}),
			getPageStats: async (path: string) => {
				trackedWindow.__umamiCalls.push(path);
				if (trackedWindow.__failStats)
					throw new Error("Umami unavailable");
				return { pageviews: 321, visitors: 123, visits: 234 };
			},
			clearCache: () => {},
		};
	});
	await gotoPage(page, E2E_POSTS.writing.path);
	const stats = page.locator(".umami-page-views");
	await expect(stats.locator(".page-views-display")).toContainText("321");
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(
						window as unknown as Window & {
							__umamiCalls: string[];
						}
					).__umamiCalls.length,
			),
		)
		.toBe(1);

	await page
		.getByRole("navigation", { name: "面包屑" })
		.getByRole("link", { name: "首页" })
		.click();
	await expect(page).toHaveURL("/");
	await page.goBack();
	await expect(page).toHaveURL(new RegExp(`${E2E_POSTS.writing.path}$`));
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(
						window as unknown as Window & {
							__umamiCalls: string[];
						}
					).__umamiCalls.length,
			),
		)
		.toBe(1);

	await page.evaluate(() => {
		const trackedWindow = window as unknown as Window & { __now: number };
		const originalNow = Date.now.bind(Date);
		trackedWindow.__now = originalNow();
		Date.now = () => trackedWindow.__now;
	});
	await page.evaluate(() => {
		const trackedWindow = window as unknown as Window & { __now: number };
		trackedWindow.__now += 10 * 60 * 1000 + 1;
		(window as unknown as Window & { __failStats: boolean }).__failStats =
			true;
	});
	await page
		.getByRole("navigation", { name: "面包屑" })
		.getByRole("link", { name: "首页" })
		.click();
	await expect(page).toHaveURL("/");
	await page.goBack();
	await expect(page).toHaveURL(new RegExp(`${E2E_POSTS.writing.path}$`));
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(
						window as unknown as Window & {
							__umamiCalls: string[];
						}
					).__umamiCalls.length,
			),
		)
		.toBe(2);
	await expect(
		page.locator(".umami-page-views .page-views-display"),
	).toContainText("321");
});

test("article stats survive reloads and roll only changed numbers", async ({
	page,
}) => {
	await page.route("**/js/umami-share.js", (route) =>
		route.fulfill({
			status: 200,
			contentType: "text/javascript",
			body: "",
		}),
	);
	await page.addInitScript(() => {
		const trackedWindow = window as unknown as Window & {
			__umamiCalls: string[];
			__resolveStats: ((stats: {
				pageviews: number;
				visitors: number;
				visits: number;
			}) => void)[];
		};
		trackedWindow.__umamiCalls = [];
		trackedWindow.__resolveStats = [];
		window.umamiStats = {
			getSiteStats: async () => ({
				pageviews: 0,
				visitors: 0,
				visits: 0,
			}),
			getPageStats: (path: string) => {
				trackedWindow.__umamiCalls.push(path);
				return new Promise((resolve) => {
					trackedWindow.__resolveStats.push(resolve);
				});
			},
			clearCache: () => {},
		};
	});

	const initialResponse = await page.request.get(E2E_POSTS.writing.path);
	expect(initialResponse.ok()).toBe(true);
	expect(await initialResponse.text()).toContain("统计加载中...");
	await page.addInitScript(() => {
		if (!sessionStorage.getItem("__postStatsCacheCleared")) {
			localStorage.removeItem(
				"snow-rests:post-stats:v1:/posts/fixture-markdown-writing/",
			);
			sessionStorage.setItem("__postStatsCacheCleared", "true");
		}
	});
	await page.goto(E2E_POSTS.writing.path, {
		waitUntil: "domcontentloaded",
	});
	const display = page.locator(".umami-page-views .page-views-display");
	await expect(display).toContainText("统计加载中...");
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(window as unknown as Window & { __umamiCalls: string[] })
						.__umamiCalls.length,
			),
		)
		.toBe(1);
	await expect(display).toContainText("统计加载中...");
	await page.evaluate(() => {
		const trackedWindow = window as unknown as Window & {
			__resolveStats: ((stats: {
				pageviews: number;
				visitors: number;
				visits: number;
			}) => void)[];
		};
		trackedWindow.__resolveStats[0]?.({
			pageviews: 321,
			visitors: 123,
			visits: 234,
		});
	});
	await expect(display).toHaveText("浏览量 321 · 访客数 123 · 访问次数 234");
	await expect(page.locator(".post-stats__number-roll")).toHaveCount(0);

	await page.reload();
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(window as unknown as Window & { __umamiCalls: string[] })
						.__umamiCalls.length,
			),
		)
		.toBe(1);
	await expect(display).toHaveText("浏览量 321 · 访客数 123 · 访问次数 234");

	await page.evaluate(() => {
		const trackedWindow = window as unknown as Window & {
			__statsRolls: string[];
		};
		trackedWindow.__statsRolls = [];
		document.addEventListener(
			"animationstart",
			(event) => {
				const target = event.target as Element;
				if (target.classList.contains("post-stats__number-roll")) {
					trackedWindow.__statsRolls.push(
						`in:${target.textContent?.trim() ?? ""}`,
					);
				} else if (
					target.classList.contains("post-stats__number-exit")
				) {
					trackedWindow.__statsRolls.push(
						`out:${target.textContent?.trim() ?? ""}`,
					);
				}
			},
			true,
		);
	});
	await page.evaluate(() => {
		const trackedWindow = window as unknown as Window & {
			__resolveStats: ((stats: {
				pageviews: number;
				visitors: number;
				visits: number;
			}) => void)[];
		};
		trackedWindow.__resolveStats[0]?.({
			pageviews: 654,
			visitors: 123,
			visits: 234,
		});
	});
	await expect(display).toHaveText("浏览量 654 · 访客数 123 · 访问次数 234");
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(window as unknown as Window & { __statsRolls: string[] })
						.__statsRolls.length,
			),
		)
		.toBe(2);
	expect(
		await page.evaluate(() =>
			(
				window as unknown as Window & {
					__statsRolls: string[];
				}
			).__statsRolls.sort(),
		),
	).toEqual(["in:654", "out:321"]);
	const numberWindows = display.locator(".post-stats__number-window");
	await expect(
		numberWindows.nth(1).locator(".post-stats__number-roll"),
	).toHaveCount(0);
	await expect(
		numberWindows.nth(2).locator(".post-stats__number-roll"),
	).toHaveCount(0);
	await expect(
		numberWindows.nth(0).locator(".post-stats__number-exit"),
	).toHaveCount(0);
	await expect(
		page.locator(".page-views-display > .post-stats__updated"),
	).toHaveCount(0);
});

test("article stats show loading fallback before the first request fails", async ({
	page,
}) => {
	await page.route("**/js/umami-share.js", (route) =>
		route.fulfill({
			status: 200,
			contentType: "text/javascript",
			body: "",
		}),
	);
	await page.addInitScript(() => {
		const trackedWindow = window as unknown as Window & {
			__rejectStats?: (error: Error) => void;
		};
		window.umamiStats = {
			getSiteStats: async () => ({
				pageviews: 0,
				visitors: 0,
				visits: 0,
			}),
			getPageStats: () =>
				new Promise((_resolve, reject) => {
					trackedWindow.__rejectStats = reject;
				}),
			clearCache: () => {},
		};
	});

	const initialResponse = await page.request.get(E2E_POSTS.writing.path);
	expect(initialResponse.ok()).toBe(true);
	expect(await initialResponse.text()).toContain("统计加载中...");
	await page.goto(E2E_POSTS.writing.path, {
		waitUntil: "domcontentloaded",
	});
	const display = page.locator(".umami-page-views .page-views-display");
	await expect(display).toContainText("统计加载中...");
	await page.waitForFunction(
		() =>
			typeof (
				window as unknown as Window & {
					__rejectStats?: (error: Error) => void;
				}
			).__rejectStats === "function",
	);
	await page.evaluate(() => {
		(
			window as unknown as Window & {
				__rejectStats?: (error: Error) => void;
			}
		).__rejectStats?.(new Error("Umami unavailable"));
	});
	await expect(display).toHaveText("统计不可用");
});

test("article stats ignore a delayed response from the previous Swup route", async ({
	page,
}) => {
	await page.route("**/js/umami-share.js", (route) =>
		route.fulfill({
			status: 200,
			contentType: "text/javascript",
			body: "",
		}),
	);
	await page.addInitScript(() => {
		const trackedWindow = window as unknown as Window & {
			__umamiCalls: string[];
			__resolveStats: Record<
				string,
				((stats: {
					pageviews: number;
					visitors: number;
					visits: number;
				}) => void)[]
			>;
		};
		trackedWindow.__umamiCalls = [];
		trackedWindow.__resolveStats = {};
		window.umamiStats = {
			getSiteStats: async () => ({
				pageviews: 0,
				visitors: 0,
				visits: 0,
			}),
			getPageStats: (path: string) => {
				trackedWindow.__umamiCalls.push(path);
				return new Promise((resolve) => {
					(trackedWindow.__resolveStats[path] ??= []).push(resolve);
				});
			},
			clearCache: () => {},
		};
	});

	await gotoPage(page, "/posts/fixture-site-feature-guide/");
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(window as unknown as Window & { __umamiCalls: string[] })
						.__umamiCalls.length,
			),
		)
		.toBe(1);
	const stats = page.locator(".umami-page-views .page-views-display");
	await expect(stats).toContainText("统计加载中...");
	await page
		.locator(`.post-content a[href="${E2E_POSTS.writing.path}"]`)
		.click();
	await expect(page).toHaveURL(new RegExp(`${E2E_POSTS.writing.path}$`));
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(window as unknown as Window & { __umamiCalls: string[] })
						.__umamiCalls.length,
			),
		)
		.toBe(2);
	await expect(stats).toContainText("统计加载中...");

	await page.evaluate(() => {
		const resolvers = (
			window as unknown as Window & {
				__resolveStats: Record<
					string,
					((stats: {
						pageviews: number;
						visitors: number;
						visits: number;
					}) => void)[]
				>;
			}
		).__resolveStats;
		resolvers["/posts/fixture-site-feature-guide/"][0]({
			pageviews: 999,
			visitors: 999,
			visits: 999,
		});
		resolvers["/posts/fixture-markdown-writing/"][0]({
			pageviews: 654,
			visitors: 123,
			visits: 234,
		});
	});
	await expect(stats).toContainText("654");
	await expect(stats).not.toContainText("999");
	await page.goBack();
	await expect(page).toHaveURL(/\/posts\/fixture-site-feature-guide\/$/);
	await page
		.locator(`.post-content a[href="${E2E_POSTS.writing.path}"]`)
		.click();
	await expect(page).toHaveURL(new RegExp(`${E2E_POSTS.writing.path}$`));
	await expect(stats).toContainText("654");
});

test("post detail exposes one canonical route", async ({ page, request }) => {
	const response = await gotoPage(page, E2E_POSTS.encrypted.path);

	expect(response?.ok()).toBe(true);
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
		"href",
		E2E_POSTS.encrypted.canonicalUrl,
	);
	await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
		"content",
		E2E_POSTS.encrypted.canonicalUrl,
	);

	const legacyResponse = await request.get(E2E_POSTS.encrypted.legacyPath);
	expect(legacyResponse.status()).toBe(404);
});

test("post content shares markdown styles and copy behavior", async ({
	page,
}) => {
	await gotoPage(page, E2E_POSTS.writing.path);

	const content = page.locator(".post-content");
	await expect(content).toBeVisible();
	await expect(content.locator(".expressive-code").first()).toBeVisible();

	const copyButton = content.locator(".copy-btn").first();
	await expect(copyButton).toBeVisible();
	await copyButton.click();
	await expect(copyButton).toHaveClass(/success/);
});

test("post detail headings avoid balanced wrapping for Chinese titles", async ({
	page,
}) => {
	await gotoPage(page, E2E_POSTS.writing.path);

	const wrapping = await page.evaluate(() => {
		const title = document.querySelector<HTMLElement>(
			".post-detail__title",
		);
		const markdownHeading = document.querySelector<HTMLElement>(
			".markdown-content h2",
		);

		if (!title || !markdownHeading) {
			throw new Error("Missing post detail headings");
		}

		const titleStyle = getComputedStyle(title);
		const markdownHeadingStyle = getComputedStyle(markdownHeading);

		return {
			titleTextWrap: titleStyle.getPropertyValue("text-wrap"),
			titleOverflowWrap: titleStyle.overflowWrap,
			titleWordBreak: titleStyle.wordBreak,
			markdownTextWrap:
				markdownHeadingStyle.getPropertyValue("text-wrap"),
			markdownOverflowWrap: markdownHeadingStyle.overflowWrap,
			markdownWordBreak: markdownHeadingStyle.wordBreak,
		};
	});

	expect(wrapping.titleTextWrap).not.toBe("balance");
	expect(wrapping.markdownTextWrap).not.toBe("balance");
	expect(wrapping.titleOverflowWrap).toBe("break-word");
	expect(wrapping.markdownOverflowWrap).toBe("break-word");
	expect(["normal", "auto-phrase"]).toContain(wrapping.titleWordBreak);
	expect(["normal", "auto-phrase"]).toContain(wrapping.markdownWordBreak);
});

test("Mermaid diagrams keep page wheel scrolling separate from explicit zoom", async ({
	page,
}) => {
	const mermaidPostPath = "/posts/fixture-markdown-mermaid/";
	const mermaidRuntimeRequests: string[] = [];

	page.on("request", (request) => {
		const url = request.url();
		if (/mermaid|jsdelivr|unpkg/.test(url)) {
			mermaidRuntimeRequests.push(url);
		}
	});

	await gotoPage(page, mermaidPostPath);
	const diagram = page.locator(".mermaid").first();
	const wrapper = diagram.locator(".mermaid-zoom-wrapper");
	const svg = wrapper.locator("svg");
	await expect(svg).toBeVisible();
	await expect(svg.locator("title")).toHaveText("Markdown 文章构建流程");
	await expect(svg.locator("desc")).toHaveText(
		"展示 Markdown 文章从编写、Frontmatter 校验到生成文章页、分类页和标签页的流程。",
	);
	await expect(svg).not.toHaveCSS("min-height", "300px");
	await expect(diagram).toHaveAttribute("data-mermaid-state", "rendered");
	const mermaidWrapper = diagram.locator(
		"xpath=ancestor::div[contains(@class, 'mermaid-wrapper')]",
	);
	const controls = mermaidWrapper.locator(".mermaid-zoom-controls");
	await expect(controls).toHaveAttribute("role", "toolbar");
	await expect(controls).toHaveAttribute("aria-label", "图表缩放操作");
	await expect(controls.locator("button")).toHaveCount(4);
	const themeButtonColors = await controls
		.locator('[data-action="zoom-in"]')
		.evaluate((button) => {
			const root = document.documentElement;
			const transition = button.style.transition;
			button.style.transition = "none";
			const colors = () => ({
				accent: getComputedStyle(root)
					.getPropertyValue("--accent")
					.trim(),
				background: getComputedStyle(button).backgroundColor,
				surfaceTint: (() => {
					const probe = document.createElement("span");
					probe.style.backgroundColor =
						"color-mix(in srgb, var(--surface-card) 92%, var(--accent) 8%)";
					document.body.appendChild(probe);
					const color = getComputedStyle(probe).backgroundColor;
					probe.remove();
					return color;
				})(),
				color: getComputedStyle(button).color,
			});
			const light = colors();
			root.classList.add("dark");
			const dark = colors();
			root.classList.remove("dark");
			button.style.transition = transition;
			return { light, dark };
		});
	expect(themeButtonColors.light.color).toBe(themeButtonColors.light.accent);
	expect(themeButtonColors.dark.color).toBe(themeButtonColors.dark.accent);
	expect(themeButtonColors.light.background).toBe(
		themeButtonColors.light.surfaceTint,
	);
	expect(themeButtonColors.dark.background).toBe(
		themeButtonColors.dark.surfaceTint,
	);
	await expect(diagram).toHaveAttribute(
		"data-mermaid-theme",
		/^(default|dark)$/,
	);

	const wrapperIds = await page
		.locator(".mermaid-wrapper")
		.evaluateAll((elements) => elements.map((element) => element.id));
	expect(wrapperIds).toEqual([
		"mermaid-diagram-0",
		"mermaid-diagram-1",
		"mermaid-diagram-2",
		"mermaid-diagram-3",
	]);

	const injectedRenderScriptCount = await page
		.locator("script")
		.evaluateAll(
			(scripts) =>
				scripts.filter((script) =>
					script.textContent?.includes("window.__mermaidRuntimeUrl"),
				).length,
		);
	expect(injectedRenderScriptCount).toBe(1);

	const sizing = await diagram.evaluate((element) => {
		const styles = getComputedStyle(element);
		return {
			availableWidth: element.clientWidth,
			naturalWidth: styles
				.getPropertyValue("--mermaid-natural-width")
				.trim(),
			aspectRatio: styles
				.getPropertyValue("--mermaid-aspect-ratio")
				.trim(),
		};
	});
	expect(sizing.naturalWidth).toMatch(/^\d+(\.\d+)?px$/);
	expect(sizing.aspectRatio).toMatch(/^\d+(\.\d+)? \/ \d+(\.\d+)?$/);
	const renderedSvgBox = await svg.boundingBox();
	if (!renderedSvgBox) throw new Error("Missing rendered Mermaid SVG bounds");
	expect(renderedSvgBox.width).toBeGreaterThan(320);
	expect(renderedSvgBox.width).toBeCloseTo(
		Math.min(sizing.availableWidth, Number.parseFloat(sizing.naturalWidth)),
		0,
	);
	const desktopLayout = await mermaidWrapper.evaluate((element) => {
		const wrapperBounds = element.getBoundingClientRect();
		const controlsBounds = element
			.querySelector(".mermaid-zoom-controls")!
			.getBoundingClientRect();
		const svgBounds = element
			.querySelector(".mermaid svg")!
			.getBoundingClientRect();
		const buttonRadius = Number.parseFloat(
			getComputedStyle(element.querySelector(".mermaid-zoom-button")!)
				.borderTopLeftRadius,
		);
		return {
			topOffset: controlsBounds.top - wrapperBounds.top,
			rightOffset: wrapperBounds.right - controlsBounds.right,
			controlsHeight: controlsBounds.height,
			svgGap: svgBounds.top - controlsBounds.bottom,
			buttonRadius,
		};
	});
	expect(desktopLayout.topOffset).toBeCloseTo(0, 0);
	expect(desktopLayout.rightOffset).toBeCloseTo(8, 0);
	expect(desktopLayout.controlsHeight).toBeLessThanOrEqual(42);
	expect(desktopLayout.svgGap).toBeGreaterThanOrEqual(2);
	expect(desktopLayout.buttonRadius).toBeCloseTo(8, 0);
	expect(mermaidRuntimeRequests).toEqual(
		expect.arrayContaining([
			expect.stringMatching(
				/^http:\/\/127\.0\.0\.1:\d+\/assets\/js\/mermaid-11\.17\.2\.min\.js$/,
			),
		]),
	);
	expect(mermaidRuntimeRequests).not.toEqual(
		expect.arrayContaining([
			expect.stringContaining("cdn.jsdelivr.net"),
			expect.stringContaining("unpkg.com"),
		]),
	);

	const mermaidSecurityLevel = await page.evaluate(() => {
		const runtimeWindow = window as typeof window & {
			mermaid?: {
				mermaidAPI?: {
					getConfig?: () => { securityLevel?: string };
				};
			};
		};
		return runtimeWindow.mermaid?.mermaidAPI?.getConfig?.().securityLevel;
	});
	expect(mermaidSecurityLevel).toBe("strict");

	const beforeManualRender = await page.evaluate(() => {
		const element = document.querySelector(
			".mermaid[data-mermaid-code]",
		) as HTMLElement | null;
		const svgElement = element?.querySelector("svg");

		return {
			state: element?.dataset.mermaidState,
			svgId: svgElement?.id,
			controlCount:
				element
					?.closest(".mermaid-wrapper")
					?.querySelectorAll(".mermaid-zoom-controls").length ?? 0,
		};
	});
	await page.evaluate(async () => {
		const runtimeWindow = window as typeof window & {
			renderMermaidDiagrams?: () => Promise<void>;
		};
		await runtimeWindow.renderMermaidDiagrams?.();
	});
	await page.waitForTimeout(300);
	const afterManualRender = await page.evaluate(() => {
		const element = document.querySelector(
			".mermaid[data-mermaid-code]",
		) as HTMLElement | null;
		const svgElement = element?.querySelector("svg");

		return {
			state: element?.dataset.mermaidState,
			svgId: svgElement?.id,
			controlCount:
				element
					?.closest(".mermaid-wrapper")
					?.querySelectorAll(".mermaid-zoom-controls").length ?? 0,
		};
	});
	expect(afterManualRender).toEqual(beforeManualRender);

	const beforePlainWheel = await page.evaluate(() => ({
		transform: (
			document.querySelector(".mermaid-zoom-wrapper") as HTMLElement
		).style.transform,
	}));
	const plainWheelAllowed = await wrapper.evaluate((element) =>
		element.dispatchEvent(
			new WheelEvent("wheel", {
				bubbles: true,
				cancelable: true,
				deltaY: 260,
			}),
		),
	);
	const afterPlainWheel = await page.evaluate(() => ({
		transform: (
			document.querySelector(".mermaid-zoom-wrapper") as HTMLElement
		).style.transform,
	}));
	expect(plainWheelAllowed).toBe(true);
	expect(afterPlainWheel.transform).toBe(beforePlainWheel.transform);

	const altWheelAllowed = await wrapper.evaluate((element) =>
		element.dispatchEvent(
			new WheelEvent("wheel", {
				altKey: true,
				bubbles: true,
				cancelable: true,
				clientX: 120,
				clientY: 60,
				deltaY: -160,
			}),
		),
	);
	const afterAltWheel = await page.evaluate(() => ({
		transform: (
			document.querySelector(".mermaid-zoom-wrapper") as HTMLElement
		).style.transform,
	}));
	expect(altWheelAllowed).toBe(false);
	expect(afterAltWheel.transform).not.toBe(afterPlainWheel.transform);

	await controls.locator('[data-action="reset"]').click();
	await wrapper.scrollIntoViewIfNeeded();
	const pageCanvasBounds = await wrapper.boundingBox();
	if (!pageCanvasBounds) throw new Error("Missing Mermaid canvas bounds");
	await page.mouse.move(
		pageCanvasBounds.x + pageCanvasBounds.width / 2,
		pageCanvasBounds.y + pageCanvasBounds.height / 2,
	);
	await page.mouse.down();
	await expect(wrapper).toHaveClass(/is-panning/);
	await page.mouse.move(
		pageCanvasBounds.x + pageCanvasBounds.width / 2 + 36,
		pageCanvasBounds.y + pageCanvasBounds.height / 2 + 24,
	);
	await page.mouse.up();
	await expect(wrapper).not.toHaveClass(/is-panning/);
	const afterCanvasDrag = await wrapper.evaluate(
		(element) => element.style.transform,
	);
	expect(afterCanvasDrag).toContain("translate(36px, 24px)");
	await controls.locator('[data-action="reset"]').click();
	await wrapper.evaluate((element) =>
		element.dispatchEvent(
			new WheelEvent("wheel", {
				altKey: true,
				bubbles: true,
				cancelable: true,
				deltaY: -2,
			}),
		),
	);
	const smallWheelScale = await wrapper.evaluate((element) =>
		Number.parseFloat(
			element.style.transform.match(/scale\(([^)]+)\)/)![1],
		),
	);
	expect(smallWheelScale).toBeGreaterThan(1);
	expect(smallWheelScale).toBeLessThan(1.01);
	await controls.locator('[data-action="reset"]').click();
	await wrapper.evaluate((element) =>
		element.dispatchEvent(
			new WheelEvent("wheel", {
				altKey: true,
				bubbles: true,
				cancelable: true,
				deltaY: -120,
			}),
		),
	);
	const largerWheelScale = await wrapper.evaluate((element) =>
		Number.parseFloat(
			element.style.transform.match(/scale\(([^)]+)\)/)![1],
		),
	);
	expect(largerWheelScale).toBeGreaterThan(smallWheelScale);
	expect(largerWheelScale).toBeLessThan(1.1);

	await controls.locator('[data-action="reset"]').click();
	await expect(wrapper).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
	const fullscreenButton = controls.locator('[data-action="fullscreen"]');
	await fullscreenButton.click();
	const fullscreenDialog = page.getByRole("dialog", {
		name: "全屏 Mermaid 图表",
	});
	await expect(fullscreenDialog).toBeVisible();
	await expect(
		fullscreenDialog.getByRole("button", { name: "关闭全屏图表" }),
	).toBeFocused();
	const fullscreenControls = fullscreenDialog.locator(
		".mermaid-zoom-controls",
	);
	await expect(fullscreenControls.locator("button")).toHaveCount(4);
	const closeButtonLayout = await fullscreenControls.evaluate((element) => {
		const buttons = Array.from(element.querySelectorAll("button"));
		const closeButton = buttons.at(-1)!;
		const previousButton = buttons.at(-2)!;
		return {
			closeButtonIsLast: closeButton.dataset.action === "close",
			closeButtonIsRightmost:
				closeButton.getBoundingClientRect().left >
				previousButton.getBoundingClientRect().right,
		};
	});
	expect(closeButtonLayout.closeButtonIsLast).toBe(true);
	expect(closeButtonLayout.closeButtonIsRightmost).toBe(true);
	const fullscreenViewport = fullscreenDialog.locator(
		".mermaid-fullscreen-viewport",
	);
	const fullscreenWrapper = fullscreenDialog.locator(".mermaid-zoom-wrapper");
	await expect(fullscreenViewport).toHaveCSS("overflow", "hidden");
	const viewportFrame = await fullscreenDialog.evaluate((dialog) => {
		const stage = dialog.querySelector(".mermaid-fullscreen-stage")!;
		const viewport = dialog.querySelector(".mermaid-fullscreen-viewport")!;
		const stageBounds = stage.getBoundingClientRect();
		const viewportBounds = viewport.getBoundingClientRect();
		const stageStyle = getComputedStyle(stage);
		const borderTop = Number.parseFloat(stageStyle.borderTopWidth);
		const borderBottom = Number.parseFloat(stageStyle.borderBottomWidth);
		const paddingTop = Number.parseFloat(stageStyle.paddingTop);
		const paddingBottom = Number.parseFloat(stageStyle.paddingBottom);
		return {
			canvasWithinStage:
				viewportBounds.top >=
					stageBounds.top + borderTop + paddingTop &&
				viewportBounds.bottom <=
					stageBounds.bottom - borderBottom - paddingBottom,
			viewportHeight: viewportBounds.height,
		};
	});
	expect(viewportFrame.canvasWithinStage).toBe(true);
	expect(viewportFrame.viewportHeight).toBeGreaterThan(0);
	const fullscreenBeforeWheel = await fullscreenWrapper.evaluate(
		(element) => element.style.transform,
	);
	const fullscreenWheelAllowed = await fullscreenDialog
		.locator(".mermaid-zoom-wrapper")
		.evaluate((element) =>
			element.dispatchEvent(
				new WheelEvent("wheel", {
					bubbles: true,
					cancelable: true,
					deltaY: -160,
					clientX:
						element.getBoundingClientRect().left +
						element.clientWidth / 2,
					clientY:
						element.getBoundingClientRect().top +
						element.clientHeight / 2,
				}),
			),
		);
	expect(fullscreenWheelAllowed).toBe(false);
	await expect(fullscreenWrapper).not.toHaveCSS(
		"transform",
		fullscreenBeforeWheel,
	);
	const fullscreenZoomButton = fullscreenDialog.locator(
		'[data-action="zoom-in"]',
	);
	await fullscreenDialog.locator('[data-action="reset"]').click();
	await fullscreenZoomButton.click();
	const centeredButtonZoom = await fullscreenWrapper.evaluate((element) => {
		const transform = element.style.transform;
		const translate = transform.match(
			/translate\(([-\d.]+)px, ([-\d.]+)px\)/,
		);
		return translate?.slice(1).map(Number) ?? [];
	});
	expect(centeredButtonZoom[0]).toBeLessThan(0);
	expect(centeredButtonZoom[1]).toBeLessThan(0);
	for (let step = 1; step < 8; step += 1) {
		await fullscreenZoomButton.click();
	}
	const fullscreenOverflow = await fullscreenViewport.evaluate((element) => {
		const stage = element.closest(".mermaid-fullscreen-stage")!;
		const viewportBounds = element.getBoundingClientRect();
		const wrapperBounds = element
			.querySelector(".mermaid-zoom-wrapper")!
			.getBoundingClientRect();
		const stageBounds = stage.getBoundingClientRect();
		return {
			overflow: getComputedStyle(element).overflow,
			viewportFitsStage: viewportBounds.bottom < stageBounds.bottom,
			wrapperExceedsCanvas: wrapperBounds.right > viewportBounds.right,
		};
	});
	expect(fullscreenOverflow.overflow).toBe("hidden");
	expect(fullscreenOverflow.viewportFitsStage).toBe(true);
	expect(fullscreenOverflow.wrapperExceedsCanvas).toBe(true);
	const fullscreenCanvasBounds = await fullscreenViewport.boundingBox();
	if (!fullscreenCanvasBounds)
		throw new Error("Missing fullscreen Mermaid canvas bounds");
	const beforeFullscreenDrag = await fullscreenWrapper.evaluate(
		(element) => element.style.transform,
	);
	await page.mouse.move(
		fullscreenCanvasBounds.x + fullscreenCanvasBounds.width / 2,
		fullscreenCanvasBounds.y + fullscreenCanvasBounds.height / 2,
	);
	await page.mouse.down();
	await expect(fullscreenWrapper).toHaveClass(/is-panning/);
	await page.mouse.move(
		fullscreenCanvasBounds.x + fullscreenCanvasBounds.width / 2 + 36,
		fullscreenCanvasBounds.y + fullscreenCanvasBounds.height / 2 + 24,
	);
	await page.mouse.up();
	await expect(fullscreenWrapper).not.toHaveClass(/is-panning/);
	await expect(fullscreenWrapper).not.toHaveCSS(
		"transform",
		beforeFullscreenDrag,
	);
	await page.keyboard.press("Escape");
	await expect(fullscreenDialog).toBeHidden();
	await expect(fullscreenButton).toBeFocused();
	await fullscreenButton.click();
	await expect(fullscreenDialog).toBeVisible();
	await page.evaluate(() => document.documentElement.classList.add("dark"));
	await expect(fullscreenDialog).toBeHidden();
	await page.evaluate(() =>
		document.documentElement.classList.remove("dark"),
	);

	await page.setViewportSize({ width: 390, height: 844 });
	const mobileLayout = await mermaidWrapper.evaluate((element) => {
		const wrapperBounds = element.getBoundingClientRect();
		const diagram = element.querySelector(".mermaid")!;
		const svgBounds = diagram.querySelector("svg")!.getBoundingClientRect();
		const controls = element
			.querySelector(".mermaid-zoom-controls")!
			.getBoundingClientRect();
		return {
			availableWidth: diagram.clientWidth,
			svgWidth: svgBounds.width,
			topOffset: controls.top - wrapperBounds.top,
			rightOffset: wrapperBounds.right - controls.right,
			svgGap: svgBounds.top - controls.bottom,
		};
	});
	expect(mobileLayout.svgWidth).toBeLessThanOrEqual(
		mobileLayout.availableWidth,
	);
	expect(mobileLayout.topOffset).toBeCloseTo(0, 0);
	expect(mobileLayout.rightOffset).toBeCloseTo(8, 0);
	expect(mobileLayout.svgGap).toBeGreaterThanOrEqual(2);
});

test("Mermaid render failures show Chinese fallback and copyable source", async ({
	page,
}) => {
	await gotoPage(page, "/posts/fixture-markdown-mermaid/");
	await expect(page.locator(".mermaid").first()).toHaveAttribute(
		"data-mermaid-state",
		"rendered",
	);
	await page.waitForFunction(
		() =>
			typeof (
				window as typeof window & {
					renderMermaidDiagrams?: unknown;
				}
			).renderMermaidDiagrams === "function",
	);

	const invalidMermaidSource = "graph TD\n    A -->";
	await page.evaluate((source) => {
		const wrapper = document.createElement("div");
		wrapper.className = "mermaid-wrapper";
		wrapper.id = "mermaid-diagram-invalid";

		const diagram = document.createElement("div");
		diagram.className = "mermaid";
		diagram.dataset.mermaidCode = source;
		diagram.dataset.mermaidState = "pending";
		wrapper.appendChild(diagram);

		document.querySelector(".custom-md")?.appendChild(wrapper);
	}, invalidMermaidSource);

	await page.evaluate(() => {
		Object.defineProperty(navigator, "clipboard", {
			configurable: true,
			value: {
				writeText: async (text: string) => {
					(
						window as typeof window & {
							__mermaidCopiedText?: string;
						}
					).__mermaidCopiedText = text;
				},
			},
		});
	});

	await page.evaluate(async () => {
		const runtimeWindow = window as typeof window & {
			renderMermaidDiagrams?: () => Promise<void>;
		};
		await runtimeWindow.renderMermaidDiagrams?.();
	});

	const invalidDiagram = page.locator("#mermaid-diagram-invalid .mermaid");
	await expect(invalidDiagram).toHaveAttribute("data-mermaid-state", "error");
	const fallback = invalidDiagram.locator(".mermaid-error");
	await expect(fallback).toBeVisible();
	await expect(fallback.locator(".mermaid-error__title")).toHaveText(
		"Mermaid 图表渲染失败",
	);
	await expect(fallback).toContainText("请检查图表语法");
	await expect(fallback.locator(".mermaid-error__source code")).toHaveText(
		invalidMermaidSource,
	);

	expect(await fallback.locator("[onclick]").count()).toBe(0);
	const copyButton = fallback.locator("[data-copy-state]");
	await expect(copyButton).toHaveText("复制 Mermaid 源码");
	await copyButton.click();
	await expect(copyButton).toHaveAttribute("data-copy-state", "success");
	await expect(copyButton).toHaveText("已复制");
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(
						window as typeof window & {
							__mermaidCopiedText?: string;
						}
					).__mermaidCopiedText,
			),
		)
		.toBe(invalidMermaidSource);
});

test("post detail flow keeps article blocks on one content rail", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoPage(page, E2E_POSTS.writing.path);

	const railState = await page.evaluate(() => {
		const railSelectors = [
			".post-detail__header",
			"#post-cover",
			".post-detail__content",
			"#share-component",
			"#license-component",
			".post-detail__after-flow-inner > .post-detail__comment-card",
			".post-detail__navigation",
		];
		const readRects = (selectors: string[]) =>
			selectors
				.map((selector) => {
					const element = document.querySelector(selector);
					if (!element) return null;
					const rect = element.getBoundingClientRect();
					return {
						selector,
						x: Math.round(rect.x),
						width: Math.round(rect.width),
					};
				})
				.filter((rect): rect is NonNullable<typeof rect> =>
					Boolean(rect),
				);
		const railRects = readRects(railSelectors);

		const article = document
			.querySelector(".post-detail__article")
			?.getBoundingClientRect();
		const afterFlow = document
			.querySelector(".post-detail__after-flow")
			?.getBoundingClientRect();
		const afterFlowInner = document
			.querySelector(".post-detail__after-flow-inner")
			?.getBoundingClientRect();
		const navigationCard = document.querySelector(
			".post-detail__navigation-card",
		);
		const navigationCardStyle = navigationCard
			? getComputedStyle(navigationCard)
			: null;

		return {
			railRects,
			articleX: article ? Math.round(article.x) : null,
			articleWidth: article ? Math.round(article.width) : null,
			afterFlowX: afterFlow ? Math.round(afterFlow.x) : null,
			afterFlowWidth: afterFlow ? Math.round(afterFlow.width) : null,
			afterFlowInnerX: afterFlowInner
				? Math.round(afterFlowInner.x)
				: null,
			afterFlowInnerWidth: afterFlowInner
				? Math.round(afterFlowInner.width)
				: null,
			navigationCardBorderWidth: navigationCardStyle
				? Number.parseFloat(navigationCardStyle.borderTopWidth)
				: 0,
			navigationCardBackground:
				navigationCardStyle?.backgroundColor ?? "",
			overflow: document.documentElement.scrollWidth - window.innerWidth,
		};
	});

	expect(railState.railRects.length).toBeGreaterThanOrEqual(4);
	const [firstRailRect] = railState.railRects;
	for (const rect of railState.railRects) {
		expect(rect.x, rect.selector).toBe(firstRailRect.x);
		expect(rect.width, rect.selector).toBe(firstRailRect.width);
	}
	expect(railState.afterFlowX).toBe(railState.articleX);
	expect(railState.afterFlowWidth).toBe(railState.articleWidth);
	expect(railState.afterFlowInnerX).toBe(firstRailRect.x);
	expect(railState.afterFlowInnerWidth).toBe(firstRailRect.width);
	expect(railState.navigationCardBorderWidth).toBeGreaterThan(0);
	expect(railState.navigationCardBackground).not.toBe("rgba(0, 0, 0, 0)");
	expect(railState.overflow).toBeLessThanOrEqual(0);
});

test("post prose uses the 16px reading font and shares the full rail with code", async ({
	page,
}) => {
	for (const width of [320, 390, 1440]) {
		await page.setViewportSize({ width, height: 900 });
		await gotoPage(page, E2E_POSTS.writing.path);

		const typography = await page
			.locator(".post-detail__content")
			.evaluate(async (content) => {
				await document.fonts.ready;
				const paragraph = content.querySelector("section > p")!;
				const heading = content.querySelector("h2")!;
				const code = content
					.querySelector(".expressive-code")!
					.getBoundingClientRect();
				const prose = paragraph.getBoundingClientRect();
				const headingRect = heading.getBoundingClientRect();
				const rail = content.getBoundingClientRect();
				const shell = content
					.closest(".post-detail__shell")!
					.getBoundingClientRect();
				const style = getComputedStyle(paragraph);
				return {
					fontFamily: style.fontFamily,
					fontSize: style.fontSize,
					lineHeight: Number.parseFloat(style.lineHeight),
					headingSize: getComputedStyle(heading).fontSize,
					headingWeight: getComputedStyle(heading).fontWeight,
					headingStart: headingRect.left,
					headingWidth: headingRect.width,
					readingFontLoaded: [...document.fonts].some(
						(font) =>
							font.family.includes("Noto Sans SC") &&
							font.weight === "400 700" &&
							font.status === "loaded",
					),
					proseStart: prose.left,
					proseWidth: prose.width,
					codeStart: code.left,
					codeWidth: code.width,
					railStart: rail.left,
					railEnd: rail.right,
					railWidth: rail.width,
					shellEnd: shell.right,
				};
			});

		expect(typography.fontFamily).toContain("Noto Sans SC");
		expect(typography.readingFontLoaded).toBe(true);
		expect(typography.fontSize).toBe("16px");
		expect(typography.lineHeight).toBeCloseTo(29.6);
		expect(typography.headingSize).toBe("24px");
		expect(typography.headingWeight).toBe("700");
		expect(typography.headingStart).toBeCloseTo(typography.railStart);
		expect(typography.headingWidth).toBeCloseTo(typography.railWidth);
		expect(typography.proseStart).toBeCloseTo(typography.railStart);
		expect(typography.railEnd).toBeLessThanOrEqual(typography.shellEnd);
		expect(typography.proseWidth).toBeCloseTo(typography.railWidth);
		expect(typography.codeStart).toBeCloseTo(typography.railStart);
		expect(typography.codeWidth).toBeCloseTo(typography.railWidth);
	}
});

test("Twikoo comment actions keep canonical path and do not jump to page top", async ({
	page,
}) => {
	await page.route("**/assets/css/twikoo.css", async (route) => {
		await route.fulfill({
			contentType: "text/css",
			body: ".tk-input .el-textarea__inner { border-radius: 0; }",
		});
	});
	await page.route("**/assets/js/twikoo.nocss.js", async (route) => {
		await route.fulfill({
			contentType: "application/javascript",
			body: `
				window.__twikooInitCalls = [];
				window.twikoo = {
					init(config) {
						window.__twikooInitCalls.push({ ...config });
						const root = document.querySelector(config.el);
						if (!root) throw new Error("Missing Twikoo root");
						root.innerHTML = [
							'<div class="tk-comments">',
							'  <article id="mock-comment-target" class="tk-comment">',
							'    <p>Mock comment</p>',
							'    <a class="tk-ruser" href="#" data-reply-ref>@reader</a>',
							'    <button class="tk-action-link" data-like>Like</button>',
							'  </article>',
							'</div>'
						].join("");
						root.querySelector("[data-reply-ref]").addEventListener("click", (event) => {
							event.preventDefault();
							document.getElementById("mock-comment-target").scrollIntoView({
								behavior: "instant",
								block: "center"
							});
						});
						return Promise.resolve();
					}
				};
			`,
		});
	});

	await gotoPage(page, E2E_POSTS.writing.path);
	await expect(
		page.locator("#tcomment[data-twikoo-state='ready']"),
	).toBeVisible();
	await expect(page.locator("#mock-comment-target")).toBeVisible();

	const initCalls = await page.evaluate(
		() =>
			(
				window as typeof window & {
					__twikooInitCalls?: Array<{ path?: string; el?: string }>;
				}
			).__twikooInitCalls ?? [],
	);
	expect(initCalls).toHaveLength(1);
	expect(initCalls[0]).toMatchObject({
		el: "#tcomment",
		path: E2E_POSTS.writing.path,
	});

	await page.evaluate(() => {
		const comment = document.getElementById("mock-comment-target");
		if (!comment) throw new Error("Missing mock comment target");
		window.scrollTo({
			top:
				comment.getBoundingClientRect().top +
				window.scrollY -
				window.innerHeight * 0.45,
			behavior: "instant",
		});
	});

	const beforeClick = await page.evaluate(() => ({
		hash: window.location.hash,
		scrollY: window.scrollY,
	}));
	expect(beforeClick.scrollY).toBeGreaterThan(100);

	await page.locator("[data-reply-ref]").click();

	const afterReplyClick = await page.evaluate(() => ({
		hash: window.location.hash,
		scrollY: window.scrollY,
	}));
	expect(afterReplyClick.hash).toBe(beforeClick.hash);
	expect(afterReplyClick.scrollY).toBeGreaterThan(100);

	await page.locator("[data-like]").click();

	const afterButtonClick = await page.evaluate(() => ({
		hash: window.location.hash,
		scrollY: window.scrollY,
	}));
	expect(afterButtonClick.hash).toBe(beforeClick.hash);
	expect(afterButtonClick.scrollY).toBeGreaterThan(100);
});

test("Twikoo assets are discoverable in head and init before DOMContentLoaded", async ({
	page,
	request,
}) => {
	const response = await request.get(E2E_POSTS.writing.path);
	expect(response.ok()).toBe(true);
	const html = await response.text();
	const headHtml = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? "";
	expect(headHtml).toContain('href="/assets/css/twikoo.css"');
	expect(headHtml).toContain('src="/assets/js/twikoo.nocss.js"');
	expect(headHtml).toContain("data-twikoo-stylesheet");
	expect(headHtml).toContain("data-twikoo-runtime");
	expect(headHtml).toContain("data-swup-ignore-script");

	await page.route("**/assets/css/twikoo.css", async (route) => {
		await route.fulfill({
			contentType: "text/css",
			body: ".tk-comments { display: block; }",
		});
	});
	await page.route("**/assets/js/twikoo.nocss.js", async (route) => {
		await route.fulfill({
			contentType: "application/javascript",
			body: "window.__twikooRuntimeAssetLoaded = true;",
		});
	});
	await page.addInitScript(() => {
		const eventWindow = window as typeof window & {
			__twikooLifecycleEvents?: string[];
			twikoo?: {
				init: (config: { el: string }) => Promise<void>;
			};
		};
		eventWindow.__twikooLifecycleEvents = [];
		eventWindow.twikoo = {
			async init(config) {
				eventWindow.__twikooLifecycleEvents?.push("init");
				const root = document.querySelector(config.el);
				if (!root) throw new Error("Missing Twikoo root");
				root.innerHTML =
					'<div class="tk-comments">Early comments</div>';
			},
		};
		document.addEventListener(
			"DOMContentLoaded",
			() => {
				eventWindow.__twikooLifecycleEvents?.push("domcontentloaded");
			},
			{ once: true },
		);
	});

	await page.goto(E2E_POSTS.writing.path, {
		waitUntil: "domcontentloaded",
		timeout: 60_000,
	});

	const lifecycleEvents = await page.evaluate(
		() =>
			(
				window as typeof window & {
					__twikooLifecycleEvents?: string[];
				}
			).__twikooLifecycleEvents ?? [],
	);
	expect(lifecycleEvents).toContain("init");
	expect(lifecycleEvents).toContain("domcontentloaded");
	expect(lifecycleEvents.indexOf("init")).toBeLessThan(
		lifecycleEvents.indexOf("domcontentloaded"),
	);
	await expect(
		page.locator("#tcomment[data-twikoo-state='ready']"),
	).toBeVisible();
	await expect(page.locator("#tcomment .tk-comments")).toHaveText(
		"Early comments",
	);
});

test("Twikoo uses separate thread keys for articles and the guestbook", async ({
	page,
}) => {
	await page.route("**/assets/css/twikoo.css", async (route) => {
		await route.fulfill({
			contentType: "text/css",
			body: ".tk-comments { display: block; }",
		});
	});
	await page.route("**/assets/js/twikoo.nocss.js", async (route) => {
		await route.fulfill({
			contentType: "application/javascript",
			body: `
				window.__twikooInitCalls = [];
				window.twikoo = {
					init(config) {
						window.__twikooInitCalls.push({ ...config });
						const root = document.querySelector(config.el);
						if (!root) throw new Error("Missing Twikoo root");
						root.innerHTML = '<div id="mock-comment-target" class="tk-comments">Mock comments</div>';
						return Promise.resolve();
					}
				};
			`,
		});
	});

	await gotoPage(page, E2E_POSTS.writing.path);
	await expect(
		page.locator("#tcomment[data-twikoo-state='ready']"),
	).toBeVisible();

	const initCalls = await page.evaluate(
		() =>
			(
				window as typeof window & {
					__twikooInitCalls?: Array<{ path?: string; el?: string }>;
				}
			).__twikooInitCalls ?? [],
	);
	expect(initCalls).toHaveLength(1);
	expect(initCalls[0]).toMatchObject({
		el: "#tcomment",
		path: E2E_POSTS.writing.path,
	});

	await page.locator('#navbar-links-container a[href="/guestbook/"]').click();
	await expect(page).toHaveURL(/\/guestbook\/$/);
	await expect(page.locator("link[rel='canonical']")).toHaveAttribute(
		"href",
		/\/guestbook\/$/,
	);
	await expect(
		page.getByRole("heading", { name: "留言", exact: true }),
	).toBeVisible();
	await expect(
		page.locator("#tcomment[data-twikoo-state='ready']"),
	).toBeVisible();
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(
						window as typeof window & {
							__twikooInitCalls?: Array<{ path?: string }>;
						}
					).__twikooInitCalls?.at(-1)?.path,
			),
		)
		.toBe("/guestbook/");
});

test("Twikoo comment card stays collapsed until the widget renders", async ({
	page,
}) => {
	let releaseScript!: () => void;
	const scriptCanLoad = new Promise<void>((resolve) => {
		releaseScript = resolve;
	});

	await page.route("**/assets/css/twikoo.css", async (route) => {
		await route.fulfill({
			contentType: "text/css",
			body: ".tk-comments { display: block; }",
		});
	});
	await page.route("**/assets/js/twikoo.nocss.js", async (route) => {
		await scriptCanLoad;
		await route.fulfill({
			contentType: "application/javascript",
			body: `
				window.twikoo = {
					init(config) {
						const root = document.querySelector(config.el);
						if (!root) throw new Error("Missing Twikoo root");
						root.innerHTML = '<div class="tk-comments">Rendered comments</div>';
						return Promise.resolve();
					}
				};
			`,
		});
	});

	await page.addInitScript(() => {
		localStorage.setItem("site-notice:read:site-building-2026-07", "true");
		localStorage.setItem(
			"site-notice:read:site-content-updates-2026-07",
			"true",
		);
	});
	await page.goto(E2E_POSTS.writing.path, {
		waitUntil: "domcontentloaded",
		timeout: 60_000,
	});
	const commentCard = page.locator(".post-detail__comment-card");
	await expect(commentCard).toHaveCount(1);
	await expect(commentCard).toHaveCSS("display", "none");

	releaseScript();
	await expect(
		page.locator("#tcomment[data-twikoo-state='ready']"),
	).toBeVisible();
	await expect(commentCard).not.toHaveCSS("display", "none");
	await expect(commentCard.locator(".tk-comments")).toHaveText(
		"Rendered comments",
	);
});

test("Twikoo theme styles are available after Swup post navigation", async ({
	page,
}) => {
	await page.route("**/assets/css/twikoo.css", async (route) => {
		await route.fulfill({
			contentType: "text/css",
			body: [
				".tk-comments-title { font-size: 28px; }",
				".tk-action-link:hover { color: var(--twikoo-accent); }",
				".tk-action-icon { color: var(--twikoo-accent); }",
				".tk-input .el-textarea__inner { border-radius: 0; }",
				".el-input.is-active .el-input__inner, .el-input__inner:focus { border-color: var(--twikoo-accent); }",
				".el-button--primary { color: #fff; background: var(--twikoo-accent); border-color: var(--twikoo-accent); }",
				".el-button--text { color: var(--twikoo-accent); }",
				".tk-sort-item.__active { color: var(--twikoo-accent); }",
				".tk-icon.__comments { color: var(--twikoo-accent); }",
				".tk-pagination-pager.__current { color: var(--text-on-accent); background-color: var(--twikoo-accent); }",
				".tk-comments { display: flex; flex-direction: column; }",
				".tk-comments-no { flex: 1; text-align: center; display: flex; align-items: center; justify-content: center; }",
				".el-loading-mask { position: absolute; top: 0; right: 0; bottom: 0; left: 0; }",
				".el-loading-spinner { position: absolute; top: 50%; width: 100%; text-align: center; }",
				".el-loading-spinner .el-loading-text { color: var(--twikoo-accent); }",
				".el-loading-spinner .path { stroke: var(--twikoo-accent); }",
				".tk-replies { border-radius: 0; }",
				".tk-content { line-height: 1; }",
			].join("\n"),
		});
	});
	await page.route("**/assets/js/twikoo.nocss.js", async (route) => {
		await route.fulfill({
			contentType: "application/javascript",
			body: `
				window.__twikooInitCalls = [];
				window.twikoo = {
					init(config) {
						window.__twikooInitCalls.push({ ...config });
						const root = document.querySelector(config.el);
						if (!root) throw new Error("Missing Twikoo root");
						const officialStyle = document.createElement("style");
						officialStyle.dataset.mockTwikooOfficialStyle = "true";
						officialStyle.textContent = [
							'.tk-comments-title { font-size: 32px; }',
							'.tk-replies { border-radius: 0; }',
							'.tk-content { line-height: 1; }',
							'.el-textarea__inner { border-radius: 0; }'
						].join("\\n");
						document.head.append(officialStyle);
						window.setTimeout(() => {
							const delayedStyle = document.createElement("style");
							delayedStyle.dataset.mockTwikooDelayedStyle = "true";
							delayedStyle.textContent = [
								'.tk-comments-title { font-size: 40px; }',
								'.tk-replies { border-radius: 0; }',
								'.tk-content { line-height: 1; }',
								'.tk-input .el-textarea__inner { border-radius: 0; }'
							].join("\\n");
							document.head.append(delayedStyle);
						}, 300);
						const twikooRoot = document.createElement("div");
						twikooRoot.id = "twikoo";
						twikooRoot.className = "twikoo";
						twikooRoot.innerHTML = [
							'<section class="tk-comments">',
							'  <h2 class="tk-comments-title">Comments</h2>',
							'  <div class="tk-meta-input">',
							'    <div class="el-input is-active"><input class="el-input__inner" value="Reader"></div>',
							'  </div>',
							'  <div class="tk-input">',
							'    <textarea class="el-textarea__inner" placeholder="Comment"></textarea>',
							'  </div>',
							'  <div class="tk-submit">',
							'    <button class="el-button el-button--primary tk-send">Send</button>',
							'    <button class="el-button el-button--text tk-preview">Preview</button>',
							'  </div>',
							'  <button class="tk-sort-item __active" type="button">Newest</button>',
							'  <span class="tk-comments-actions">',
							'    <span class="tk-icon __comments" data-testid="twikoo-refresh-entry"><svg viewBox="0 0 10 10"><path d="M0 0h10v10H0z"></path></svg></span>',
							'    <span class="tk-icon __comments" data-testid="twikoo-admin-entry"><svg viewBox="0 0 10 10"><path d="M1 1h8v8H1z"></path></svg></span>',
							'  </span>',
							'  <div class="tk-admin __show"><div class="tk-admin-container"><div class="tk-admin-comment">Admin</div></div></div>',
							'  <button class="tk-action-link" type="button"><span class="tk-action-icon">Like</span></button>',
							'  <button class="tk-action-link tk-liked" type="button"><span class="tk-action-icon">Like</span><span class="tk-action-icon-solid">Liked</span></button>',
							'  <div class="tk-pagination-pager __current">1</div>',
							'  <div class="tk-comments-no"><span>没有评论</span></div>',
							'  <div class="el-loading-mask"><div class="el-loading-spinner"><svg><path class="path" d="M0 0h10"></path></svg><i>i</i><span class="el-loading-text">Loading</span></div></div>',
							'  <article class="tk-comment">',
							'    <a class="tk-nick" href="#">Reader</a>',
							'    <div class="tk-time">now</div>',
							'    <div class="tk-content"><p>Mock comment <a href="https://example.com">link</a></p></div>',
							'    <div class="tk-replies">Reply</div>',
							'  </article>',
							'</section>'
						].join("");
						root.replaceWith(twikooRoot);
						return new Promise((resolve) => window.setTimeout(resolve, 600));
					}
				};
			`,
		});
	});

	await gotoPage(page, "/");
	await expect
		.poll(() => page.evaluate(() => Boolean(window.swup)))
		.toBe(true);

	await page.evaluate((path) => {
		window.swup.navigate(path);
	}, E2E_POSTS.writing.path);

	await expect(page).toHaveURL(E2E_POSTS.writing.pathPattern);
	await expect(
		page.locator('[data-comment-service="twikoo"] #twikoo'),
	).toBeVisible();
	await expect
		.poll(() =>
			page.evaluate(() =>
				Boolean(
					document.head.querySelector(
						"style[data-mock-twikoo-delayed-style='true']",
					),
				),
			),
		)
		.toBe(true);

	const themeState = await page
		.locator('[data-comment-service="twikoo"]')
		.evaluate((root) => {
			function computeCustomValue(property: string) {
				const probe = document.createElement("div");
				probe.style.width = `var(${property})`;
				probe.style.borderRadius = `var(${property})`;
				probe.style.fontSize = `var(${property})`;
				document.body.append(probe);
				const style = getComputedStyle(probe);
				const value = property.includes("radius")
					? style.borderRadius
					: property.includes("text")
						? style.fontSize
						: style.width;
				probe.remove();
				return value;
			}

			function computeCustomColor(property: string) {
				const probe = document.createElement("div");
				probe.style.color = `var(${property})`;
				document.body.append(probe);
				const value = getComputedStyle(probe).color;
				probe.remove();
				return value;
			}

			function computeCssValue(
				property: "borderColor" | "boxShadow",
				value: string,
			) {
				const probe = document.createElement("div");
				probe.style[property] = value;
				root.append(probe);
				const computedValue = getComputedStyle(probe)[property];
				probe.remove();
				return computedValue;
			}

			const input = root.querySelector<HTMLElement>(
				".el-textarea__inner",
			);
			const activeInput = root.querySelector<HTMLElement>(
				".el-input.is-active .el-input__inner",
			);
			const replies = root.querySelector<HTMLElement>(".tk-replies");
			const content = root.querySelector<HTMLElement>(".tk-content");
			const primaryButton = root.querySelector<HTMLElement>(
				".el-button--primary",
			);
			const textButton =
				root.querySelector<HTMLElement>(".el-button--text");
			const sortButton = root.querySelector<HTMLElement>(
				".tk-sort-item.__active",
			);
			const commentsIcon = root.querySelector<HTMLElement>(
				'[data-testid="twikoo-refresh-entry"]',
			);
			const adminEntry = root.querySelector<HTMLElement>(
				'[data-testid="twikoo-admin-entry"]',
			);
			const adminPanel = root.querySelector<HTMLElement>(".tk-admin");
			const actionIcon = root.querySelector<HTMLElement>(
				".tk-action-link:not(.tk-liked) .tk-action-icon",
			);
			const pager = root.querySelector<HTMLElement>(
				".tk-pagination-pager.__current",
			);
			const loadingPath = root.querySelector<SVGPathElement>(
				".el-loading-spinner .path",
			);
			const loadingText = root.querySelector<HTMLElement>(
				".el-loading-spinner .el-loading-text",
			);
			const loadingMask =
				root.querySelector<HTMLElement>(".el-loading-mask");
			const loadingSpinner = root.querySelector<HTMLElement>(
				".el-loading-spinner",
			);
			const noComments =
				root.querySelector<HTMLElement>(".tk-comments-no");
			if (
				!input ||
				!activeInput ||
				!replies ||
				!content ||
				!primaryButton ||
				!textButton ||
				!sortButton ||
				!commentsIcon ||
				!adminEntry ||
				!adminPanel ||
				!actionIcon ||
				!pager ||
				!loadingPath ||
				!loadingText ||
				!loadingMask ||
				!loadingSpinner ||
				!noComments
			) {
				throw new Error("Missing mocked Twikoo nodes");
			}
			const loadingMaskRect = loadingMask.getBoundingClientRect();
			const loadingSpinnerRect = loadingSpinner.getBoundingClientRect();
			const loadingMaskStyle = getComputedStyle(loadingMask);
			const noCommentsStyle = getComputedStyle(noComments);
			const loadingSpinnerStyle = getComputedStyle(loadingSpinner);
			const adminEntryStyle = getComputedStyle(adminEntry);
			const adminPanelStyle = getComputedStyle(adminPanel);

			return {
				themeStyleAfterOfficialStyle:
					Array.from(
						document.head.querySelectorAll("style"),
					).findIndex(
						(node) => node.id === "twikoo-theme-overrides",
					) >
					Math.max(
						Array.from(
							document.head.querySelectorAll("style"),
						).findIndex(
							(node) =>
								node instanceof HTMLElement &&
								node.dataset.mockTwikooOfficialStyle === "true",
						),
						Array.from(
							document.head.querySelectorAll("style"),
						).findIndex(
							(node) =>
								node instanceof HTMLElement &&
								node.dataset.mockTwikooDelayedStyle === "true",
						),
					),
				rootFontSize: getComputedStyle(root).fontSize,
				expectedSmallText: computeCustomValue("--text-small"),
				inputRadius: getComputedStyle(input).borderRadius,
				activeInputBorderColor:
					getComputedStyle(activeInput).borderColor,
				expectedFocusBorderColor: computeCssValue(
					"borderColor",
					"var(--twikoo-accent-border-strong)",
				),
				repliesRadius: getComputedStyle(replies).borderRadius,
				expectedMediumRadius: computeCustomValue("--radius-md"),
				contentLineHeight: getComputedStyle(content).lineHeight,
				accentColor: computeCustomColor("--accent"),
				textOnAccentColor: computeCustomColor("--text-on-accent"),
				primaryButtonColor: getComputedStyle(primaryButton).color,
				textButtonColor: getComputedStyle(textButton).color,
				sortButtonColor: getComputedStyle(sortButton).color,
				commentsIconColor: getComputedStyle(commentsIcon).color,
				adminEntryDisplay: adminEntryStyle.display,
				adminPanelDisplay: adminPanelStyle.display,
				actionIconColor: getComputedStyle(actionIcon).color,
				pagerColor: getComputedStyle(pager).color,
				loadingPathStroke: getComputedStyle(loadingPath).stroke,
				loadingTextColor: getComputedStyle(loadingText).color,
				loadingMaskPosition: loadingMaskStyle.position,
				loadingMaskDisplay: loadingMaskStyle.display,
				loadingMaskAlignItems: loadingMaskStyle.alignItems,
				loadingMaskJustifyContent: loadingMaskStyle.justifyContent,
				loadingMaskFlexGrow: loadingMaskStyle.flexGrow,
				loadingMaskAnimationName: loadingMaskStyle.animationName,
				noCommentsDisplay: noCommentsStyle.display,
				noCommentsAlignItems: noCommentsStyle.alignItems,
				noCommentsJustifyContent: noCommentsStyle.justifyContent,
				noCommentsFlexGrow: noCommentsStyle.flexGrow,
				noCommentsAnimationName: noCommentsStyle.animationName,
				loadingSpinnerPosition: loadingSpinnerStyle.position,
				loadingSpinnerWidth: loadingSpinnerStyle.width,
				loadingSpinnerMarginTop: loadingSpinnerStyle.marginTop,
				loadingSpinnerCenterOffset: Math.abs(
					loadingSpinnerRect.left +
						loadingSpinnerRect.width / 2 -
						(loadingMaskRect.left + loadingMaskRect.width / 2),
				),
			};
		});

	expect(themeState.themeStyleAfterOfficialStyle).toBe(true);
	expect(themeState.rootFontSize).toBe(themeState.expectedSmallText);
	expect(themeState.inputRadius).toBe(themeState.expectedMediumRadius);
	expect(themeState.activeInputBorderColor).toBe(
		themeState.expectedFocusBorderColor,
	);
	expect(themeState.repliesRadius).toBe(themeState.expectedMediumRadius);
	expect(Number.parseFloat(themeState.contentLineHeight)).toBeGreaterThan(20);
	expect(themeState.primaryButtonColor).toBe(themeState.textOnAccentColor);
	expect(themeState.textButtonColor).toBe(themeState.accentColor);
	expect(themeState.sortButtonColor).toBe(themeState.accentColor);
	expect(themeState.commentsIconColor).toBe(themeState.accentColor);
	expect(themeState.adminEntryDisplay).toBe("none");
	expect(themeState.adminPanelDisplay).toBe("none");
	expect(themeState.actionIconColor).toBe(themeState.accentColor);
	expect(themeState.pagerColor).toBe(themeState.textOnAccentColor);
	expect(themeState.loadingPathStroke).toBe(themeState.accentColor);
	expect(themeState.loadingTextColor).toBe(themeState.accentColor);
	expect(themeState.loadingMaskPosition).toBe("static");
	expect(themeState.loadingMaskDisplay).toBe(themeState.noCommentsDisplay);
	expect(themeState.loadingMaskAlignItems).toBe(
		themeState.noCommentsAlignItems,
	);
	expect(themeState.loadingMaskJustifyContent).toBe(
		themeState.noCommentsJustifyContent,
	);
	expect(themeState.loadingMaskFlexGrow).toBe(themeState.noCommentsFlexGrow);
	expect(themeState.loadingMaskAnimationName).toBe("twikoo-state-enter");
	expect(themeState.noCommentsAnimationName).toBe("twikoo-state-enter");
	expect(themeState.loadingSpinnerPosition).toBe("static");
	expect(themeState.loadingSpinnerWidth).not.toBe("100%");
	expect(themeState.loadingSpinnerMarginTop).toBe("0px");
	expect(themeState.loadingSpinnerCenterOffset).toBeLessThanOrEqual(1);

	const initCalls = await page.evaluate(
		() =>
			(
				window as typeof window & {
					__twikooInitCalls?: Array<{ path?: string; el?: string }>;
				}
			).__twikooInitCalls ?? [],
	);
	expect(initCalls).toHaveLength(1);
	expect(initCalls[0]).toMatchObject({
		el: "#tcomment",
		path: E2E_POSTS.writing.path,
	});

	await page.evaluate((path) => {
		document
			.querySelector<HTMLLinkElement>(
				'link[href$="/assets/css/twikoo.css"]',
			)
			?.remove();
		window.swup.navigate(path);
	}, E2E_POSTS.extended.path);

	await expect(page).toHaveURL(E2E_POSTS.extended.pathPattern);
	await expect(
		page.locator('[data-comment-service="twikoo"] #twikoo'),
	).toBeVisible();
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					document.querySelectorAll(
						'link[href$="/assets/css/twikoo.css"]',
					).length,
			),
		)
		.toBe(1);

	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(
						window as typeof window & {
							__twikooInitCalls?: Array<{
								path?: string;
								el?: string;
							}>;
						}
					).__twikooInitCalls?.length ?? 0,
			),
		)
		.toBe(2);
	const afterSecondPostInitCalls = await page.evaluate(
		() =>
			(
				window as typeof window & {
					__twikooInitCalls?: Array<{ path?: string; el?: string }>;
				}
			).__twikooInitCalls ?? [],
	);
	expect(afterSecondPostInitCalls).toHaveLength(2);
	expect(afterSecondPostInitCalls[1]).toMatchObject({
		el: "#tcomment",
		path: E2E_POSTS.extended.path,
	});
});

test("post TOC ignores headings outside article content", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await gotoPage(page, E2E_POSTS.writing.path);
	await expect(page.locator("#toc a").first()).toBeVisible();
	const staticTocItems = await page.locator("#post-toc-data").evaluate(
		(dataElement) =>
			JSON.parse(dataElement.textContent || "[]") as Array<{
				id: string;
				text: string;
			}>,
	);
	expect(staticTocItems.length).toBeGreaterThan(0);
	expect(staticTocItems.map((item) => item.text)).toContain("推荐模板");

	await page.evaluate(() => {
		const heading = document.createElement("h2");
		heading.id = "outside-post-heading";
		heading.textContent = "Outside Post Heading";
		document.querySelector("#main-grid")?.prepend(heading);
		document
			.querySelector<
				HTMLElement & { regenerateTOC?: () => void }
			>("table-of-contents")
			?.regenerateTOC?.();
	});

	await expect(
		page.locator("#toc a", { hasText: "Outside Post Heading" }),
	).toHaveCount(0);

	expect(staticTocItems.map((item) => item.text)).not.toContain(
		"Outside Post Heading",
	);
});

test("post support TOC owns internal overflow without sidebar scrollbar", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 520 });
	await gotoPage(page, E2E_POSTS.writing.path);
	await expect(page.locator(".post-support")).toBeVisible();
	await expect(page.locator("#toc a").first()).toBeVisible();
	await page.waitForTimeout(280);

	const overflowState = await page.evaluate(() => {
		const support = document.querySelector<HTMLElement>(".post-support")!;
		const tocBody = document.querySelector<HTMLElement>(
			".post-support__toc-body",
		)!;
		const toc = document.querySelector<HTMLElement>("#toc")!;
		const supportStyle = getComputedStyle(support);
		const tocBodyStyle = getComputedStyle(tocBody);
		const tocStyle = getComputedStyle(toc);
		const supportToc =
			document.querySelector<HTMLElement>(".post-support__toc")!;
		const supportTocStyle = getComputedStyle(supportToc);
		const resolveLength = (value: string) => {
			const probe = document.createElement("div");
			probe.style.position = "fixed";
			probe.style.top = value;
			probe.style.visibility = "hidden";
			document.body.append(probe);
			const pixels = parseFloat(getComputedStyle(probe).top);
			probe.remove();
			return pixels;
		};
		const expandedRegion = toc.querySelector<HTMLElement>(
			".toc-expanded-region",
		)!;
		const expandedRegionStyle = getComputedStyle(expandedRegion);

		return {
			supportStickyTop: parseFloat(supportStyle.top),
			mainContentOffset: resolveLength("var(--main-content-offset)"),
			pageEntryClearance: resolveLength("var(--page-entry-clearance)"),
			supportTocHeight: supportToc.getBoundingClientRect().height,
			supportTocTransition: supportTocStyle.transitionProperty,
			expandedRegionTransition: expandedRegionStyle.transitionProperty,
			supportOverflowY: supportStyle.overflowY,
			tocBodyOverflowY: tocBodyStyle.overflowY,
			tocBodyScrollbarWidth: tocBodyStyle.scrollbarWidth,
			tocOverflowY: tocStyle.overflowY,
			childAnchors: toc.querySelectorAll(
				"a[data-toc-level]:not([data-toc-level='0'])",
			).length,
			expandedRegionCount: toc.querySelectorAll(".toc-expanded-region")
				.length,
		};
	});
	expect(overflowState.supportStickyTop).toBeCloseTo(
		overflowState.mainContentOffset,
		0,
	);
	expect(overflowState.supportStickyTop).toBeLessThan(
		overflowState.pageEntryClearance,
	);
	expect(overflowState.supportTocHeight).toBeLessThan(330);
	expect(overflowState.supportTocTransition).toContain("max-height");
	expect(overflowState.expandedRegionTransition).toContain("height");
	expect(overflowState.expandedRegionTransition).toContain("opacity");
	expect(overflowState.expandedRegionTransition).toContain("transform");
	expect(overflowState.supportOverflowY).toBe("visible");
	expect(overflowState.tocBodyOverflowY).toBe("auto");
	expect(overflowState.tocBodyScrollbarWidth).toBe("none");
	expect(overflowState.tocOverflowY).toBe("visible");
	expect(overflowState.childAnchors).toBe(0);
	expect(overflowState.expandedRegionCount).toBeGreaterThan(0);
	await expect(
		page.locator("#toc a", { hasText: "站点施工提示" }),
	).toHaveCount(0);

	await page.locator("#toc").evaluate((toc) => {
		const items = JSON.parse(
			toc.querySelector<HTMLScriptElement>("script[data-toc-items]")
				?.textContent || "[]",
		) as Array<{ id: string; text: string }>;
		const item = items.find((entry) => entry.text.includes("分类和标签"));
		if (!item) throw new Error("Missing 分类和标签 TOC item");
		const heading = document.getElementById(item.id);
		if (!heading) throw new Error(`Missing heading ${item.id}`);
		window.scrollTo({
			top: heading.getBoundingClientRect().top + window.scrollY - 40,
		});
	});
	await expect
		.poll(async () =>
			page.locator("#toc").evaluate((toc) => {
				const activeEntry = toc.querySelector<HTMLElement>("a.visible");
				return (
					activeEntry?.textContent?.replace(/\s+/g, " ").trim() ?? ""
				);
			}),
		)
		.toContain("分类和标签");

	let expandedTocState = {
		tocCanScroll: false,
		tocScrollTop: 0,
		activeText: "",
		activeEntryVisible: false,
		indicatorStyle: "",
	};
	await expect
		.poll(async () => {
			expandedTocState = await page.locator("#toc").evaluate((toc) => {
				const scrollContainer = toc.closest<HTMLElement>(
					".post-support__toc-body",
				)!;
				const activeEntry = toc.querySelector<HTMLElement>("a.visible");
				const indicator =
					toc.querySelector<HTMLElement>("#active-indicator");
				const tocRect = scrollContainer.getBoundingClientRect();
				const activeRect = activeEntry?.getBoundingClientRect();

				return {
					tocCanScroll:
						scrollContainer.scrollHeight >
						scrollContainer.clientHeight + 1,
					tocScrollTop: scrollContainer.scrollTop,
					activeText:
						activeEntry?.textContent?.replace(/\s+/g, " ").trim() ??
						"",
					activeEntryVisible:
						!!activeRect &&
						activeRect.top >= tocRect.top - 1 &&
						activeRect.bottom <= tocRect.bottom + 1,
					indicatorStyle: indicator?.getAttribute("style") ?? "",
				};
			});
			return (
				expandedTocState.activeText.includes("分类和标签") &&
				expandedTocState.activeEntryVisible
			);
		})
		.toBe(true);
	expect(expandedTocState.activeEntryVisible).toBe(true);
	expect(expandedTocState.indicatorStyle).toContain("top: 0");
	expect(expandedTocState.indicatorStyle).toContain("bottom: auto");
	expect(expandedTocState.indicatorStyle).toContain("transform: translateY");
});

test("post support TOC keeps root-only list stable at document boundaries", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await gotoPage(page, E2E_POSTS.writing.path);
	await expect(page.locator("#toc a").first()).toBeVisible();
	await page.waitForTimeout(320);

	const topState = await page.locator("#toc").evaluate((toc) => {
		const entries = Array.from(
			toc.querySelectorAll<HTMLAnchorElement>("a"),
		);
		const childEntries = entries.filter(
			(entry) => entry.dataset.tocLevel !== "0",
		);
		return {
			visibleCount: toc.querySelectorAll("a.visible").length,
			currentBranchCount: toc.querySelectorAll("a.is-current-branch")
				.length,
			childCount: childEntries.length,
			indicatorStyle:
				toc
					.querySelector<HTMLElement>("#active-indicator")
					?.getAttribute("style") ?? "",
			transition: (toc as HTMLElement).dataset.tocTransition ?? "",
			mode: (toc as HTMLElement).dataset.tocMode ?? "",
			rootsOnlyReason:
				(toc as HTMLElement).dataset.tocRootsOnlyReason ?? "",
			scrollAnchor: (toc as HTMLElement).dataset.tocScrollAnchor ?? "",
		};
	});
	expect(topState.visibleCount).toBe(0);
	expect(topState.currentBranchCount).toBe(1);
	expect(topState.childCount).toBe(0);
	expect(topState.indicatorStyle).toContain("opacity: 0");
	expect(["same-node", "layout-remeasure"]).toContain(topState.transition);
	expect(topState.mode).toBe("normal");
	expect(topState.rootsOnlyReason).toBe("none");
	expect(topState.scrollAnchor).toBe("active");
});

test("post support TOC keeps root heading active near document bottom", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await gotoPage(page, E2E_POSTS.extended.path);
	await expect(page.locator("#toc a").first()).toBeVisible();

	await page.evaluate(() => {
		document.documentElement.style.scrollBehavior = "auto";
		const offset =
			Number.parseFloat(
				getComputedStyle(document.documentElement).getPropertyValue(
					"--main-content-offset",
				),
			) || 0;
		const heading = document.getElementById("提示块");
		if (!heading) throw new Error("Missing 提示块 heading");
		window.scrollTo({
			top:
				heading.getBoundingClientRect().top +
				window.scrollY -
				offset +
				12,
			behavior: "auto",
		});
	});
	await expect
		.poll(() =>
			page.locator("#toc").evaluate((toc) => ({
				mode: (toc as HTMLElement).dataset.tocMode ?? "",
				active:
					toc
						.querySelector("a.visible")
						?.textContent?.replace(/\s+/g, " ")
						.trim() ?? "",
				currentBranchCount: toc.querySelectorAll("a.is-current-branch")
					.length,
			})),
		)
		.toMatchObject({
			mode: "normal",
			active: "2 提示块",
			currentBranchCount: 1,
		});

	await page.evaluate(() => window.scrollBy({ top: 80, behavior: "auto" }));
	await expect
		.poll(() =>
			page.locator("#toc").evaluate((toc) => ({
				mode: (toc as HTMLElement).dataset.tocMode ?? "",
				rootsOnlyReason:
					(toc as HTMLElement).dataset.tocRootsOnlyReason ?? "",
				active:
					toc
						.querySelector("a.visible")
						?.textContent?.replace(/\s+/g, " ")
						.trim() ?? "",
				currentBranchCount: toc.querySelectorAll("a.is-current-branch")
					.length,
			})),
		)
		.toMatchObject({
			mode: "normal",
			rootsOnlyReason: "none",
			active: "2 提示块",
			currentBranchCount: 1,
		});

	await page.evaluate(() => {
		const offset =
			Number.parseFloat(
				getComputedStyle(document.documentElement).getPropertyValue(
					"--main-content-offset",
				),
			) || 0;
		const content = document.querySelector<HTMLElement>(
			"#post-container .post-detail__content",
		)!;
		window.scrollTo({
			top:
				content.getBoundingClientRect().bottom +
				window.scrollY -
				offset,
			behavior: "auto",
		});
	});
	await expect
		.poll(() =>
			page.locator("#toc").evaluate((toc) => ({
				mode: (toc as HTMLElement).dataset.tocMode ?? "",
				rootsOnlyReason:
					(toc as HTMLElement).dataset.tocRootsOnlyReason ?? "",
				currentBranchCount: toc.querySelectorAll("a.is-current-branch")
					.length,
			})),
		)
		.toMatchObject({
			mode: "normal",
			rootsOnlyReason: "none",
			currentBranchCount: 1,
		});
});

test("post support TOC clicks use the shared offset without native hash jumps", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await gotoPage(page, E2E_POSTS.extended.path);
	await expect(page.locator("#toc a").first()).toBeVisible();

	const clickState = await page.evaluate(async () => {
		const wait = (delay: number) =>
			new Promise((resolve) => window.setTimeout(resolve, delay));
		const normalize = (value: string | null | undefined) =>
			value?.replace(/\s+/g, " ").trim() ?? "";
		const offset =
			Number.parseFloat(
				getComputedStyle(document.documentElement).getPropertyValue(
					"--main-content-offset",
				),
			) || 0;
		const rootHeading = document.getElementById("github-仓库卡片");
		const targetHeading = document.getElementById("提示块");
		if (!rootHeading || !targetHeading) {
			throw new Error("Missing markdown-extended headings");
		}

		document.documentElement.style.scrollBehavior = "auto";
		window.scrollTo({
			top:
				rootHeading.getBoundingClientRect().top +
				window.scrollY -
				offset,
			behavior: "auto",
		});
		await wait(360);

		const link = Array.from(
			document.querySelectorAll<HTMLAnchorElement>("#toc a"),
		).find((entry) => normalize(entry.textContent).includes("提示块"));
		if (!link) throw new Error("Missing 提示块 TOC link");

		const beforeHash = window.location.hash;
		link.click();
		await wait(900);
		const activeEntry =
			document.querySelector<HTMLElement>("#toc a.visible");

		return {
			beforeHash,
			afterHash: window.location.hash,
			offset,
			targetTop: targetHeading.getBoundingClientRect().top,
			activeText: normalize(activeEntry?.textContent),
		};
	});

	expect(clickState.afterHash).toBe(clickState.beforeHash);
	expect(
		Math.abs(clickState.targetTop - clickState.offset),
	).toBeLessThanOrEqual(3);
	expect(clickState.activeText).toBe("2 提示块");
});

test("post support TOC keeps active heading stable across branch transitions", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await gotoPage(page, E2E_POSTS.writing.path);
	await expect(page.locator("#toc a").first()).toBeVisible();

	const transitionState = await page.evaluate(async () => {
		const normalize = (value: string | null | undefined) =>
			value?.replace(/\s+/g, " ").trim() ?? "";
		const waitFrame = () =>
			new Promise<void>((resolve) =>
				requestAnimationFrame(() =>
					requestAnimationFrame(() =>
						window.setTimeout(resolve, 180),
					),
				),
			);
		const items = JSON.parse(
			document.querySelector<HTMLScriptElement>(
				"#toc script[data-toc-items]",
			)?.textContent || "[]",
		) as Array<{ id: string; text: string; level: number }>;
		const roots = items
			.map((item, index) => ({ item, index }))
			.filter(({ item }) => item.level === 0);
		const fourthRoot = roots[3];
		const previousRoot = roots[2];
		if (!fourthRoot || !previousRoot) {
			throw new Error(
				"Expected markdown tutorial to expose four TOC roots",
			);
		}

		const headingTop = (id: string) => {
			const heading = document.getElementById(id);
			if (!heading) throw new Error(`Missing heading ${id}`);
			return heading.getBoundingClientRect().top + window.scrollY;
		};
		const tocOffset =
			Number.parseFloat(
				getComputedStyle(document.documentElement).getPropertyValue(
					"--main-content-offset",
				),
			) || 0;

		const startY = headingTop(fourthRoot.item.id) - tocOffset;
		const endY = headingTop(previousRoot.item.id) - tocOffset;
		window.scrollTo(0, startY);
		await waitFrame();

		const collected: Array<{
			scrollY: number;
			trackerText: string;
			visible: string;
			transition: string;
			scrollAnchor: string;
			tocScrollTop: number;
		}> = [];
		for (let step = 0; step <= 20; step += 1) {
			const progress = step / 20;
			window.scrollTo(0, startY + (endY - startY) * progress);
			await waitFrame();
			collected.push({
				scrollY: Math.round(window.scrollY),
				trackerText:
					(
						document.querySelector<
							HTMLElementTagNameMap["table-of-contents"]
						>("table-of-contents") as HTMLElement & {
							activeTracker?: {
								getActiveNode?: () => { text?: string } | null;
							};
						}
					)?.activeTracker?.getActiveNode?.()?.text ?? "",
				visible: normalize(
					document.querySelector("#toc a.visible")?.textContent,
				),
				transition:
					document.querySelector<HTMLElement>("#toc")?.dataset
						.tocTransition ?? "",
				scrollAnchor:
					document.querySelector<HTMLElement>("#toc")?.dataset
						.tocScrollAnchor ?? "",
				tocScrollTop:
					document.querySelector<HTMLElement>(
						".post-support__toc-body",
					)?.scrollTop ?? 0,
			});
		}
		await new Promise((resolve) => window.setTimeout(resolve, 300));
		const scrollContainer = document.querySelector<HTMLElement>(
			".post-support__toc-body",
		);
		const activeEntry =
			document.querySelector<HTMLElement>("#toc a.visible");
		const containerRect = scrollContainer?.getBoundingClientRect();
		const activeRect = activeEntry?.getBoundingClientRect();

		return {
			samples: collected,
			activeFullyVisible:
				!!containerRect &&
				!!activeRect &&
				activeRect.top >= containerRect.top - 1 &&
				activeRect.bottom <= containerRect.bottom + 1,
		};
	});
	const scrolledSamples = transitionState.samples.filter(
		(sample) => sample.scrollY > 100 && sample.visible.length > 0,
	);
	const targetRegionSamples = scrolledSamples.filter((sample) =>
		sample.trackerText.includes("路由别名"),
	);

	expect(
		targetRegionSamples.some((sample) =>
			sample.visible.includes("推荐模板"),
		),
	).toBe(false);
	expect(
		targetRegionSamples.some((sample) =>
			sample.visible.includes("路由别名"),
		),
	).toBe(true);
	expect(
		targetRegionSamples.some((sample) => sample.visible.length > 0),
	).toBe(true);
	expect(
		targetRegionSamples.some((sample) =>
			sample.trackerText.includes("路由别名"),
		),
	).toBe(true);
	expect(transitionState.activeFullyVisible).toBe(true);
});

test("post support TOC keeps active root fully visible when scrolling up from bottom", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 520 });
	await gotoPage(page, E2E_POSTS.writing.path);
	await expect(page.locator("#toc a").first()).toBeVisible();

	const bottomUpState = await page.evaluate(async () => {
		const normalize = (value: string | null | undefined) =>
			value?.replace(/\s+/g, " ").trim() ?? "";
		const wait = (delay: number) =>
			new Promise((resolve) => window.setTimeout(resolve, delay));
		const items = JSON.parse(
			document.querySelector<HTMLScriptElement>(
				"#toc script[data-toc-items]",
			)?.textContent || "[]",
		) as Array<{ id: string; text: string; level: number }>;
		const roots = items
			.map((item, index) => ({ item, index }))
			.filter(({ item }) => item.level === 0);
		const fourthRoot = roots[3];
		if (!fourthRoot) {
			throw new Error("Expected markdown tutorial to expose fourth root");
		}
		const headingId = fourthRoot.item.id;
		const heading = document.getElementById(headingId);
		if (!heading) throw new Error(`Missing heading ${headingId}`);

		const documentElement = document.documentElement;
		const previousScrollBehavior = documentElement.style.scrollBehavior;
		documentElement.style.scrollBehavior = "auto";
		window.scrollTo(0, document.documentElement.scrollHeight);
		for (let step = 0; step < 20; step += 1) {
			await wait(100);
			if (
				document.querySelector<HTMLElement>("#toc")?.dataset
					.tocRootsOnlyReason === "bottom"
			) {
				break;
			}
		}
		window.scrollTo({
			top: heading.getBoundingClientRect().top + window.scrollY - 48,
		});
		const samples: Array<{
			visible: string;
			branch: string[];
			transition: string;
			mode: string;
			scrollAnchor: string;
			tocScrollTop: number;
		}> = [];
		for (let step = 0; step < 12; step += 1) {
			await wait(70);
			samples.push({
				visible: normalize(
					document.querySelector("#toc a.visible")?.textContent,
				),
				branch: Array.from(
					document.querySelectorAll<HTMLElement>(
						"#toc a.is-current-branch",
					),
				).map((entry) => normalize(entry.textContent)),
				transition:
					document.querySelector<HTMLElement>("#toc")?.dataset
						.tocTransition ?? "",
				mode:
					document.querySelector<HTMLElement>("#toc")?.dataset
						.tocMode ?? "",
				scrollAnchor:
					document.querySelector<HTMLElement>("#toc")?.dataset
						.tocScrollAnchor ?? "",
				tocScrollTop:
					document.querySelector<HTMLElement>(
						".post-support__toc-body",
					)?.scrollTop ?? 0,
			});
		}
		await wait(260);
		documentElement.style.scrollBehavior = previousScrollBehavior;

		const scrollContainer = document.querySelector<HTMLElement>(
			".post-support__toc-body",
		)!;
		const activeEntry =
			document.querySelector<HTMLElement>("#toc a.visible");
		const activeRoot = document.querySelector<HTMLElement>(
			"#toc a.is-current-branch[data-toc-level='0']",
		);
		const containerRect = scrollContainer.getBoundingClientRect();
		const activeRect = activeEntry?.getBoundingClientRect();
		const rootRect = activeRoot?.getBoundingClientRect();

		return {
			samples,
			finalMode:
				document.querySelector<HTMLElement>("#toc")?.dataset.tocMode ??
				"",
			finalRootsOnlyReason:
				document.querySelector<HTMLElement>("#toc")?.dataset
					.tocRootsOnlyReason ?? "",
			activeText: normalize(activeEntry?.textContent),
			activeLevel: activeEntry?.dataset.tocLevel ?? "",
			activeRootText: normalize(activeRoot?.textContent),
			activeFullyVisible:
				!!activeRect &&
				activeRect.top >= containerRect.top - 1 &&
				activeRect.bottom <= containerRect.bottom + 1,
			rootVisible:
				!!rootRect &&
				rootRect.bottom >= containerRect.top - 1 &&
				rootRect.top <= containerRect.bottom + 1,
			rootFullyVisible:
				!!rootRect &&
				rootRect.top >= containerRect.top - 1 &&
				rootRect.bottom <= containerRect.bottom + 1,
		};
	});

	expect(
		bottomUpState.samples.some(
			(sample) =>
				sample.mode === "normal" &&
				sample.branch.some((text) => text.includes("草稿和置顶")),
		),
	).toBe(true);
	expect(bottomUpState.activeText.length).toBeGreaterThan(0);
	expect(bottomUpState.finalMode).toBe("normal");
	expect(bottomUpState.finalRootsOnlyReason).toBe("none");
	expect(bottomUpState.activeLevel).toBe("0");
	expect(bottomUpState.activeRootText).toContain("草稿和置顶");
	expect(bottomUpState.activeFullyVisible).toBe(true);
	expect(bottomUpState.rootVisible).toBe(true);
	expect(bottomUpState.rootFullyVisible).toBe(true);
});

test("post support TOC keeps deep heading ancestor context visible", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 520 });
	await gotoPage(page, E2E_POSTS.tocGuide.path);
	await expect(page.locator("#toc a").first()).toBeVisible();

	const deepContextState = await page.evaluate(async () => {
		const normalize = (value: string | null | undefined) =>
			value?.replace(/\s+/g, " ").trim() ?? "";
		const wait = (delay: number) =>
			new Promise((resolve) => window.setTimeout(resolve, delay));
		const content = document.querySelector<HTMLElement>(
			"#post-container .post-detail__content",
		);
		if (!content) throw new Error("Missing post content root");

		window.siteConfig.toc = {
			...(window.siteConfig.toc ?? {}),
			depth: 3,
		};

		const validationSection = document.createElement("section");
		validationSection.id = "toc-depth-validation-section";
		validationSection.innerHTML = `
			<h2 id="runtime-deep-root">Runtime Deep Root</h2>
			<p>${"Runtime root filler. ".repeat(80)}</p>
			<h3 id="runtime-deep-parent">Runtime Deep Parent</h3>
			<p>${"Runtime parent filler. ".repeat(80)}</p>
			<h4 id="runtime-deep-active">Runtime Deep Active</h4>
			<p>${"Runtime active filler. ".repeat(160)}</p>
		`;
		content.append(validationSection);
		window.dispatchEvent(
			new CustomEvent("post-toc:refresh", {
				detail: { root: content },
			}),
		);
		await wait(360);

		const activeHeading = document.getElementById("runtime-deep-active");
		if (!activeHeading) {
			throw new Error("Missing runtime deep active heading");
		}
		const offset =
			Number.parseFloat(
				getComputedStyle(document.documentElement).getPropertyValue(
					"--main-content-offset",
				),
			) || 0;
		document.documentElement.style.scrollBehavior = "auto";
		window.scrollTo({
			top:
				activeHeading.getBoundingClientRect().top +
				window.scrollY -
				offset +
				12,
			behavior: "auto",
		});
		await wait(520);

		const scrollContainer = document.querySelector<HTMLElement>(
			".post-support__toc-body",
		);
		const entries = Array.from(
			document.querySelectorAll<HTMLElement>("#toc a[data-toc-index]"),
		);
		const findEntry = (text: string) =>
			entries.find((entry) =>
				normalize(entry.textContent).includes(text),
			);
		const rootEntry = findEntry("Runtime Deep Root");
		const parentEntry = findEntry("Runtime Deep Parent");
		const activeEntry = findEntry("Runtime Deep Active");
		if (!scrollContainer || !rootEntry || !parentEntry || !activeEntry) {
			throw new Error("Missing runtime TOC entries");
		}
		const containerRect = scrollContainer.getBoundingClientRect();
		const isFullyVisible = (entry: HTMLElement) => {
			const rect = entry.getBoundingClientRect();
			return (
				rect.top >= containerRect.top - 1 &&
				rect.bottom <= containerRect.bottom + 1
			);
		};

		return {
			activeText: normalize(
				document.querySelector("#toc a.visible")?.textContent,
			),
			rootLevel: rootEntry.dataset.tocLevel ?? "",
			parentLevel: parentEntry.dataset.tocLevel ?? "",
			activeLevel: activeEntry.dataset.tocLevel ?? "",
			rootFullyVisible: isFullyVisible(rootEntry),
			parentFullyVisible: isFullyVisible(parentEntry),
			activeFullyVisible: isFullyVisible(activeEntry),
			currentBranch: entries
				.filter((entry) =>
					entry.classList.contains("is-current-branch"),
				)
				.map((entry) => normalize(entry.textContent)),
		};
	});

	expect(deepContextState.activeText).toBe("Runtime Deep Active");
	expect(deepContextState.rootLevel).toBe("0");
	expect(deepContextState.parentLevel).toBe("1");
	expect(deepContextState.activeLevel).toBe("2");
	expect(
		deepContextState.currentBranch.some((text) =>
			text.includes("Runtime Deep Root"),
		),
	).toBe(true);
	expect(deepContextState.currentBranch).toEqual(
		expect.arrayContaining(["Runtime Deep Parent", "Runtime Deep Active"]),
	);
	expect(deepContextState.rootFullyVisible).toBe(true);
	expect(deepContextState.parentFullyVisible).toBe(true);
	expect(deepContextState.activeFullyVisible).toBe(true);
});

test("encrypted posts reuse the shared post content contract", async ({
	page,
}) => {
	await gotoPage(page, E2E_POSTS.encrypted.path);

	await expect(page.locator("#password-protection")).toBeVisible();
	await expect(page.locator("#post-toc-data")).toHaveCount(0);
	await expect(page.locator("#toc a")).toHaveCount(0);
	await page.locator("#password-input").fill("123456");
	await page.locator("#unlock-btn").click();

	const decryptedContent = page.locator("#decrypted-content");
	await expect(decryptedContent).toBeVisible();
	await expect(decryptedContent.locator(".post-content")).toBeVisible();
	await expect(page.locator("#toc a").first()).toBeVisible();
	await expect(page.locator("#toc a", { hasText: "如何启用" })).toBeVisible();
});
