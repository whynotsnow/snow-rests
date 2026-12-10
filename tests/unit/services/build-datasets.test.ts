import { afterEach, describe, expect, it, vi } from "vitest";
import {
	clearBuildDatasetCandidate,
	createBuildDatasetSnapshot,
	loadBuildDatasetSnapshots,
	readUmamiStats,
	validateBuildDatasetSnapshot,
} from "@/services/build-datasets";

afterEach(async () => {
	vi.unstubAllGlobals();
	await clearBuildDatasetCandidate();
});

const publicStats = {
	datasetId: "dataset_public",
	revision: 4,
	digest: `sha256:${"a".repeat(64)}`,
	accessPolicy: "public" as const,
	value: { pageviews: 12, visitors: 8, visits: 10 },
};

describe("build dataset snapshots", () => {
	it("versions and validates the local snapshot envelope", () => {
		const snapshot = createBuildDatasetSnapshot(
			{ enabled: true, articles: {}, site: {}, provenance: [] },
			"2026-12-10T00:00:00.000Z",
		);
		expect(validateBuildDatasetSnapshot(snapshot)).toEqual(snapshot);
		expect(() =>
			validateBuildDatasetSnapshot({
				...snapshot,
				articles: { "/posts/a/": {} },
			}),
		).toThrow(/digest does not match/u);
	});

	it("fetches article datasets in batches and keeps revision provenance", async () => {
		const requests: Request[] = [];
		vi.stubGlobal(
			"fetch",
			async (input: URL | RequestInfo, init?: RequestInit) => {
				requests.push(new Request(input, init));
				return Response.json({
					items: { "/posts/a/": { "umami-stats": [publicStats] } },
				});
			},
		);
		const result = await loadBuildDatasetSnapshots(["/posts/a/"], {
			SNOW_BASE_JSON_DATASETS_BASE_URL:
				"https://api.example/api/v1/json-datasets",
		});
		expect(requests).toHaveLength(1);
		expect(requests[0]?.url).toBe(
			"https://api.example/api/v1/json-datasets/articles:batch",
		);
		expect(result.articles["/posts/a/"]?.["umami-stats"]?.[0]).toEqual(
			publicStats,
		);
		expect(result.enabled).toBe(true);
		expect(result.provenance).toEqual([
			{
				datasetId: "dataset_public",
				revision: 4,
				digest: publicStats.digest,
			},
		]);
	});

	it("requires explicit approval before statically publishing private dataset values", async () => {
		vi.stubGlobal("fetch", async () =>
			Response.json({
				items: {
					"/posts/a/": {
						config: [
							{
								...publicStats,
								datasetId: "dataset_private",
								accessPolicy: "private",
							},
						],
					},
				},
			}),
		);
		await expect(
			loadBuildDatasetSnapshots(["/posts/a/"], {
				SNOW_BASE_JSON_DATASETS_BASE_URL:
					"https://api.example/api/v1/json-datasets",
				SNOW_BASE_JSON_DATASETS_TOKEN: "build-secret",
			}),
		).rejects.toThrow(/approved for static publication/u);
	});

	it("fetches only the configured site bundle with a server-side service token", async () => {
		let request: Request | undefined;
		vi.stubGlobal(
			"fetch",
			async (input: URL | RequestInfo, init?: RequestInit) => {
				request = new Request(input, init);
				return Response.json({
					bundleKey: "site",
					items: {
						calendar: {
							datasetId: "dataset_private",
							revision: 2,
							digest: `sha256:${"b".repeat(64)}`,
							accessPolicy: "private",
							value: { days: [] },
						},
					},
				});
			},
		);
		const result = await loadBuildDatasetSnapshots([], {
			SNOW_BASE_JSON_DATASETS_BASE_URL:
				"https://api.example/api/v1/json-datasets",
			SNOW_BASE_JSON_DATASETS_TOKEN: "build-secret",
			SNOW_RESTS_SITE_DATASET_BUNDLE: "site",
			SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST: "dataset_private",
		});
		expect(request?.url).toBe(
			"https://api.example/api/v1/json-datasets/site-bundles/site",
		);
		expect(request?.headers.get("Authorization")).toBe(
			"Bearer build-secret",
		);
		expect(result.site.calendar?.revision).toBe(2);
		expect(JSON.stringify(result)).not.toContain("build-secret");
	});

	it("validates the Umami article data shape and does not default missing counts", () => {
		expect(readUmamiStats({ "umami-stats": [publicStats] })).toEqual({
			pageviews: 12,
			visitors: 8,
			visits: 10,
		});
		expect(
			readUmamiStats({
				"umami-stats": [{ ...publicStats, value: { pageviews: "12" } }],
			}),
		).toBeNull();
	});

	it("keeps the existing visitor-side Umami fallback when dataset builds are not configured", async () => {
		const result = await loadBuildDatasetSnapshots(["posts/a.md"], {});
		expect(result.enabled).toBe(false);
		expect(result.articles).toEqual({});
	});

	it("uses the validated local snapshot when the remote source is unavailable", async () => {
		vi.stubGlobal("fetch", async () => {
			throw new TypeError("network unavailable");
		});
		const result = await loadBuildDatasetSnapshots(["/posts/a/"], {
			SNOW_BASE_JSON_DATASETS_BASE_URL:
				"https://api.example/api/v1/json-datasets",
		});
		expect(result.enabled).toBe(true);
		expect(result.articles).toEqual({});
	});

	it("rejects a malformed remote batch instead of silently using the local snapshot", async () => {
		vi.stubGlobal("fetch", async () => Response.json({ items: [] }));
		await expect(
			loadBuildDatasetSnapshots(["/posts/a/"], {
				SNOW_BASE_JSON_DATASETS_BASE_URL:
					"https://api.example/api/v1/json-datasets",
			}),
		).rejects.toThrow(/invalid shape/u);
	});

	it("rejects a malformed music dataset before it can become the snapshot", async () => {
		vi.stubGlobal("fetch", async () =>
			Response.json({
				items: {
					"music-playlist": {
						...publicStats,
						value: [
							{ title: "Missing stable ID", url: "/song.mp3" },
						],
					},
				},
			}),
		);
		await expect(
			loadBuildDatasetSnapshots([], {
				SNOW_BASE_JSON_DATASETS_BASE_URL:
					"https://api.example/api/v1/json-datasets",
				SNOW_RESTS_SITE_DATASET_BUNDLE: "site",
			}),
		).rejects.toThrow(/Meting playlist snapshot has an invalid shape/u);
	});
});
