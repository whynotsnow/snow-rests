import { expect, type Page, test } from "@playwright/test";
import { E2E_CATEGORY, E2E_POSTS } from "../../support/content-fixtures";
import { gotoPage } from "../../support/navigation";
import { useStoredPreference } from "../../support/preferences";

const entryAlignmentTolerance = 8;

type MainEntryGeometry = {
	offset: number;
	scrollY: number;
	targetScrollTop: number;
};

const readMainEntryGeometry = async (page: Page): Promise<MainEntryGeometry> =>
	page.locator(".page-main-content").evaluate((node) => {
		const rect = node.getBoundingClientRect();
		const clearance = Number.parseFloat(
			getComputedStyle(node).scrollMarginBlockStart,
		);
		const targetScrollTop = Math.max(
			0,
			window.scrollY +
				rect.top -
				(Number.isFinite(clearance) ? clearance : 0),
		);

		return {
			offset: Math.abs(window.scrollY - targetScrollTop),
			scrollY: window.scrollY,
			targetScrollTop,
		};
	});

const waitForMainEntryAlignment = async (page: Page): Promise<void> => {
	await expect
		.poll(async () => (await readMainEntryGeometry(page)).offset)
		.toBeLessThanOrEqual(entryAlignmentTolerance);
};

const waitForSwup = async (page: Page): Promise<void> => {
	await expect
		.poll(() => page.evaluate(() => Boolean(window.swup)), {
			timeout: 15_000,
		})
		.toBe(true);
};

test("category and post pages align the main region and keep a fixed visible navbar", async ({
	page,
}) => {
	await useStoredPreference(page, "wallpaperMode", "banner");
	await page.setViewportSize({ width: 1024, height: 900 });
	await gotoPage(page, E2E_CATEGORY.path);

	const banner = page.locator("#banner-wrapper");
	const mainContent = page.locator(".main-content-layer");
	await expect(banner).not.toHaveClass(/mobile-hide-banner/);
	await expect(mainContent).not.toHaveClass(/mobile-main-no-banner/);
	await waitForMainEntryAlignment(page);
	expect((await readMainEntryGeometry(page)).targetScrollTop).toBeGreaterThan(
		0,
	);

	const navbar = page.locator("#navbar");
	await expect(navbar).toHaveClass(/scrolled/);
	await expect(page.locator("body")).toHaveClass(/navbar-fixed-visible/);
	await page.evaluate(() => window.scrollTo({ top: 0, behavior: "auto" }));
	await expect(navbar).toHaveClass(/scrolled/);
	await expect(page.locator("#top-row")).toHaveCSS("position", "fixed");

	await gotoPage(page, E2E_POSTS.writing.path);
	await waitForMainEntryAlignment(page);
	expect((await readMainEntryGeometry(page)).targetScrollTop).toBeGreaterThan(
		0,
	);
	await expect(banner).not.toHaveClass(/mobile-hide-banner/);
	await page.evaluate(() => window.scrollTo({ top: 0, behavior: "auto" }));
	await expect(navbar).toHaveClass(/scrolled/);

	await useStoredPreference(page, "wallpaperMode", "full-wall");
	await gotoPage(page, E2E_CATEGORY.path);
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
	await expect(banner).toBeHidden();
});

test("fullscreen category and post pages align the main region", async ({
	page,
}) => {
	await useStoredPreference(page, "wallpaperMode", "full-banner");
	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoPage(page, E2E_CATEGORY.path);

	const readMainOffset = () =>
		page
			.locator(".page-main-content")
			.evaluate((node) =>
				Math.abs(
					node.getBoundingClientRect().top -
						Number.parseFloat(
							getComputedStyle(node).scrollMarginBlockStart,
						),
				),
			);
	await expect
		.poll(readMainOffset)
		.toBeLessThanOrEqual(entryAlignmentTolerance);
	await expect
		.poll(() => page.evaluate(() => window.scrollY))
		.toBeGreaterThan(0);
	await waitForSwup(page);

	await page.evaluate((path) => {
		window.swup.navigate(path);
	}, E2E_POSTS.writing.path);
	await expect(page).toHaveURL(E2E_POSTS.writing.pathPattern);
	await expect(page.locator("#navigation-progress")).toHaveAttribute(
		"data-state",
		"idle",
	);
	await expect
		.poll(readMainOffset)
		.toBeLessThanOrEqual(entryAlignmentTolerance);
});

