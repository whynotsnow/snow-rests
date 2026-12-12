import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const rootDir = path.resolve(import.meta.dirname, "../../..");

describe("build preparation entrypoints", () => {
	it("prepares content and fonts before every Astro runtime", () => {
		const packageJson = JSON.parse(
			fs.readFileSync(path.join(rootDir, "package.json"), "utf8"),
		) as { scripts: Record<string, string> };

		expect(packageJson.scripts["content:prepare"]).toBe(
			"node scripts/prepare-content.mjs",
		);
		expect(packageJson.scripts["dev-content:prepare"]).toBe(
			"node scripts/prepare-dev-content.mjs",
		);
		expect(packageJson.scripts["sync-content"]).toBe(
			"pnpm content:prepare",
		);
		expect(packageJson.scripts["font:prepare"]).toBe(
			"node scripts/fonts/index.mjs",
		);
		for (const [script, internalScript] of [
			["build", "build:internal"],
			["build:astro", "build:astro:internal"],
			["build:dev-content", "build:dev-content:internal"],
		] as const) {
			expect(packageJson.scripts[script]).toContain(
				`node scripts/build-with-snow-datasets.mjs ${internalScript}`,
			);
			const command = packageJson.scripts[internalScript];
			expect(command).not.toContain("|| true");
			expect(command.indexOf("pnpm content:prepare")).toBeLessThan(
				command.indexOf("pnpm font:prepare"),
			);
			expect(command.indexOf("pnpm font:prepare")).toBeLessThan(
				command.indexOf("astro "),
			);
		}
		for (const script of ["dev", "dev:prod-content", "start"]) {
			const command = packageJson.scripts[script];
			expect(command).not.toContain("|| true");
			expect(command.indexOf("pnpm content:prepare")).toBeLessThan(
				command.indexOf("pnpm font:prepare"),
			);
			expect(command.indexOf("pnpm font:prepare")).toBeLessThan(
				command.indexOf("astro "),
			);
		}
		expect(packageJson.scripts["dev"]).toContain(
			"pnpm dev-content:prepare",
		);
		expect(packageJson.scripts["dev"]).toContain(
			"BLOG_CONTENT_MODE=development SNOW_RESTS_DATASET_SNAPSHOT_TARGET=local astro dev --host",
		);
		expect(packageJson.scripts["build:dev-content:internal"]).toContain(
			"pnpm dev-content:prepare",
		);
		expect(packageJson.scripts["build:dev-content:internal"]).toContain(
			"BLOG_CONTENT_MODE=development astro build",
		);
		expect(packageJson.scripts["dev:prod-content"]).toContain(
			"BLOG_CONTENT_MODE=production SNOW_RESTS_DATASET_SNAPSHOT_TARGET=local astro dev --host",
		);

		const playwrightConfig = fs.readFileSync(
			path.join(rootDir, "playwright.config.ts"),
			"utf8",
		);
		expect(playwrightConfig).toContain("BLOG_CONTENT_MODE=test");
		expect(playwrightConfig).toContain(
			"SNOW_RESTS_DATASET_RUNTIME_REVALIDATION=true",
		);
		expect(playwrightConfig).toContain(
			"pnpm content:prepare && BLOG_CONTENT_MODE=test pnpm font:prepare && BLOG_CONTENT_MODE=test SNOW_RESTS_DATASET_RUNTIME_REVALIDATION=true astro dev",
		);
		expect(playwrightConfig).not.toContain("sync-content.js || true");
	});
});
