import { afterEach, describe, expect, it, vi } from "vitest";
import {
	loadBuildDatasetSnapshots,
	readUmamiStats,
} from "@/services/build-datasets";

afterEach(() => vi.unstubAllGlobals());

const publicStats = {
	datasetId: "dataset_public",
	revision: 4,
	digest: "sha256:abc",
	accessPolicy: "public" as const,
	value: { pageviews: 12, visitors: 8, visits: 10 },
};

describe("build dataset snapshots", () => {
	it("fetches article datasets in batches and keeps revision provenance", async () => {
		const requests: Request[] = [];
		vi.stubGlobal(
			"fetch",
			async (input: URL | RequestInfo, init?: RequestInit) => {
				requests.push(new Request(input, init));
				return Response.json({
					items: { "posts/a.md": { "umami-stats": [publicStats] } },
				});
			},
		);
		const result = await loadBuildDatasetSnapshots(["posts/a.md"], {
			SNOW_BASE_JSON_DATASETS_BASE_URL:
				"https://api.example/api/v1/json-datasets",
		});
		expect(requests).toHaveLength(1);
		expect(requests[0]?.url).toBe(
			"https://api.example/api/v1/json-datasets/articles:batch",
		);
		expect(result.articles["posts/a.md"]?.["umami-stats"]?.[0]).toEqual(
			publicStats,
		);
		expect(result.enabled).toBe(true);
		expect(result.provenance).toEqual([
			{ datasetId: "dataset_public", revision: 4, digest: "sha256:abc" },
		]);
	});

	it("requires explicit approval before statically publishing private dataset values", async () => {
		vi.stubGlobal("fetch", async () =>
			Response.json({
				items: {
					"posts/a.md": {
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
			loadBuildDatasetSnapshots(["posts/a.md"], {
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
							digest: "sha256:site2",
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
});
