import { expect, test, type Page } from "@playwright/test";
import { E2E_POSTS } from "../../support/content-fixtures";
import { gotoPage } from "../../support/navigation";

async function expectStationaryHoverTarget(page: Page, selector: string) {
	const target = page.locator(selector).first();
	await expect(
		target,
		`expected a visible hover target for ${selector}`,
	).toBeVisible();

	await target.scrollIntoViewIfNeeded();
	const boundsBefore = await target.boundingBox();
	expect(boundsBefore).not.toBeNull();
	await target.hover({
		position: {
			x: Math.max(1, boundsBefore!.width - 6),
			y: Math.max(1, boundsBefore!.height / 2),
		},
	});
	expect(await target.boundingBox()).toEqual(boundsBefore);
}

test("secondary pages render one page hero in main content", async ({
	page,
}) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 375, height: 812 });
	const routes = [
		"/posts/",
		"/categories/",
		"/archives/",
		"/about/",
		"/friends/",
		"/diary/",
		"/albums/",
		"/guestbook/",
		"/rss/",
		"/atom/",
	];
	const pageSpecificHeroes: Record<string, string> = {
		"/archives/": "archive",
		"/about/": "about",
		"/diary/": "diary",
		"/albums/": "albums",
		"/guestbook/": "guestbook",
		"/rss/": "feed",
		"/atom/": "feed",
	};
	for (const route of routes) {
		const response = await page.goto(route, {
			waitUntil: "domcontentloaded",
		});
		expect(response?.ok(), route).toBe(true);
		const main = page.locator(".page-main-content");
		const hero = main.locator("[data-page-hero]");
		await expect(hero, route).toHaveCount(1);
		await expect(main.locator("h1"), route).toHaveCount(1);
		await expect(hero.locator("h1"), route).toBeVisible();
		if (pageSpecificHeroes[route]) {
			await expect(hero, route).toHaveAttribute(
				"data-page-hero",
				pageSpecificHeroes[route],
			);
		} else {
			await expect(hero, route).toHaveClass(/listing-hero/);
		}
	}
});

test("feed heroes expose working subscription URLs and copy controls", async ({
	page,
	context,
}) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await page.setViewportSize({ width: 375, height: 812 });
	for (const kind of ["rss", "atom"]) {
		await gotoPage(page, `/${kind}/`);
		const hero = page.locator('[data-page-hero="feed"]');
		const address = await hero.getByRole("link").getAttribute("href");
		expect(address).toMatch(new RegExp(`/${kind}\\.xml$`));
		await hero.locator(`#copy-${kind}-btn`).click();
		await expect(hero.getByRole("status")).toHaveText("已复制订阅地址。");
		expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
			address,
		);
	}
});