test("direct post URLs animate to the page entry on first load", async ({
	page,
}) => {
	await useStoredPreference(page, "wallpaperMode", "banner");
	await page.setViewportSize({ width: 1024, height: 900 });
	await page.addInitScript(() => {
		const nativeScrollTo = window.scrollTo.bind(window);
		const state = window as typeof window & {
			__firstLoadEntryScrollCalls?: number[];
		};
		state.__firstLoadEntryScrollCalls = [];
		window.scrollTo = ((
			optionsOrX?: ScrollToOptions | number,
			y?: number,
		) => {
			const top = typeof optionsOrX === "object" ? optionsOrX.top : y;
			if (typeof top === "number") {
				state.__firstLoadEntryScrollCalls?.push(top);
			}

			if (typeof optionsOrX === "object") {
				nativeScrollTo(optionsOrX);
				return;
			}

			nativeScrollTo(optionsOrX ?? 0, y ?? 0);
		}) as typeof window.scrollTo;
	});

	await gotoPage(page, E2E_POSTS.writing.path);

	const pageMain = page.locator(".page-main-content");
	await expect
		.poll(() =>
			pageMain.evaluate((node) =>
				Math.abs(
					node.getBoundingClientRect().top -
						Number.parseFloat(
							getComputedStyle(node).scrollMarginBlockStart,
						),
				),
			),
		)
		.toBeLessThanOrEqual(entryAlignmentTolerance);

	const scrollCalls = await page.evaluate(
		() =>
			(
				window as typeof window & {
					__firstLoadEntryScrollCalls?: number[];
				}
			).__firstLoadEntryScrollCalls ?? [],
	);
	expect(scrollCalls.length).toBeGreaterThan(3);
	expect(scrollCalls[0]).toBeLessThan(scrollCalls.at(-1) ?? 0);
	expect(
		scrollCalls.every(
			(value, index) => index === 0 || value >= scrollCalls[index - 1],
		),
	).toBe(true);
});

test("home retains banner-aware navbar behavior", async ({ page }) => {
	await useStoredPreference(page, "wallpaperMode", "banner");
	await gotoPage(page, "/");

	const navbar = page.locator("#navbar");
	await expect(page.locator("body")).not.toHaveClass(/navbar-fixed-visible/);
	await expect(navbar).not.toHaveClass(/scrolled/);
	await page.evaluate(() => window.scrollTo({ top: 0, behavior: "auto" }));
	await expect(navbar).not.toHaveClass(/scrolled/);
	await page.evaluate(() => window.scrollTo({ top: 120, behavior: "auto" }));
	await expect(navbar).toHaveClass(/scrolled/);
});

test("navbar switches between labeled desktop navigation and the compact menu", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1024, height: 900 });
	await gotoPage(page, "/");

	await expect(page.locator("#navbar-links-container")).toBeHidden();
	await expect(page.locator("#nav-menu-switch")).toBeVisible();
	await expect(page.locator("#search-switch")).toBeVisible();
	await expect(page.locator("#search-bar")).toBeHidden();

	await page.setViewportSize({ width: 1280, height: 900 });
	await expect(page.locator("#navbar-links-container")).toBeVisible();
	await expect(
		page.locator("#navbar-links-container span").first(),
	).toBeVisible();
	await expect(page.locator("#nav-menu-switch")).toBeHidden();
	await expect(page.locator("#search-switch")).toBeHidden();
	await expect(page.locator("#search-bar")).toBeVisible();

	await page.waitForTimeout(600);
	await page.locator("#search-input-desktop").focus();
	await expect(page.locator("#navbar")).toHaveClass(/is-searching/);
	await expect(page.locator("#navbar-links-container")).toHaveCSS(
		"visibility",
		"hidden",
	);
});

test("mobile navbar menu exposes state and restores focus on Escape", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1024, height: 900 });
	await gotoPage(page, "/");

	const menuSwitch = page.locator("#nav-menu-switch");
	const panel = page.locator("#nav-menu-panel");
	await menuSwitch.click();
	await expect(menuSwitch).toHaveAttribute("aria-expanded", "true");
	await expect(panel).toHaveAttribute("aria-hidden", "false");
	await expect(panel).toHaveJSProperty("inert", false);

	const firstMenuLink = panel.getByRole("link").first();
	await page.keyboard.press("Tab");
	await expect(firstMenuLink).toBeFocused();

	await page.keyboard.press("Escape");
	await expect(menuSwitch).toHaveAttribute("aria-expanded", "false");
	await expect(panel).toHaveAttribute("aria-hidden", "true");
	await expect(panel).toHaveJSProperty("inert", true);
	await expect(menuSwitch).toBeFocused();
});

