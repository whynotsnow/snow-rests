import { afterEach, describe, expect, it, vi } from "vitest";
import {
	clearBuildDatasetCandidate,
	createBuildDatasetSnapshot,
	loadBuildDatasetSnapshots,
	parseUmamiStats,
	readUmamiStats,
	resolveLocalBuildDatasetSnapshots,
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
					schemaVersion: 1,
					complete: true,
					nextCursor: null,
					queryDigest:
						"sha256:fd9a45354891017a40e8e1d6a5dca6dcf510e553c195e74d72e9bacb653f5f03",
					snapshotDigest: `sha256:${"d".repeat(64)}`,
					resources: {
						article: {
							"/posts/a/": { "umami-stats": [publicStats] },
						},
					},
				});
			},
		);
		const result = await loadBuildDatasetSnapshots(["/posts/a/"], {
			SNOW_BASE_JSON_DATASETS_BASE_URL:
				"https://api.example/api/v1/json-datasets",
		});
		expect(requests).toHaveLength(1);
		expect(requests[0]?.url).toBe(
			"https://api.example/api/v1/json-datasets/resources:snapshot",
		);
		expect(await requests[0]?.clone().json()).toEqual({
			resources: [{ kind: "article", keys: ["/posts/a/"] }],
		});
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

	it("rejects a resource snapshot with an unsupported schema version", async () => {
		vi.stubGlobal("fetch", async () =>
			Response.json({
				schemaVersion: 2,
				complete: true,
				nextCursor: null,
				queryDigest:
					"sha256:fd9a45354891017a40e8e1d6a5dca6dcf510e553c195e74d72e9bacb653f5f03",
				snapshotDigest: `sha256:${"d".repeat(64)}`,
				resources: { article: { "/posts/a/": {} } },
			}),
		);
		await expect(
			loadBuildDatasetSnapshots(["/posts/a/"], {
				SNOW_BASE_JSON_DATASETS_BASE_URL:
					"https://api.example/api/v1/json-datasets",
			}),
		).rejects.toThrow(/incomplete or has an invalid shape/u);
	});

	it("requires explicit approval before statically publishing private dataset values", async () => {
		vi.stubGlobal("fetch", async () =>
			Response.json({
				schemaVersion: 1,
				complete: true,
				nextCursor: null,
				queryDigest:
					"sha256:fd9a45354891017a40e8e1d6a5dca6dcf510e553c195e74d72e9bacb653f5f03",
				snapshotDigest: `sha256:${"d".repeat(64)}`,
				resources: {
					article: {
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

	it("fetches more than 100 article keys in one complete aggregate request", async () => {
		let request: Request | undefined;
		const keys = Array.from(
			{ length: 150 },
			(_, index) => `/posts/${index}/`,
		);
		vi.stubGlobal(
			"fetch",
			async (input: URL | RequestInfo, init?: RequestInit) => {
				request = new Request(input, init);
				return Response.json({
					schemaVersion: 1,
					complete: true,
					nextCursor: null,
					queryDigest:
						"sha256:cac38db08436a14b4fe3e7a9e7496456f1a5ce3e3e3755e3c15261f6eb15a660",
					snapshotDigest: `sha256:${"d".repeat(64)}`,
					resources: {
						article: Object.fromEntries(
							keys.map((key) => [key, {}]),
						),
					},
				});
			},
		);
		const result = await loadBuildDatasetSnapshots(keys, {
			SNOW_BASE_JSON_DATASETS_BASE_URL:
				"https://api.example/api/v1/json-datasets",
		});
		if (!request) throw new Error("Dataset request was not captured.");
		const body = await request.clone().json();
		expect(body.resources[0].keys).toHaveLength(150);
		expect(result.articles["/posts/149/"]).toEqual({});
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

	it("requires the configured bundle response to identify the requested bundle", async () => {
		vi.stubGlobal("fetch", async () =>
			Response.json({ bundleKey: "other", items: {} }),
		);
		await expect(
			loadBuildDatasetSnapshots([], {
				SNOW_BASE_JSON_DATASETS_BASE_URL:
					"https://api.example/api/v1/json-datasets",
				SNOW_RESTS_SITE_DATASET_BUNDLE: "site",
			}),
		).rejects.toThrow(/site bundle response has an invalid shape/u);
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
		expect(
			parseUmamiStats({ pageviews: 1, visitors: 2, visits: 3 }),
		).toEqual({
			pageviews: 1,
			visitors: 2,
			visits: 3,
		});
		expect(
			parseUmamiStats({ pageviews: -1, visitors: 2, visits: 3 }),
		).toBeNull();
	});

	it("keeps the existing visitor-side Umami fallback when dataset builds are not configured", async () => {
		const result = await loadBuildDatasetSnapshots(["posts/a.md"], {});
		expect(result.enabled).toBe(false);
		expect(result.articles).toEqual({});
	});

	it("uses a populated last-known-good snapshot when the remote source is not configured", () => {
		const localSnapshot = createBuildDatasetSnapshot(
			{
				enabled: true,
				articles: { "/posts/a/": { "umami-stats": [publicStats] } },
				site: {},
				provenance: [
					{
						datasetId: publicStats.datasetId,
						revision: publicStats.revision,
						digest: publicStats.digest,
					},
				],
			},
			"2026-12-12T00:00:00.000Z",
		);

		expect(
			resolveLocalBuildDatasetSnapshots(localSnapshot, new Set()),
		).toMatchObject({
			enabled: true,
			articles: { "/posts/a/": { "umami-stats": [publicStats] } },
		});
	});

	it("fails closed when required dataset integration is missing credentials or bundle config", async () => {
		await expect(
			loadBuildDatasetSnapshots([], {
				SNOW_RESTS_JSON_DATASETS_REQUIRED: "true",
				SNOW_BASE_JSON_DATASETS_BASE_URL:
					"https://api.example/api/v1/json-datasets",
			}),
		).rejects.toThrow(/SNOW_BASE_JSON_DATASETS_TOKEN is required/u);
		await expect(
			loadBuildDatasetSnapshots([], {
				SNOW_RESTS_JSON_DATASETS_REQUIRED: "true",
				SNOW_BASE_JSON_DATASETS_BASE_URL:
					"https://api.example/api/v1/json-datasets",
				SNOW_BASE_JSON_DATASETS_TOKEN: "build-secret",
			}),
		).rejects.toThrow(/SNOW_RESTS_SITE_DATASET_BUNDLE is required/u);
	});

	it("accepts boolean values for the required dataset integration switch", async () => {
		await expect(
			loadBuildDatasetSnapshots([], {
				SNOW_RESTS_JSON_DATASETS_REQUIRED: true,
				SNOW_BASE_JSON_DATASETS_BASE_URL:
					"https://api.example/api/v1/json-datasets",
			}),
		).rejects.toThrow(/SNOW_BASE_JSON_DATASETS_TOKEN is required/u);

		await expect(
			loadBuildDatasetSnapshots([], {
				SNOW_RESTS_JSON_DATASETS_REQUIRED: false,
			}),
		).resolves.toMatchObject({ enabled: false, articles: {}, site: {} });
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
		vi.stubGlobal("fetch", async () => Response.json({ resources: [] }));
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
				bundleKey: "site",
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
