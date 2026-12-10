import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

/** @typedef {{ lcp: number | null, cls: number, eventDurations: number[] }} SnapshotBenchmarkState */
/** @typedef {Window & { __snapshotBenchmark: SnapshotBenchmarkState }} SnapshotBenchmarkWindow */
/** @typedef {PerformanceEntry & { hadRecentInput?: boolean, value?: number, interactionId?: number, duration?: number }} SnapshotMetricEntry */

const defaultRoutes = [
	{ name: "article", path: "/posts/markdown-writing/" },
	{ name: "home", path: "/" },
	{ name: "categories", path: "/categories/" },
	{ name: "calendar", path: "/archives/" },
];

const viewports = {
	desktop: { width: 1365, height: 900, isMobile: false, hasTouch: false },
	mobile: { width: 390, height: 844, isMobile: true, hasTouch: true },
};

function parseArguments(args) {
	const options = { runs: 10, output: "" };
	for (let index = 0; index < args.length; index += 1) {
		const argument = args[index];
		if (argument === "--help" || argument === "-h") {
			options.help = true;
			continue;
		}
		if (
			![
				"--baseline",
				"--candidate",
				"--runs",
				"--output",
				"--routes",
			].includes(argument)
		)
			throw new Error(`Unknown option: ${argument}`);
		const value = args[index + 1];
		if (!value || value.startsWith("--"))
			throw new Error(`Missing value for ${argument}`);
		options[argument.slice(2)] = value;
		index += 1;
	}
	if (options.help) return options;
	if (!options.baseline || !options.candidate)
		throw new Error("Both --baseline and --candidate URLs are required.");
	options.runs = Number(options.runs);
	if (!Number.isSafeInteger(options.runs) || options.runs < 1)
		throw new Error("--runs must be a positive integer.");
	for (const key of ["baseline", "candidate"]) {
		const url = new URL(options[key]);
		if (!["http:", "https:"].includes(url.protocol))
			throw new Error(`${key} URL must use HTTP or HTTPS.`);
		options[key] = url.origin;
	}
	options.routes = options.routes
		? options.routes.split(",").map((route) => route.trim())
		: defaultRoutes.map((route) => route.name);
	const knownRoutes = new Set(defaultRoutes.map((route) => route.name));
	if (options.routes.some((route) => !knownRoutes.has(route)))
		throw new Error(
			`--routes must contain: ${[...knownRoutes].join(", ")}`,
		);
	return options;
}

function percentile(values, ratio) {
	if (!values.length) return null;
	const sorted = [...values].sort((left, right) => left - right);
	return sorted[Math.ceil(ratio * sorted.length) - 1];
}

function summarize(results) {
	const groups = new Map();
	for (const result of results) {
		if (result.error) continue;
		const key = `${result.target}/${result.viewport}/${result.route}`;
		const group = groups.get(key) ?? [];
		group.push(result);
		groups.set(key, group);
	}
	return [...groups].map(([group, entries]) => {
		const values = (selector) =>
			entries
				.map(selector)
				.filter(
					(value) =>
						typeof value === "number" && Number.isFinite(value),
				);
		const stats = (selector) => {
			const selected = values(selector);
			return {
				n: selected.length,
				median: percentile(selected, 0.5),
				p75: percentile(selected, 0.75),
			};
		};
		return {
			group,
			count: entries.length,
			ttfbMs: stats((entry) => entry.navigation?.ttfbMs),
			fcpMs: stats((entry) => entry.navigation?.fcpMs),
			lcpMs: stats((entry) => entry.navigation?.lcpMs),
			cls: stats((entry) => entry.navigation?.cls),
			requests: stats((entry) => entry.requestCount),
			mockedProviderRequests: stats(
				(entry) => entry.mockedProviderRequests,
			),
			sameOriginBytes: stats(
				(entry) => entry.navigation?.sameOriginBytes,
			),
			statsReadyMs: stats((entry) => entry.feature?.statsReadyMs),
			musicReadyMs: stats((entry) => entry.feature?.music?.readyMs),
			searchReadyMs: stats((entry) => entry.feature?.search?.readyMs),
			swupForwardMs: stats(
				(entry) => entry.feature?.swup?.forwardReadyMs,
			),
			swupRestoreMs: stats((entry) => entry.feature?.swup?.backRestoreMs),
			swupClientSide: stats((entry) =>
				entry.feature?.swup?.clientSide ? 1 : 0,
			),
		};
	});
}

