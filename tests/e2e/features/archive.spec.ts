import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { gotoPage } from "../../support/navigation";

async function waitForCalendar(page: Page) {
	await expect(page.locator("#calendar-widget")).toHaveAttribute(
		"data-calendar-ready",
		"true",
	);
	await page.evaluate(
		() =>
			new Promise<void>((resolve) => {
				let lastScrollY = window.scrollY;
				let lastMovementAt = performance.now();
				const startedAt = performance.now();
				const check = () => {
					const nextScrollY = window.scrollY;
					if (Math.abs(nextScrollY - lastScrollY) >= 1)
						lastMovementAt = performance.now();
					lastScrollY = nextScrollY;
					if (
						performance.now() - lastMovementAt >= 500 ||
						performance.now() - startedAt > 5000
					) {
						resolve();
						return;
					}
					requestAnimationFrame(check);
				};
				requestAnimationFrame(check);
			}),
	);
}

async function settleTooltip(page: Page) {
	await page.locator("#calendar-tooltip").evaluate(async (element) => {
		await Promise.all(
			element
				.getAnimations()
				.map((animation) => animation.finished.catch(() => undefined)),
		);
	});
}

test("archive filters compose with calendar year, month, and day selection", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoPage(page, "/archives/");
	await waitForCalendar(page);
	const solarTermDay = page
		.locator(".archive-calendar__day.has-solar-term")
		.first();
	await expect(
		solarTermDay.locator(".archive-calendar__day-meta"),
	).not.toBeEmpty();
	await expect(
		solarTermDay.locator(".archive-calendar__day-meta"),
	).toHaveClass(/is-term/);
	await expect(page.getByText("点击日期查看农历与当日更新")).toHaveCount(0);
	await expect(page.getByText("按年份和日期回看文章。")).toHaveCount(0);
	await expect(
		page.locator("#calendar-month-summary [data-month]"),
	).toHaveCount(2);
	const todayCell = page.locator(".archive-calendar__day.is-today");
	if (await todayCell.count()) await expect(todayCell).toContainText("今");
	expect(
		await page
			.locator(".archive-calendar__day")
			.evaluateAll((cells) =>
				cells.every((cell) => cell instanceof HTMLButtonElement),
			),
	).toBe(true);
	await expect(
		page.locator(".archive-calendar__day").first(),
	).toHaveJSProperty("tagName", "BUTTON");
	await gotoPage(page, "/archives/?month=2026-08");
	await waitForCalendar(page);
	await expect(
		page
			.locator(
				'.archive-calendar__day.has-posts [data-local-icon="material-symbols:post-add-rounded"]',
			)
			.first(),
	).toBeVisible();
	const browsablePeriod = await page
		.locator("#calendar-current-period")
		.textContent();
	await page.locator("#prev-month-btn").click();
	await expect(page.locator("#calendar-current-period")).not.toHaveText(
		browsablePeriod ?? "",
	);
	await page.locator("#next-month-btn").click();
	await expect(page.locator("#calendar-current-period")).toHaveText(
		browsablePeriod ?? "",
	);
	const calendar = page.locator(".archive-calendar__body");
	const periodSummary = page.locator(".archive-calendar__period-summary");
	await expect(calendar).toBeVisible();
	await expect(periodSummary).toBeVisible();
	await expect(page.locator(".archive-calendar__explorer")).toHaveCSS(
		"display",
		"grid",
	);
	const calendarBounds = await calendar.boundingBox();
	const summaryBounds = await periodSummary.boundingBox();
	expect(calendarBounds).not.toBeNull();
	expect(summaryBounds).not.toBeNull();
	expect(summaryBounds!.x).toBeGreaterThan(calendarBounds!.x);
	await expect(
		page.locator("#calendar-year-summary .archive-calendar__year-link"),
	).toHaveCount(3);
	await gotoPage(page, "/archives/");
	await waitForCalendar(page);

	const support = page.getByRole("complementary", { name: "归档发现" });
	const categoryLink = support
		.locator(".archive-discovery__categories a")
		.first();
	const categoryHref = await categoryLink.getAttribute("href");
	expect(categoryHref).toMatch(/^\/archives\/\?category=/);
	await categoryLink.click();
	await expect(page).toHaveURL(/\/archives\/\?category=/);
	await expect(
		page.locator(".archive-hero__filter-chip").first(),
	).toContainText("分类：");
	await expect(page.locator(".archive-timeline__post").first()).toBeVisible();
	await expect(page.locator(".archive-timeline")).toHaveCSS(
		"display",
		"grid",
	);
	await expect(page.locator(".archive-timeline__posts").first()).toHaveCSS(
		"display",
		"grid",
	);

	const tagLink = support.locator(".archive-discovery__tags a").first();
	await tagLink.click();
	await expect(page).toHaveURL(/\/archives\/\?(?=.*category=)(?=.*tag=)/);
	await expect(page.locator(".archive-hero__filter-chip")).toHaveCount(2);

	const search = page.getByRole("searchbox", { name: "搜索归档文章" });
	await search.fill("测试");
	await search.press("Enter");
	await expect(page).toHaveURL(/q=%E6%B5%8B%E8%AF%95/);
	await expect(page.locator(".archive-hero__filter-chip")).toHaveCount(3);
	await expect(page.locator(".archive-timeline__post").first()).toBeVisible();

	await page
		.locator('.archive-hero__filter-chip[data-filter-key="category"]')
		.click();
	await expect(page).not.toHaveURL(/category=/);
	await expect(page).toHaveURL(/tag=/);
	await expect(page).toHaveURL(/q=/);
	await expect(page.locator(".archive-hero__filter-chip")).toHaveCount(2);
	await page.locator("#archive-hero-clear").click();
	await expect(page).toHaveURL(/\/archives\/$/);

	await gotoPage(page, "/archives/");
	await waitForCalendar(page);
	await page.locator('#calendar-year-summary [data-year="2024"]').click();
	await expect(page).toHaveURL(/\/archives\/$/);
	await expect(page.locator("#calendar-current-period")).toHaveText(
		"2024年7月",
	);
	await expect(page.locator(".archive-timeline__year-heading h2")).toHaveText(
		["2026", "2025", "2024"],
	);
	await expect(
		page.locator('#calendar-month-summary [data-month="2024-07"]'),
	).toBeVisible();
	await expect(
		page.locator("#calendar-month-summary [data-month]"),
	).toHaveCount(1);

	await page.locator('#calendar-year-summary [data-year="2024"]').click();
	await expect(page).toHaveURL(/\/archives\/$/);
	await expect(page.locator("#calendar-current-period")).toHaveText(
		"2024年7月",
	);
	await expect(page.locator(".archive-timeline__year-heading h2")).toHaveText(
		["2026", "2025", "2024"],
	);

	await page
		.locator('#calendar-month-summary [data-month="2024-07"]')
		.click();
	await expect(page).toHaveURL(/month=2024-07/);
	await expect(page).not.toHaveURL(/year=/);
	await expect(page.locator(".archive-timeline__year-heading h2")).toHaveText(
		["2024"],
	);

	await page.locator('#calendar-year-summary [data-year="2025"]').click();
	await expect(page).toHaveURL(/month=2024-07/);
	await expect(page.locator("#calendar-current-period")).toHaveText(
		"2025年1月",
	);
	await expect(page.locator(".archive-timeline__year-heading h2")).toHaveText(
		["2024"],
	);

	await gotoPage(page, "/archives/?month=2026-08");
	await waitForCalendar(page);
	const day = page.locator(".archive-calendar__day.has-posts").first();
	await expect(day).toHaveJSProperty("tagName", "BUTTON");
	await expect(day.locator(".archive-calendar__day-mark-count")).toHaveText(
		/^×\d+$/,
	);
	await expect(
		day.locator(
			'.archive-calendar__day-mark [data-local-icon="material-symbols:post-add-rounded"]',
		),
	).toBeVisible();
	const emptyDate = page
		.locator(".archive-calendar__day:not(.has-posts):not(.is-adjacent)")
		.first();
	await expect(emptyDate).toHaveJSProperty("tagName", "BUTTON");
	await expect(emptyDate).toBeDisabled();
	const tooltip = page.locator("#calendar-tooltip");
	await expect(tooltip).toBeHidden();
	await day.click();
	await expect(tooltip).toBeVisible();
	await settleTooltip(page);
	await expect(tooltip).toHaveAttribute("role", "tooltip");
	await expect(page.locator("#calendar-tooltip-posts")).toBeVisible();
	await expect(
		page.locator(".archive-calendar__day.is-selected"),
	).toHaveAttribute("data-date", (await day.getAttribute("data-date"))!);
	await page.locator("#calendar-tooltip-close").click();
	await expect(tooltip).toBeHidden();
	await day.click();
	await expect(tooltip).toBeVisible();
	await settleTooltip(page);
	await expect(
		tooltip.locator(".archive-calendar__tooltip-post").first(),
	).toBeVisible();
	await expect(
		tooltip.locator(".archive-calendar__tooltip-lunar"),
	).not.toBeEmpty();
	const dailyLink = page.locator("#calendar-day-archive-link");
	await expect(dailyLink).toBeVisible();
	await expect(dailyLink).toHaveAttribute(
		"href",
		/^\/archives\/\?date=\d{4}-\d{2}-\d{2}#archive-timeline$/,
	);
	await dailyLink.click();
	await expect(page).toHaveURL(/date=\d{4}-\d{2}-\d{2}/);
	await expect(page.locator(".archive-hero__filter-chip")).toHaveCount(1);
	await expect(
		page.locator(".archive-calendar__day.is-selected"),
	).toHaveAttribute("data-date", /^\d{4}-\d{2}-\d{2}$/);
	await expect(page.locator("#calendar-tooltip")).toBeVisible();
	await page.locator("#archive-hero-clear").click();
	await expect(page).toHaveURL(/\/archives\/$/);

	await page.setViewportSize({ width: 390, height: 844 });
	await gotoPage(page, "/archives/?month=2026-08");
	await waitForCalendar(page);
	const mobileDay = page.locator(".archive-calendar__day.has-posts").first();
	await mobileDay.scrollIntoViewIfNeeded();
	await mobileDay.click();
	await settleTooltip(page);
	const tooltipBounds = await page.locator("#calendar-tooltip").boundingBox();
	expect(tooltipBounds).not.toBeNull();
	expect(tooltipBounds!.x).toBeGreaterThanOrEqual(0);
	expect(tooltipBounds!.x + tooltipBounds!.width).toBeLessThanOrEqual(390);
	expect(tooltipBounds!.y).toBeGreaterThanOrEqual(0);
	expect(tooltipBounds!.y + tooltipBounds!.height).toBeLessThanOrEqual(844);
});