test("navbar current-page link does not retain pointer focus", async ({
	page,
}) => {
	await gotoPage(page, "/");

	const homeLink = page.locator("#navbar .navbar__brand");
	await homeLink.click();

	await expect
		.poll(() =>
			page.evaluate(
				() =>
					document.activeElement ===
					document.querySelector("#navbar .navbar__brand"),
			),
		)
		.toBe(false);
});

test("Swup shows navigation progress independently from page entry scrolling", async ({
	page,
}) => {
	await gotoPage(page, "/");
	await page.route("**/*", async (route) => {
		if (route.request().url().includes("progress-test=1")) {
			await new Promise((resolve) => setTimeout(resolve, 120));
		}
		await route.continue();
	});
	await expect
		.poll(() => page.evaluate(() => Boolean(window.swup)))
		.toBe(true);
	const sawActiveProgress = await page.evaluate(
		() =>
			new Promise<boolean>((resolve) => {
				let settled = false;
				const finish = (value: boolean) => {
					if (settled) return;
					settled = true;
					resolve(value);
				};
				const dispose = window.onPageLifecycle?.("visit-start", () => {
					requestAnimationFrame(() => {
						dispose?.();
						finish(
							document.getElementById("navigation-progress")
								?.dataset.state === "active",
						);
					});
				});
				window.setTimeout(() => {
					dispose?.();
					finish(false);
				}, 5_000);
				window.swup.navigate("/archives/?progress-test=1");
			}),
	);
	const progress = page.locator("#navigation-progress");
	expect(sawActiveProgress).toBe(true);
	await expect(page).toHaveURL(/\/archives\/\?progress-test=1$/);
	await expect(progress).toHaveAttribute("data-state", "idle");
});

test("category links use one smooth page-entry scroll", async ({ page }) => {
	await useStoredPreference(page, "wallpaperMode", "banner");
	await gotoPage(page, E2E_CATEGORY.path);
	await waitForSwup(page);
	await waitForMainEntryAlignment(page);
	const initialScrollHeight = await page.evaluate(
		() => document.documentElement.scrollHeight,
	);
	const initialEntryPosition = await page.evaluate(() => {
		const root = document.documentElement;
		const previousScrollBehavior = root.style.scrollBehavior;
		root.style.scrollBehavior = "auto";
		const main = document.querySelector<HTMLElement>(".page-main-content");
		const clearance = Number.parseFloat(
			main ? getComputedStyle(main).scrollMarginBlockStart : "0",
		);
		const targetScrollTop = Math.max(
			0,
			window.scrollY +
				(main?.getBoundingClientRect().top ?? 0) -
				(Number.isFinite(clearance) ? clearance : 0),
		);
		window.scrollTo({
			top: document.documentElement.scrollHeight,
			behavior: "auto",
		});
		const scrollY = window.scrollY;
		root.style.scrollBehavior = previousScrollBehavior;
		return { scrollY, targetScrollTop };
	});
	expect(initialEntryPosition.scrollY).toBeGreaterThan(
		initialEntryPosition.targetScrollTop,
	);

	await page.evaluate(() => {
		const state = window as typeof window & {
			__pageEntryScrollCalls?: number[];
			__pageEntryScrollHeights?: number[];
		};
		const nativeScrollTo = window.scrollTo.bind(window);
		state.__pageEntryScrollCalls = [];
		state.__pageEntryScrollHeights = [];
		window.scrollTo = ((options: ScrollToOptions) => {
			state.__pageEntryScrollCalls?.push(options.top ?? window.scrollY);
			state.__pageEntryScrollHeights?.push(
				document.documentElement.scrollHeight,
			);
			nativeScrollTo(options);
		}) as typeof window.scrollTo;
		window.swup.navigate("/categories/recent/");
	});

	await expect(page).toHaveURL(/\/categories\/recent\/$/);
	await expect(page.locator("#navigation-progress")).toHaveAttribute(
		"data-state",
		"idle",
	);
	await expect
		.poll(() =>
			page
				.locator(".page-main-content")
				.evaluate((node) =>
					Math.abs(
						node.getBoundingClientRect().top -
							Number.parseFloat(
								getComputedStyle(node).scrollMarginBlockStart,
							),
					),
				),
		)
		.toBeLessThan(1);
	const scrollCalls = await page.evaluate(
		() =>
			(
				window as typeof window & {
					__pageEntryScrollCalls?: number[];
				}
			).__pageEntryScrollCalls ?? [],
	);
	expect(scrollCalls.length).toBeGreaterThan(3);
	expect(scrollCalls[0]).toBeGreaterThan(scrollCalls.at(-1) ?? 0);
	expect(
		scrollCalls.every(
			(value, index) => index === 0 || value <= scrollCalls[index - 1],
		),
	).toBe(true);
	const scrollHeights = await page.evaluate(
		() =>
			(
				window as typeof window & {
					__pageEntryScrollHeights?: number[];
				}
			).__pageEntryScrollHeights ?? [],
	);
	expect(Math.max(...scrollHeights)).toBeLessThanOrEqual(
		initialScrollHeight + 1,
	);
	await expect(page.locator("#page-height-extend")).toHaveCount(0);
	await expect
		.poll(() =>
			page.locator("#page-height-guard").evaluate((node) => ({
				height: Number.parseFloat(getComputedStyle(node).height),
				state: (node as HTMLElement).dataset.state,
			})),
		)
		.toEqual({ height: 0, state: "idle" });
});

