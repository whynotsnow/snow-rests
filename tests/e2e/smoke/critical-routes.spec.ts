import { expect, test } from "@playwright/test";
import { gotoPage } from "../../support/navigation";

test("home page renders", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));

	const response = await gotoPage(page, "/");

	expect(response?.ok()).toBe(true);
	await expect(page).toHaveTitle(/雪有所驻，思有所栖，事有所存/);
	await expect(page.locator("body")).toContainText("怎么不下雪");
	expect(errors).toEqual([]);
});