test("design tokens and patterns preserve page contracts", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await gotoPage(page, "/");

	const lightTokens = await page.evaluate(() => {
		const styles = getComputedStyle(document.documentElement);
		return {
			surface: styles.getPropertyValue("--surface-page").trim(),
			text: styles.getPropertyValue("--text-primary").trim(),
			reading: styles.getPropertyValue("--width-reading").trim(),
		};
	});
	expect(lightTokens).toEqual({
		surface: expect.any(String),
		text: expect.any(String),
		reading: "48rem",
	});
	expect(lightTokens.surface).not.toBe("");
	expect(lightTokens.text).not.toBe("");

	const profileCard = page.locator(".profile-card");
	await page.evaluate(() => {
		document.body.classList.add("wallpaper-full");
		document.documentElement.style.setProperty(
			"--card-transparent-opacity",
			"0.35",
		);
	});
	await expect
		.poll(() =>
			profileCard.evaluate(
				(node) => getComputedStyle(node).backgroundColor,
			),
		)
		.toContain("0.35");

	await gotoPage(page, "/archives/");
	await expect(page.locator("panel-card").first()).toHaveClass(
		/ds-surface-card/,
	);
	await expect(page.locator("#search-panel")).toHaveClass(
		/ds-surface-raised/,
	);
	await expect(page.locator("#display-setting")).toHaveClass(
		/ds-surface-raised/,
	);

	const darkSurface = await page.evaluate(() => {
		document.documentElement.classList.add("dark");
		return getComputedStyle(document.documentElement)
			.getPropertyValue("--surface-page")
			.trim();
	});
	expect(darkSurface).not.toBe(lightTokens.surface);

	await gotoPage(page, E2E_POSTS.writing.path);
	const article = page.locator(".post-detail__article");
	const readingFlow = page.locator(".post-detail__content");
	await expect(article).toHaveClass(/ds-surface-card/);
	await expect(readingFlow).toHaveClass(/ds-reading-flow/);

	const normalSurface = await article.evaluate((node) => {
		document.body.classList.remove(
			"wallpaper-transparent",
			"wallpaper-full",
		);
		const styles = getComputedStyle(node);
		return {
			background: styles.backgroundColor,
			radius: styles.borderRadius,
		};
	});
	expect(normalSurface.background).not.toBe("rgba(0, 0, 0, 0)");
	expect(normalSurface.radius).not.toBe("0px");

	const wallpaperSurface = await article.evaluate((node) => {
		document.body.classList.add("wallpaper-full");
		const styles = getComputedStyle(node);
		return {
			background: styles.backgroundColor,
			blur: styles.backdropFilter,
			radius: styles.borderRadius,
		};
	});
	expect(wallpaperSurface.background).not.toBe("rgba(0, 0, 0, 0)");
	expect(wallpaperSurface.blur).toContain("blur");
	expect(wallpaperSurface.radius).not.toBe("0px");

	await page.evaluate(() => {
		document.body.classList.add("wallpaper-full");
		document.documentElement.style.setProperty(
			"--card-transparent-opacity",
			"0.35",
		);
	});
	await expect
		.poll(() =>
			article.evaluate((node) => getComputedStyle(node).backgroundColor),
		)
		.toContain("0.35");

	const widthContract = await readingFlow.evaluate((node) => {
		const rootSize = Number.parseFloat(
			getComputedStyle(document.documentElement).fontSize,
		);
		return {
			reading: node.getBoundingClientRect().width,
			readingLimit: 52 * rootSize,
			wide:
				document
					.querySelector(".expressive-code")
					?.getBoundingClientRect().width ?? 0,
			wideLimit: 52 * rootSize,
			overflow: document.documentElement.scrollWidth - window.innerWidth,
		};
	});
	expect(widthContract.reading).toBeLessThanOrEqual(
		widthContract.readingLimit + 1,
	);
	expect(widthContract.wide).toBeLessThanOrEqual(widthContract.wideLimit + 1);
	expect(widthContract.overflow).toBeLessThanOrEqual(0);

	await gotoPage(page, "/archives/");
	await expect(page.locator("body")).not.toHaveClass(/is-home|is-post/);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth,
		),
	).toBeLessThanOrEqual(0);
});

test("interactive hover feedback keeps hit areas stationary across pages", async ({
	page,
}) => {
	test.setTimeout(90_000);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 1440, height: 900 });

	const pageTargets = [
		{
			route: "/",
			selectors: [".post-list-card__cover"],
		},
		{
			route: "/posts/",
			selectors: [".post-list-card__cover", ".post-list-card__tag"],
		},
		{
			route: "/categories/",
			selectors: [".category-hub-card", ".category-hub-card__cover"],
		},
		{
			route: "/friends/",
			selectors: [".friend-card", ".filter-tag"],
		},
		{
			route: "/albums/",
			selectors: [".album-card"],
		},
		{
			route: "/albums/AcgExample/",
			selectors: [".gallery-photo-card a"],
		},
		{
			route: "/diary/",
			selectors: [".moment-card"],
		},
		{
			route: "/archives/",
			selectors: [
				".archive-calendar__day.has-posts",
				".archive-calendar__month-link",
				".archive-calendar__year-link",
				".archive-timeline__post",
			],
		},
	];

	for (const { route, selectors } of pageTargets) {
		await gotoPage(page, route);
		for (const selector of selectors) {
			await expectStationaryHoverTarget(page, selector);
		}
	}
});