test("SSR calendar dates remain usable when the static JSON request fails", async ({
	page,
}) => {
	await page.route("**/api/archive-calendar.json**", (route) =>
		route.fulfill({
			status: 503,
			contentType: "application/json",
			body: "{}",
		}),
	);
	await gotoPage(page, "/archives/");
	await expect(page.locator("#calendar-widget")).toHaveAttribute(
		"data-calendar-ready",
		"true",
	);
	await expect(page.locator("#calendar-widget")).toHaveAttribute(
		"data-calendar-fallback",
		"static",
	);
	await expect(page.locator("#calendar-fallback-status")).toBeVisible();

	const dateButton = page
		.locator(".archive-calendar__day:not([disabled])")
		.first();
	const dateKey = await dateButton.getAttribute("data-date");
	expect(dateKey).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
	await dateButton.click();
	await expect(page).toHaveURL(new RegExp(`date=${dateKey}`));
	await expect(page.locator(".archive-timeline")).toBeVisible();
});

test("archive hover states keep their hit areas stationary", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoPage(page, "/archives/");
	await waitForCalendar(page);

	const selectors = [
		".archive-calendar__day.has-posts",
		".archive-calendar__month-link",
		".archive-calendar__year-link",
		".archive-calendar__year-scroll:not([hidden])",
		".archive-timeline__post",
	];

	for (const selector of selectors) {
		const target = page.locator(selector).first();
		if (!(await target.isVisible())) continue;

		await target.scrollIntoViewIfNeeded();
		const boundsBefore = await target.boundingBox();
		expect(boundsBefore).not.toBeNull();
		await target.hover({
			position: {
				x: Math.max(1, boundsBefore!.width - 6),
				y: Math.max(0, boundsBefore!.height / 2),
			},
		});
		await expect(target).toHaveCSS("transform", "none");
		const boundsAfter = await target.boundingBox();
		expect(boundsAfter).toEqual(boundsBefore);
	}
});