async function measurePage(browser, target, viewport, route, run) {
	const context = await browser.newContext({
		viewport: { width: viewport.width, height: viewport.height },
		deviceScaleFactor: 1,
		isMobile: viewport.isMobile,
		hasTouch: viewport.hasTouch,
		serviceWorkers: "block",
		reducedMotion: "reduce",
	});
	const page = await context.newPage();
	const session = await context.newCDPSession(page);
	await session.send("Network.enable");
	await session.send("Network.emulateNetworkConditions", {
		offline: false,
		latency: 150,
		downloadThroughput: (1600 * 1024) / 8,
		uploadThroughput: (750 * 1024) / 8,
		connectionType: "cellular3g",
	});
	let requestCount = 0;
	let failedRequests = 0;
	let mockedProviderRequests = 0;
	await page.route("**/*", async (handler) => {
		const url = new URL(handler.request().url());
		if (url.hostname === "meting.whynotsnow.com") {
			mockedProviderRequests += 1;
			await handler.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify([
					{
						id: 101,
						name: "Benchmark Track One",
						artist: "Benchmark Artist",
						pic: "/assets/benchmark-cover.jpg",
						url: "https://audio.invalid/benchmark-one.mp3",
						duration: 180,
					},
					{
						id: 102,
						name: "Benchmark Track Two",
						artist: "Benchmark Artist",
						pic: "/assets/benchmark-cover.jpg",
						url: "https://audio.invalid/benchmark-two.mp3",
						duration: 210,
					},
				]),
			});
			return;
		}
		if (url.origin !== target.url) {
			await handler.abort();
			return;
		}
		await handler.continue();
	});
	page.on("request", (request) => {
		if (new URL(request.url()).origin === target.url) requestCount += 1;
	});
	page.on("requestfailed", (request) => {
		if (new URL(request.url()).origin === target.url) failedRequests += 1;
	});
	await page.addInitScript(() => {
		const statsCalls = [];
		const statsFixture = {
			getPageStats: async (path) => {
				statsCalls.push(path);
				return { pageviews: 321, visitors: 123, visits: 234 };
			},
			getSiteStats: async () => ({
				pageviews: 75_606,
				visitors: 240,
				visits: 900,
			}),
			clearCache: () => {},
		};
		Object.defineProperty(window, "__snapshotStatsCalls", {
			configurable: true,
			value: statsCalls,
		});
		Object.defineProperty(window, "umamiStats", {
			configurable: true,
			get: () => statsFixture,
			set: () => {},
		});
		const benchmarkWindow = /** @type {SnapshotBenchmarkWindow} */ (
			/** @type {unknown} */ (window)
		);
		benchmarkWindow.__snapshotBenchmark = {
			lcp: null,
			cls: 0,
			eventDurations: [],
		};
		try {
			new PerformanceObserver((list) => {
				const last = list.getEntries().at(-1);
				if (last)
					benchmarkWindow.__snapshotBenchmark.lcp = last.startTime;
			}).observe({ type: "largest-contentful-paint", buffered: true });
			new PerformanceObserver((list) => {
				for (const rawEntry of list.getEntries()) {
					const entry = /** @type {SnapshotMetricEntry} */ (rawEntry);
					if (!entry.hadRecentInput)
						benchmarkWindow.__snapshotBenchmark.cls +=
							entry.value ?? 0;
				}
			}).observe({ type: "layout-shift", buffered: true });
			new PerformanceObserver((list) => {
				for (const rawEntry of list.getEntries()) {
					const entry = /** @type {SnapshotMetricEntry} */ (rawEntry);
					if (entry.interactionId)
						benchmarkWindow.__snapshotBenchmark.eventDurations.push(
							entry.duration ?? 0,
						);
				}
			}).observe(
				/** @type {PerformanceObserverInit & { durationThreshold: number }} */ ({
					type: "event",
					buffered: true,
					durationThreshold: 16,
				}),
			);
		} catch {
			// 不支持 PerformanceObserver 的旧浏览器保留空指标。
		}
	});

	const startedAt = Date.now();
	try {
		const response = await page.goto(`${target.url}${route.path}`, {
			waitUntil: "domcontentloaded",
			timeout: 60_000,
		});
		const responseStatus = response?.status() ?? null;
		const serverHtml = await response?.text().catch(() => "");
		await page.waitForLoadState("load", { timeout: 5_000 }).catch(() => {});
		await page.waitForTimeout(700);

		const navigation = await page.evaluate(() => {
			const nav = /** @type {PerformanceNavigationTiming | undefined} */ (
				performance.getEntriesByType("navigation")[0]
			);
			const fcp = performance
				.getEntriesByType("paint")
				.find((entry) => entry.name === "first-contentful-paint");
			const snapshotNode = document.getElementById(
				"snow-base-build-dataset-snapshot",
			);
			let snapshot = null;
			try {
				snapshot = snapshotNode
					? JSON.parse(snapshotNode.textContent || "{}")
					: null;
			} catch {
				// Invalid embedded data is reflected as unavailable metadata.
			}
			const resources = /** @type {PerformanceResourceTiming[]} */ (
				performance.getEntriesByType("resource")
			);
			const benchmarkWindow = /** @type {SnapshotBenchmarkWindow} */ (
				/** @type {unknown} */ (window)
			);
			const article = /** @type {HTMLElement | null} */ (
				document.querySelector(".umami-page-views")
			);
			return {
				ttfbMs: nav ? nav.responseStart - nav.requestStart : null,
				fcpMs: fcp?.startTime ?? null,
				lcpMs: benchmarkWindow.__snapshotBenchmark.lcp,
				cls: benchmarkWindow.__snapshotBenchmark.cls,
				sameOriginBytes: resources
					.filter((entry) => entry.name.startsWith(location.origin))
					.reduce(
						(sum, entry) => sum + (entry.encodedBodySize || 0),
						0,
					),
				snapshotVersion: snapshot?.dataVersion ?? null,
				snapshotArticleCount: Object.keys(snapshot?.articles || {})
					.length,
				snapshotSiteKeys: Object.keys(snapshot?.site || {}),
				statsInitialText:
					document
						.querySelector(".page-views-display")
						?.textContent?.trim() ?? null,
				statsHasSnapshot: article?.dataset.hasInitialStats === "true",
			};
		});
		const initialHtml = serverHtml.match(
			/data-has-initial-stats=["']true["']/u,
		);
		const embeddedSnapshot = serverHtml.match(
			/<script[^>]+id=["']snow-base-build-dataset-snapshot["'][^>]*>([\s\S]*?)<\/script>/u,
		);
		let embeddedSnapshotSummary = null;
		try {
			const value = embeddedSnapshot
				? JSON.parse(embeddedSnapshot[1])
				: null;
			embeddedSnapshotSummary = value
				? {
						dataVersion: value.dataVersion ?? null,
						articleCount: Object.keys(value.articles || {}).length,
						siteKeys: Object.keys(value.site || {}),
					}
				: null;
		} catch {
			embeddedSnapshotSummary = { parseError: true };
		}

		let feature = {};
		if (route.name === "article") {
			await page
				.waitForFunction(
					() =>
						/浏览量\s+\d/u.test(
							document.querySelector(".page-views-display")
								?.textContent || "",
						),
					null,
					{ timeout: 2_000 },
				)
				.catch(() => {});
			feature = await page.evaluate(() => ({
				statsHasSnapshot:
					/** @type {HTMLElement | null} */ (
						document.querySelector(".umami-page-views")
					)?.dataset.hasInitialStats === "true",
				statsText:
					document
						.querySelector(".page-views-display")
						?.textContent?.trim() ?? null,
				statsReadyMs: /浏览量\s+\d/u.test(
					document.querySelector(".page-views-display")
						?.textContent || "",
				)
					? performance.now()
					: null,
			}));
		} else if (route.name === "home") {
			await page
				.locator(".activity-center__dialog-close")
				.click({ timeout: 1_000 })
				.catch(() => {});
			await page
				.getByRole("button", { name: "动态中心" })
				.click({ timeout: 1_000 })
				.catch(() => {});
			const musicStarted = await page.evaluate(() => performance.now());
			const expand = page
				.getByRole("button", { name: "展开音乐播放器" })
				.first();
			if (await expand.count())
				await expand.click({ timeout: 3_000 }).catch(() => {});
			await page.waitForTimeout(250);
			const expandMini = page
				.getByRole("button", { name: "展开音乐播放器" })
				.first();
			if (await expandMini.count())
				await expandMini.click({ timeout: 3_000 }).catch(() => {});
			await page
				.locator(".expanded-player")
				.waitFor({ state: "visible", timeout: 3_000 })
				.catch(() => {});
			const playlistToggle = page
				.getByRole("button", { name: "播放列表" })
				.first();
			if (await playlistToggle.count())
				await playlistToggle.click({ timeout: 3_000 }).catch(() => {});
			await page
				.locator(".playlist-panel .playlist-item")
				.first()
				.waitFor({ state: "visible", timeout: 5_000 })
				.catch(() => {});
			const music = await page.evaluate(
				(initialAt) => ({
					readyMs: document.querySelector(
						".playlist-panel .playlist-item",
					)
						? performance.now() - initialAt
						: null,
					trackCount: document.querySelectorAll(
						".playlist-panel .playlist-item",
					).length,
					audio: [...document.querySelectorAll("audio")].map(
						(element) => ({
							src: element.getAttribute("src"),
							preload: element.getAttribute("preload"),
						}),
					),
				}),
				musicStarted,
			);

			const searchStarted = await page.evaluate(() => performance.now());
			if (viewport.name === "mobile") {
				await page
					.locator("#search-switch")
					.click({ timeout: 1_000 })
					.catch(() => {});
				await page
					.locator("#search-panel")
					.waitFor({ state: "visible", timeout: 2_000 })
					.catch(() => {});
				await page
					.locator("#search-panel input.search-input")
					.fill("输入网址", { timeout: 2_000 })
					.catch(() => {});
			} else {
				await page
					.locator("#search-bar")
					.hover({ timeout: 1_000 })
					.catch(() => {});
				await page
					.locator("#search-input-desktop")
					.fill("输入网址", { timeout: 1_000 })
					.catch(() => {});
			}
			await page
				.locator(".search-result")
				.first()
				.waitFor({ state: "visible", timeout: 10_000 })
				.catch(() => {});
			const search = await page.evaluate(
				(initialAt) => ({
					readyMs: document.querySelector(".search-result")
						? performance.now() - initialAt
						: null,
					resultCount:
						document.querySelectorAll(".search-result").length,
					message:
						document
							.querySelector(".search-state")
							?.textContent?.trim() ?? null,
					pagefindRequests: performance
						.getEntriesByType("resource")
						.filter((entry) => entry.name.includes("/pagefind/"))
						.length,
				}),
				searchStarted,
			);

			await page.keyboard.press("Escape").catch(() => {});
			const navigationCountBefore = await page.evaluate(
				() => performance.getEntriesByType("navigation").length,
			);
			const timeOriginBefore = await page.evaluate(
				() => performance.timeOrigin,
			);
			const contentPostLink = page
				.locator('main a[href^="/posts/"]')
				.first();
			const swup = {
				forwardReadyMs: /** @type {number | null} */ (null),
				backRestoreMs: /** @type {number | null} */ (null),
				clientSide: false,
				attempted: false,
				ready: false,
				targetPath: null,
				reachedPost: false,
				restoredHome: false,
			};
			await page
				.waitForFunction(
					() =>
						Boolean(
							/** @type {Window & { swup?: unknown }} */ (window)
								.swup,
						),
					null,
					{ timeout: 10_000 },
				)
				.then(() => {
					swup.ready = true;
				})
				.catch(() => {});
			if (await contentPostLink.count()) {
				swup.attempted = true;
				const postPath = await contentPostLink.getAttribute("href");
				if (postPath) {
					swup.targetPath = postPath;
					const swupStarted = Date.now();
					await contentPostLink
						.click({ timeout: 5_000 })
						.catch(() => {});
					await page
						.waitForURL((url) => url.pathname === postPath, {
							timeout: 8_000,
						})
						.catch(() => {});
					await page
						.locator(".post-detail__title")
						.waitFor({ state: "visible", timeout: 8_000 })
						.catch(() => {});
					const reachedPost = await page.evaluate(
						(path) => location.pathname === path,
						postPath,
					);
					swup.reachedPost = reachedPost;
					if (reachedPost) {
						swup.forwardReadyMs = Date.now() - swupStarted;
						const timeOriginAfterForward = await page.evaluate(
							() => performance.timeOrigin,
						);
						const backStarted = Date.now();
						await page.evaluate(() => history.back());
						await page
							.waitForFunction(
								() =>
									location.pathname === "/" &&
									!document.querySelector(
										".post-detail__title",
									),
								null,
								{ timeout: 8_000 },
							)
							.catch(() => {});
						const restoredHome = await page.evaluate(
							() => location.pathname === "/",
						);
						swup.restoredHome = restoredHome;
						if (restoredHome)
							swup.backRestoreMs = Date.now() - backStarted;
						const timeOriginAfterBack = await page.evaluate(
							() => performance.timeOrigin,
						);
						const navigationCountAfter = await page.evaluate(
							() =>
								performance.getEntriesByType("navigation")
									.length,
						);
						swup.clientSide =
							restoredHome &&
							timeOriginAfterForward === timeOriginBefore &&
							timeOriginAfterBack === timeOriginBefore &&
							navigationCountAfter === navigationCountBefore;
					}
				}
			}
			feature = { music, search, swup };
		} else if (route.name === "categories") {
			feature = await page.evaluate(() => ({
				categoryLinks: document.querySelectorAll(
					'main a[href^="/categories/"]',
				).length,
				articleLinks: document.querySelectorAll(
					'main a[href^="/posts/"]',
				).length,
			}));
		} else if (route.name === "calendar") {
			feature = await page.evaluate(() => {
				const widget = /** @type {HTMLElement | null} */ (
					document.querySelector("#calendar-widget")
				);
				const ready = widget?.dataset.calendarReady === "true";
				return {
					ready,
					readyMs: ready ? performance.now() : null,
					dayCount: document.querySelectorAll(
						".archive-calendar__day",
					).length,
					termCount: document.querySelectorAll(
						".archive-calendar__day.has-solar-term",
					).length,
					postDays: document.querySelectorAll(
						".archive-calendar__day.has-posts",
					).length,
				};
			});
		}

		const interaction = await page.evaluate(() => {
			const benchmarkWindow = /** @type {SnapshotBenchmarkWindow} */ (
				/** @type {unknown} */ (window)
			);
			return {
				maxEventDurationMs:
					benchmarkWindow.__snapshotBenchmark.eventDurations.length >
					0
						? Math.max(
								...benchmarkWindow.__snapshotBenchmark
									.eventDurations,
							)
						: null,
				clsAfterInteractions: benchmarkWindow.__snapshotBenchmark.cls,
			};
		});
		return {
			target: target.name,
			viewport: viewport.name,
			route: route.name,
			iteration: run,
			responseStatus,
			elapsedMs: Date.now() - startedAt,
			requestCount,
			mockedProviderRequests,
			failedRequests,
			navigation,
			initialHtmlHasStats: Boolean(initialHtml),
			embeddedSnapshotSummary,
			feature,
			interaction,
		};
	} catch (error) {
		return {
			target: target.name,
			viewport: viewport.name,
			route: route.name,
			iteration: run,
			requestCount,
			failedRequests,
			error: String(error),
		};
	} finally {
		await context.close();
	}
}

const help = `Usage: node scripts/performance/snapshot-benchmark.mjs --baseline <url> --candidate <url> [--runs 5] [--routes article,home,categories,calendar] [--output <path>]\n\nMeasures article stats, home music/search, category index, and archive calendar on desktop and mobile. Each run uses a fresh browser context. Analytics write beacons are blocked; read-only stats requests use fixed fixtures.`;

async function main() {
	const options = parseArguments(process.argv.slice(2));
	if (options.help) {
		console.log(help);
		return;
	}
	const browser = await chromium.launch({ headless: true });
	const browserVersion = browser.version();
	const targets = [
		{ name: "baseline", url: options.baseline },
		{ name: "candidate", url: options.candidate },
	];
	const results = [];
	const selectedRoutes = defaultRoutes.filter((route) =>
		options.routes.includes(route.name),
	);
	try {
		for (const target of targets)
			for (const viewport of Object.entries(viewports).map(
				([name, value]) => ({
					name,
					...value,
				}),
			))
				for (const route of selectedRoutes)
					for (let run = 1; run <= options.runs; run += 1) {
						results.push(
							await measurePage(
								browser,
								target,
								viewport,
								route,
								run,
							),
						);
						console.log(
							`Measured ${target.name}/${viewport.name}/${route.name} run ${run}/${options.runs}.`,
						);
						if (results.length % 10 === 0)
							console.log(
								`Completed ${results.length} page runs.`,
							);
					}
	} finally {
		await browser.close();
	}

	const timestamp = new Date().toISOString().replaceAll(":", "-");
	const outputPath = resolve(
		options.output ||
			`.agent-workspace/local/snapshot-benchmark-${timestamp}.json`,
	);
	await mkdir(resolve(outputPath, ".."), { recursive: true });
	const report = {
		createdAt: new Date().toISOString(),
		browserVersion,
		runsPerRouteAndViewport: options.runs,
		routes: selectedRoutes.map((route) => route.name),
		targets: targets.map((target) => ({
			name: target.name,
			origin: target.url,
		})),
		viewports: Object.fromEntries(
			Object.entries(viewports).map(([name, value]) => [
				name,
				{ width: value.width, height: value.height },
			]),
		),
		results,
		summary: summarize(results),
	};
	await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`);
	console.log(
		JSON.stringify(
			{
				browserVersion,
				runsPerRouteAndViewport: options.runs,
				resultCount: results.length,
				failedRuns: results.filter(
					(result) => result.error || result.responseStatus >= 400,
				).length,
				outputPath,
				summary: report.summary,
			},
			null,
			2,
		),
	);
}

main().catch((error) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
});