test("browser history realigns the category and post main regions", async ({
	page,
}) => {
	await useStoredPreference(page, "wallpaperMode", "banner");
	await gotoPage(page, E2E_CATEGORY.path);
	await waitForSwup(page);

	await page.evaluate((path) => {
		window.swup.navigate(path);
	}, E2E_POSTS.writing.path);
	await expect(page).toHaveURL(E2E_POSTS.writing.pathPattern);
	await expect(page.locator("#navigation-progress")).toHaveAttribute(
		"data-state",
		"idle",
	);
	const readEntryGeometry = () =>
		page.locator(".page-main-content").evaluate((node) => ({
			top: node.getBoundingClientRect().top,
			clearance: Number.parseFloat(
				getComputedStyle(node).scrollMarginBlockStart,
			),
		}));
	await expect
		.poll(async () => {
			const geometry = await readEntryGeometry();
			return Math.abs(geometry.top - geometry.clearance);
		})
		.toBeLessThanOrEqual(entryAlignmentTolerance);
	const normalEntry = await readEntryGeometry();
	await page.evaluate(() => window.scrollBy({ top: 500, behavior: "auto" }));

	await page.evaluate(
		() =>
			new Promise<void>((resolve, reject) => {
				const state = window as typeof window & {
					__historyEntryScrollCalls?: number[];
				};
				const nativeScrollTo = window.scrollTo.bind(window);
				state.__historyEntryScrollCalls = [];
				window.scrollTo = ((
					optionsOrX?: ScrollToOptions | number,
					y?: number,
				) => {
					const top =
						typeof optionsOrX === "object" ? optionsOrX.top : y;
					if (typeof top === "number") {
						state.__historyEntryScrollCalls?.push(top);
					}

					if (typeof optionsOrX === "object") {
						nativeScrollTo(optionsOrX);
						return;
					}

					nativeScrollTo(optionsOrX ?? 0, y ?? 0);
				}) as typeof window.scrollTo;

				const timeoutId = window.setTimeout(() => {
					dispose?.();
					reject(
						new Error("Timed out waiting for history visit-start"),
					);
				}, 5_000);
				const dispose = window.onPageLifecycle?.("visit-start", () => {
					dispose?.();
					window.clearTimeout(timeoutId);
					resolve();
				});
				window.history.back();
			}),
	);
	await expect(page).toHaveURL(E2E_CATEGORY.pathPattern);
	await expect(page.locator("#navigation-progress")).toHaveAttribute(
		"data-state",
		"idle",
	);
	const backScrollCalls = await page.evaluate(
		() =>
			(
				window as typeof window & {
					__historyEntryScrollCalls?: number[];
				}
			).__historyEntryScrollCalls ?? [],
	);
	expect(backScrollCalls.length).toBeGreaterThan(3);
	await expect
		.poll(async () => {
			const geometry = await readEntryGeometry();
			return Math.abs(geometry.top - geometry.clearance);
		})
		.toBeLessThanOrEqual(entryAlignmentTolerance);
	const backEntry = await readEntryGeometry();
	expect(Math.abs(backEntry.top - normalEntry.top)).toBeLessThanOrEqual(
		entryAlignmentTolerance,
	);

	await page.evaluate(() => window.scrollBy({ top: 500, behavior: "auto" }));
	const sawForwardProgress = await page.evaluate(
		() =>
			new Promise<boolean>((resolve) => {
				let settled = false;
				const finish = (value: boolean) => {
					if (settled) return;
					settled = true;
					resolve(value);
				};
				const dispose = window.onPageLifecycle?.("visit-start", () => {
					requestAnimationFrame(() => {
						dispose?.();
						finish(
							document.getElementById("navigation-progress")
								?.dataset.state === "active",
						);
					});
				});
				window.setTimeout(() => {
					dispose?.();
					finish(false);
				}, 5_000);
				window.history.forward();
			}),
	);
	await expect(page).toHaveURL(E2E_POSTS.writing.pathPattern);
	expect(sawForwardProgress).toBe(true);
	await expect(page.locator("#navigation-progress")).toHaveAttribute(
		"data-state",
		"idle",
	);
	await expect
		.poll(async () => {
			const geometry = await readEntryGeometry();
			return Math.abs(geometry.top - geometry.clearance);
		})
		.toBeLessThanOrEqual(entryAlignmentTolerance);
	const forwardEntry = await readEntryGeometry();
	expect(Math.abs(forwardEntry.top - normalEntry.top)).toBeLessThanOrEqual(
		entryAlignmentTolerance,
	);
});

