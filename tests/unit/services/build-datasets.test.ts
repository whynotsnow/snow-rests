import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	clearBuildDatasetCandidate,
	createBuildDatasetSnapshot,
	loadBuildDatasetSnapshots,
	parseUmamiStats,
	readUmamiStats,
	readBuildDatasetSnapshotForRender,
	promoteBuildDatasetSnapshotForTarget,
	resolveLocalBuildDatasetSnapshots,
	validateBuildDatasetSnapshot,
} from "@/services/build-datasets";
import {
	isBuildDatasetRuntimeRevalidationEnabled,
	resolveBuildDatasetSnapshotPaths,
	resolveBuildDatasetSnapshotTarget,
} from "@/services/build-dataset-snapshot-paths";
import { resealLocalSnapshot } from "../../../scripts/seal-local-dataset-snapshot.mjs";

const savedSnapshot = JSON.parse(
	fs.readFileSync(
		path.resolve(
			import.meta.dirname,
			"../../../src/data/build-dataset-snapshot.json",
		),
		"utf8",
	),
) as {
	articles?: Record<
		string,
		Record<string, Array<{ datasetId: string; accessPolicy: string }>>
	>;
	site?: Record<string, { datasetId: string; accessPolicy: string }>;
};
const localPrivateDatasetIds = new Set<string>();
for (const slots of Object.values(savedSnapshot.articles ?? {}))
	for (const items of Object.values(slots))
		for (const item of items)
			if (item.accessPolicy === "private")
				localPrivateDatasetIds.add(item.datasetId);
for (const item of Object.values(savedSnapshot.site ?? {}))
	if (item.accessPolicy === "private")
		localPrivateDatasetIds.add(item.datasetId);