test("navbar stays sticky while the desktop banner scrolls", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoPage(page, "/");

	const navbarWrapper = page.locator("#navbar-wrapper");
	await expect(navbarWrapper).toBeVisible();
	await page.evaluate(() => window.scrollTo(0, 200));
	await expect
		.poll(() =>
			navbarWrapper.evaluate((node) => node.getBoundingClientRect().top),
		)
		.toBe(0);
});

test("page layout policy follows Swup navigation", async ({ page }) => {
	await gotoPage(page, "/");
	await expect(page.locator("#navbar")).toHaveAttribute(
		"data-is-home",
		"true",
	);
	await expect(
		page.locator('#navbar-links-container a[href="/"]'),
	).toHaveAttribute("aria-current", "page");

	await page.locator('#navbar-links-container a[href="/posts/"]').click();
	await expect(page).toHaveURL(/\/posts\/$/);
	await expect(page.locator("#navbar")).toHaveAttribute(
		"data-is-home",
		"false",
	);
	await expect(
		page.locator('#navbar-links-container a[href="/posts/"]'),
	).toHaveAttribute("aria-current", "page");

	await page.goBack();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.locator("#navbar")).toHaveAttribute(
		"data-is-home",
		"true",
	);
	await expect(
		page.locator('#navbar-links-container a[href="/"]'),
	).toHaveAttribute("aria-current", "page");

	const grid = page.locator("#main-grid");
	await expect(grid).toHaveAttribute(
		"data-shell-strategy",
		"container-content",
	);
	await expect(grid).toHaveAttribute("data-desktop-layout", "content-right");

	const postLink = page
		.locator("#post-list-recent .post-list-card__title")
		.first();
	await expect(postLink).toBeVisible();
	await postLink.click();
	await expect(page).toHaveURL(/\/posts\/.+\/$/);
	await expect(page.locator("#swup-container")).toHaveAttribute(
		"data-navbar-behavior",
		"fixed-visible",
	);
	await expect(page.locator("body")).toHaveClass(/navbar-fixed-visible/);
	await expect(page.locator("#navbar")).toHaveClass(/scrolled/);
	await expect(grid).toHaveAttribute("data-desktop-layout", "content-right");
	await expect(page.locator("#swup-container")).toHaveCount(1);
	await expect(grid).toHaveCount(1);

	await page.goBack();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.locator("#swup-container")).toHaveAttribute(
		"data-navbar-behavior",
		"banner-aware",
	);
	await expect(page.locator("body")).not.toHaveClass(/navbar-fixed-visible/);
	await expect(grid).toHaveAttribute("data-desktop-layout", "content-right");
});