function withLocalSnapshotApproval(
	env: Parameters<typeof loadBuildDatasetSnapshots>[1],
) {
	return {
		...env,
		SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST: [
			...localPrivateDatasetIds,
			env?.SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST,
		]
			.filter(Boolean)
			.join(","),
	};
}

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
	it("defaults local builds to isolated snapshots and keeps runtime refresh opt-in", () => {
		expect(resolveBuildDatasetSnapshotTarget({})).toBe("local");
		expect(
			resolveBuildDatasetSnapshotTarget({
				SNOW_RESTS_DATASET_SNAPSHOT_TARGET: "release",
			}),
		).toBe("release");
		expect(() =>
			resolveBuildDatasetSnapshotTarget({
				SNOW_RESTS_DATASET_SNAPSHOT_TARGET: "production",
			}),
		).toThrow(/must be local or release/u);
		expect(isBuildDatasetRuntimeRevalidationEnabled({})).toBe(false);
		expect(
			isBuildDatasetRuntimeRevalidationEnabled({
				SNOW_RESTS_DATASET_SNAPSHOT_TARGET: "release",
			}),
		).toBe(true);
		expect(
			isBuildDatasetRuntimeRevalidationEnabled({
				SNOW_RESTS_DATASET_SNAPSHOT_TARGET: "release",
				SNOW_RESTS_DATASET_RUNTIME_REVALIDATION: "false",
			}),
		).toBe(false);
		expect(
			isBuildDatasetRuntimeRevalidationEnabled({
				SNOW_RESTS_DATASET_RUNTIME_REVALIDATION: "true",
			}),
		).toBe(true);
	});

	it("reads local overrides first and only promotes into the selected target", async () => {
		const root = await fs.promises.mkdtemp(
			path.join(os.tmpdir(), "snow-rests-dataset-target-"),
		);
		try {
			const release = createBuildDatasetSnapshot(
				{ enabled: true, articles: {}, site: {}, provenance: [] },
				"2026-12-10T00:00:00.000Z",
			);
			const local = createBuildDatasetSnapshot(
				{
					enabled: true,
					articles: {},
					site: {
						marker: { ...publicStats, value: { label: "local" } },
					},
					provenance: [],
				},
				"2026-12-11T00:00:00.000Z",
			);
			const resealed = resealLocalSnapshot({
				...local,
				dataVersion: "stale-version",
			});
			expect(validateBuildDatasetSnapshot(resealed)).toEqual({
				...local,
				dataVersion: resealed.dataVersion,
			});
			const paths = resolveBuildDatasetSnapshotPaths("local", root);
			const releasePaths = resolveBuildDatasetSnapshotPaths(
				"release",
				root,
			);
			await fs.promises.mkdir(path.dirname(paths.snapshotPath), {
				recursive: true,
			});
			await fs.promises.writeFile(
				releasePaths.snapshotPath,
				JSON.stringify(release),
			);

			expect(
				await readBuildDatasetSnapshotForRender(
					{ SNOW_RESTS_DATASET_SNAPSHOT_TARGET: "local" },
					root,
				),
			).toEqual(release);
			await fs.promises.writeFile(
				paths.snapshotPath,
				JSON.stringify(local),
			);
			expect(
				await readBuildDatasetSnapshotForRender(
					{ SNOW_RESTS_DATASET_SNAPSHOT_TARGET: "local" },
					root,
				),
			).toEqual(local);
			expect(
				await readBuildDatasetSnapshotForRender(
					{ SNOW_RESTS_DATASET_SNAPSHOT_TARGET: "release" },
					root,
				),
			).toEqual(release);
			const fetchMock = vi.fn();
			vi.stubGlobal("fetch", fetchMock);
			await expect(
				loadBuildDatasetSnapshots(
					["/posts/a/"],
					{
						DEV: true,
						SNOW_RESTS_DATASET_SNAPSHOT_TARGET: "local",
						SNOW_RESTS_JSON_DATASETS_REQUIRED: "true",
						SNOW_BASE_JSON_DATASETS_BASE_URL:
							"https://api.example/api/v1/json-datasets",
					},
					root,
				),
			).resolves.toMatchObject({ enabled: true });
			expect(fetchMock).not.toHaveBeenCalled();

			const newerLocal = createBuildDatasetSnapshot(
				{
					enabled: true,
					articles: {},
					site: {
						marker: {
							...publicStats,
							value: { label: "new local" },
						},
					},
					provenance: [],
				},
				"2026-12-12T00:00:00.000Z",
			);
			await fs.promises.mkdir(path.dirname(paths.candidatePath), {
				recursive: true,
			});
			await fs.promises.writeFile(
				paths.candidatePath,
				JSON.stringify(newerLocal),
			);
			expect(
				await promoteBuildDatasetSnapshotForTarget("local", root),
			).toBe(true);
			expect(
				JSON.parse(
					await fs.promises.readFile(paths.snapshotPath, "utf8"),
				),
			).toEqual(newerLocal);
			expect(
				JSON.parse(
					await fs.promises.readFile(
						releasePaths.snapshotPath,
						"utf8",
					),
				),
			).toEqual(release);
		} finally {
			await fs.promises.rm(root, { recursive: true, force: true });
		}
	});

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

	it("isolates test content from persisted build dataset snapshots", async () => {
		await expect(
			loadBuildDatasetSnapshots([], {
				BLOG_CONTENT_MODE: "test",
				SNOW_RESTS_JSON_DATASETS_REQUIRED: "true",
			}),
		).resolves.toEqual({
			enabled: false,
			articles: {},
			site: {},
			provenance: [],
		});
		await expect(
			readBuildDatasetSnapshotForRender({ BLOG_CONTENT_MODE: "test" }),
		).resolves.toMatchObject({
			generatedAt: null,
			articles: {},
			site: {},
			provenance: [],
		});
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
		const result = await loadBuildDatasetSnapshots(
			["/posts/a/"],
			withLocalSnapshotApproval({
				SNOW_BASE_JSON_DATASETS_BASE_URL:
					"https://api.example/api/v1/json-datasets",
			}),
		);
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
		expect(result.provenance).toContainEqual({
			datasetId: "dataset_public",
			revision: 4,
			digest: publicStats.digest,
		});
		expect(
			fs.existsSync(
				resolveBuildDatasetSnapshotPaths("local").candidatePath,
			),
		).toBe(true);
		expect(
			fs.existsSync(
				resolveBuildDatasetSnapshotPaths("release").candidatePath,
			),
		).toBe(false);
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
		const result = await loadBuildDatasetSnapshots(
			keys,
			withLocalSnapshotApproval({
				SNOW_BASE_JSON_DATASETS_BASE_URL:
					"https://api.example/api/v1/json-datasets",
			}),
		);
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
		const result = await loadBuildDatasetSnapshots(
			["posts/a.md"],
			withLocalSnapshotApproval({}),
		);
		expect(result.enabled).toBe(true);
		expect(Object.keys(result.site)).toContain("music-playlist");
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
			loadBuildDatasetSnapshots(
				[],
				withLocalSnapshotApproval({
					SNOW_RESTS_JSON_DATASETS_REQUIRED: false,
				}),
			),
		).resolves.toMatchObject({ enabled: true });
	});

	it("uses the validated local snapshot when the remote source is unavailable", async () => {
		vi.stubGlobal("fetch", async () => {
			throw new TypeError("network unavailable");
		});
		const result = await loadBuildDatasetSnapshots(
			["/posts/a/"],
			withLocalSnapshotApproval({
				SNOW_BASE_JSON_DATASETS_BASE_URL:
					"https://api.example/api/v1/json-datasets",
			}),
		);
		expect(result.enabled).toBe(true);
		expect(Object.keys(result.site)).toContain("music-playlist");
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

	it("derives a stable ID for music datasets that omit the provider ID", async () => {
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
		const result = await loadBuildDatasetSnapshots([], {
			SNOW_BASE_JSON_DATASETS_BASE_URL:
				"https://api.example/api/v1/json-datasets",
			SNOW_RESTS_SITE_DATASET_BUNDLE: "site",
		});
		const playlist = result.site["music-playlist"]?.value;
		expect(Array.isArray(playlist)).toBe(true);
		expect(playlist?.[0]?.id).toMatch(/^meting-[a-f0-9]{16}$/u);
	});
});
