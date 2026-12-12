import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
	normalizeMetingPlaylistSnapshot,
	parseMetingPlaylistSnapshot,
} from "./music-playlist-snapshot";
import {
	resolveBuildDatasetSnapshotPaths,
	resolveBuildDatasetSnapshotTarget,
	type BuildDatasetSnapshotEnvironment,
	type BuildDatasetSnapshotTarget,
} from "./build-dataset-snapshot-paths";

export type BuildDatasetItem = Readonly<{
	datasetId: string;
	revision: number;
	digest: string;
	accessPolicy: "private" | "public";
	value: unknown;
}>;

export type BuildDatasetSnapshots = Readonly<{
	enabled: boolean;
	articles: Readonly<
		Record<string, Readonly<Record<string, readonly BuildDatasetItem[]>>>
	>;
	site: Readonly<Record<string, BuildDatasetItem>>;
	provenance: readonly Readonly<{
		datasetId: string;
		revision: number;
		digest: string;
	}>[];
}>;

export type BuildDatasetSnapshotEnvelope = Readonly<{
	schemaVersion: 1;
	dataVersion: string;
	generatedAt: string | null;
	sourceRevision: string | null;
	articles: BuildDatasetSnapshots["articles"];
	site: BuildDatasetSnapshots["site"];
	provenance: BuildDatasetSnapshots["provenance"];
}>;

type DatasetApiResponse = {
	schemaVersion?: number;
	complete?: boolean;
	nextCursor?: string | null;
	queryDigest?: string;
	snapshotDigest?: string;
	resources?: Record<string, unknown>;
	items?: Record<string, unknown>;
	bundleKey?: string;
};

function isBuildDatasetItem(value: unknown): value is BuildDatasetItem {
	if (!value || typeof value !== "object" || Array.isArray(value))
		return false;
	const item = value as Partial<BuildDatasetItem>;
	return (
		typeof item.datasetId === "string" &&
		item.datasetId.length > 0 &&
		Number.isSafeInteger(item.revision) &&
		Number(item.revision) > 0 &&
		typeof item.digest === "string" &&
		/^sha256:[a-f0-9]{64}$/u.test(item.digest) &&
		(item.accessPolicy === "private" || item.accessPolicy === "public") &&
		"value" in item
	);
}

const maximumBatchSize = 500;
const maximumResponseBytes = 8 * 1024 * 1024;

function snapshotPayload(
	value: Pick<
		BuildDatasetSnapshotEnvelope,
		"articles" | "site" | "provenance"
	>,
) {
	return {
		articles: value.articles,
		site: value.site,
		provenance: value.provenance,
	};
}

function snapshotVersion(
	value: Pick<
		BuildDatasetSnapshotEnvelope,
		"articles" | "site" | "provenance"
	>,
): string {
	return createHash("sha256")
		.update(JSON.stringify(snapshotPayload(value)))
		.digest("hex")
		.slice(0, 16);
}

function emptyBuildDatasetSnapshots(): BuildDatasetSnapshots {
	return { enabled: false, articles: {}, site: {}, provenance: [] };
}

function emptyBuildDatasetSnapshotEnvelope(): BuildDatasetSnapshotEnvelope {
	const payload = { articles: {}, site: {}, provenance: [] };
	return {
		schemaVersion: 1,
		dataVersion: snapshotVersion(payload),
		generatedAt: null,
		sourceRevision: null,
		...payload,
	};
}

export function validateBuildDatasetSnapshot(
	value: unknown,
): BuildDatasetSnapshotEnvelope {
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw new Error("Local JSON dataset snapshot has an invalid shape.");
	const snapshot = value as Partial<BuildDatasetSnapshotEnvelope>;
	if (
		snapshot.schemaVersion !== 1 ||
		typeof snapshot.dataVersion !== "string" ||
		!(
			snapshot.generatedAt === null ||
			(typeof snapshot.generatedAt === "string" &&
				!Number.isNaN(Date.parse(snapshot.generatedAt)))
		) ||
		!(
			snapshot.sourceRevision === null ||
			typeof snapshot.sourceRevision === "string"
		) ||
		!snapshot.articles ||
		typeof snapshot.articles !== "object" ||
		Array.isArray(snapshot.articles) ||
		!snapshot.site ||
		typeof snapshot.site !== "object" ||
		Array.isArray(snapshot.site) ||
		!Array.isArray(snapshot.provenance)
	)
		throw new Error("Local JSON dataset snapshot has an invalid shape.");
	for (const [articleKey, slots] of Object.entries(snapshot.articles)) {
		if (
			!articleKey.startsWith("/") ||
			!slots ||
			typeof slots !== "object" ||
			Array.isArray(slots)
		)
			throw new Error(
				"Local JSON dataset snapshot has an invalid article entry.",
			);
		for (const values of Object.values(slots))
			if (!Array.isArray(values) || !values.every(isBuildDatasetItem))
				throw new Error(
					"Local JSON dataset snapshot has an invalid article entry.",
				);
	}
	for (const item of Object.values(snapshot.site))
		if (!isBuildDatasetItem(item))
			throw new Error(
				"Local JSON dataset snapshot has an invalid site entry.",
			);
	for (const [memberKey, item] of Object.entries(snapshot.site))
		if (
			memberKey === "music-playlist" &&
			!parseMetingPlaylistSnapshot(item.value)
		)
			throw new Error(
				"Local Meting playlist snapshot has an invalid shape.",
			);
	if (
		!snapshot.provenance.every(
			(entry) =>
				entry &&
				typeof entry.datasetId === "string" &&
				Number.isSafeInteger(entry.revision) &&
				typeof entry.digest === "string" &&
				/^sha256:[a-f0-9]{64}$/u.test(entry.digest),
		)
	)
		throw new Error("Local JSON dataset snapshot has invalid provenance.");
	if (
		snapshot.dataVersion !==
		snapshotVersion(snapshot as BuildDatasetSnapshotEnvelope)
	)
		throw new Error(
			"Local JSON dataset snapshot digest does not match its payload.",
		);
	return snapshot as BuildDatasetSnapshotEnvelope;
}

export function createBuildDatasetSnapshot(
	data: BuildDatasetSnapshots,
	generatedAt: string = new Date().toISOString(),
): BuildDatasetSnapshotEnvelope {
	const payload = snapshotPayload(data);
	return {
		schemaVersion: 1,
		dataVersion: snapshotVersion(payload),
		generatedAt,
		sourceRevision: null,
		...payload,
	};
}

async function readLastKnownGood(
	target: BuildDatasetSnapshotTarget,
	root: string = process.cwd(),
): Promise<BuildDatasetSnapshotEnvelope> {
	const paths = resolveBuildDatasetSnapshotPaths(target, root);
	try {
		const parsed: unknown = JSON.parse(
			await readFile(paths.snapshotPath, "utf8"),
		);
		return validateBuildDatasetSnapshot(parsed);
	} catch (error) {
		if (
			target === "local" &&
			(error as NodeJS.ErrnoException).code === "ENOENT"
		) {
			try {
				return validateBuildDatasetSnapshot(
					JSON.parse(
						await readFile(paths.fallbackSnapshotPath, "utf8"),
					),
				);
			} catch (fallbackError) {
				throw new Error(
					"No valid local or release JSON dataset snapshot is available.",
					{ cause: fallbackError },
				);
			}
		}
		throw new Error(
			target === "local"
				? "The local JSON dataset snapshot is invalid."
				: "No valid release last-known-good JSON dataset snapshot is available.",
			{ cause: error },
		);
	}
}

async function readOptionalSnapshot(
	path: string,
): Promise<BuildDatasetSnapshotEnvelope | null> {
	try {
		return validateBuildDatasetSnapshot(
			JSON.parse(await readFile(path, "utf8")),
		);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw error;
	}
}

function hasPersistedSnapshotData(
	snapshot: BuildDatasetSnapshotEnvelope,
): boolean {
	return (
		snapshot.generatedAt !== null ||
		snapshot.sourceRevision !== null ||
		snapshot.provenance.length > 0 ||
		Object.keys(snapshot.articles).length > 0 ||
		Object.keys(snapshot.site).length > 0
	);
}

export function resolveLocalBuildDatasetSnapshots(
	snapshot: BuildDatasetSnapshotEnvelope | null,
	allowlist: ReadonlySet<string>,
): BuildDatasetSnapshots {
	if (!snapshot || !hasPersistedSnapshotData(snapshot))
		return { enabled: false, articles: {}, site: {}, provenance: [] };
	return applyPublicationAllowlist({ enabled: true, ...snapshot }, allowlist);
}

export async function readBuildDatasetSnapshotForRender(
	env: {
		BLOG_CONTENT_MODE?: string;
		SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST?: string;
	} & BuildDatasetSnapshotEnvironment = import.meta.env,
	root: string = process.cwd(),
): Promise<BuildDatasetSnapshotEnvelope> {
	if (env.BLOG_CONTENT_MODE?.trim() === "test")
		return emptyBuildDatasetSnapshotEnvelope();
	const target = resolveBuildDatasetSnapshotTarget(env);
	const paths = resolveBuildDatasetSnapshotPaths(target, root);
	const snapshot =
		(await readOptionalSnapshot(paths.candidatePath)) ??
		(await readLastKnownGood(target, root));
	const allowlist = new Set(
		(env.SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST ?? "")
			.split(",")
			.map((id) => id.trim())
			.filter(Boolean),
	);
	applyPublicationAllowlist({ enabled: true, ...snapshot }, allowlist);
	return snapshot;
}

async function stageSnapshot(
	snapshot: BuildDatasetSnapshotEnvelope,
	target: BuildDatasetSnapshotTarget,
	root: string,
): Promise<void> {
	validateBuildDatasetSnapshot(snapshot);
	const candidatePath = resolveBuildDatasetSnapshotPaths(
		target,
		root,
	).candidatePath;
	await mkdir(resolve(root, ".astro"), { recursive: true });
	const temporary = `${candidatePath}.tmp`;
	await writeFile(
		temporary,
		`${JSON.stringify(snapshot, null, 2)}\n`,
		"utf8",
	);
	await rename(temporary, candidatePath);
}

export async function promoteBuildDatasetSnapshot(): Promise<boolean> {
	return await promoteBuildDatasetSnapshotForTarget(
		resolveBuildDatasetSnapshotTarget(),
	);
}

export async function promoteBuildDatasetSnapshotForTarget(
	target: BuildDatasetSnapshotTarget,
	root: string = process.cwd(),
): Promise<boolean> {
	const paths = resolveBuildDatasetSnapshotPaths(target, root);
	let candidate: BuildDatasetSnapshotEnvelope;
	try {
		candidate = validateBuildDatasetSnapshot(
			JSON.parse(await readFile(paths.candidatePath, "utf8")),
		);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
		throw error;
	}
	try {
		const current = validateBuildDatasetSnapshot(
			JSON.parse(await readFile(paths.snapshotPath, "utf8")),
		);
		if (current.dataVersion === candidate.dataVersion) return false;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		if (target === "local") {
			try {
				const fallback = validateBuildDatasetSnapshot(
					JSON.parse(
						await readFile(paths.fallbackSnapshotPath, "utf8"),
					),
				);
				if (fallback.dataVersion === candidate.dataVersion)
					return false;
			} catch (fallbackError) {
				if ((fallbackError as NodeJS.ErrnoException).code !== "ENOENT")
					throw fallbackError;
				// 本地和发布快照都缺失时，直接写入 local target。
			}
		}
	}
	await mkdir(resolve(root, "src/data"), { recursive: true });
	const temporary = `${paths.snapshotPath}.tmp`;
	await writeFile(
		temporary,
		`${JSON.stringify(candidate, null, 2)}\n`,
		"utf8",
	);
	await rename(temporary, paths.snapshotPath);
	return true;
}

export async function clearBuildDatasetCandidate(
	root: string = process.cwd(),
): Promise<void> {
	const localPaths = resolveBuildDatasetSnapshotPaths("local", root);
	const releasePaths = resolveBuildDatasetSnapshotPaths("release", root);
	await Promise.all([
		rm(localPaths.candidatePath, { force: true }),
		rm(`${localPaths.candidatePath}.tmp`, { force: true }),
		rm(releasePaths.candidatePath, { force: true }),
		rm(`${releasePaths.candidatePath}.tmp`, { force: true }),
	]);
}

class UnavailableDatasetSourceError extends Error {}

const emptyKeyLoadCache = new WeakMap<object, Promise<BuildDatasetSnapshots>>();

function requiredEnv(name: string, value: string | undefined): string {
	const normalized = value?.trim();
	if (!normalized)
		throw new Error(
			`${name} is required when JSON dataset builds are enabled.`,
		);
	return normalized;
}

async function readJsonResponse(
	response: Response,
): Promise<DatasetApiResponse> {
	if (!response.ok) {
		if (
			response.status === 408 ||
			response.status === 429 ||
			response.status >= 500
		)
			throw new UnavailableDatasetSourceError(
				`JSON dataset request failed with HTTP ${response.status}.`,
			);
		throw new Error(
			`JSON dataset request failed with HTTP ${response.status}.`,
		);
	}
	const text = await response.text();
	if (new TextEncoder().encode(text).byteLength > maximumResponseBytes)
		throw new Error("JSON dataset response exceeded the build size limit.");
	const value: unknown = JSON.parse(text);
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw new Error("JSON dataset response has an invalid shape.");
	return value as DatasetApiResponse;
}

function datasetUrl(baseUrl: string, path: string): URL {
	const base = new URL(baseUrl);
	if (base.protocol !== "https:" && base.hostname !== "localhost")
		throw new Error("JSON dataset API must use HTTPS.");
	if (base.username || base.password || base.search || base.hash)
		throw new Error(
			"JSON dataset API URL must not contain credentials or query parameters.",
		);
	const basePath = base.pathname.replace(/\/$/u, "");
	return new URL(`${basePath}/${path}`, base.origin);
}

function articleQueryDigest(keys: readonly string[]): string {
	const payload = JSON.stringify([
		{ kind: "article", keys: [...keys].sort() },
	]);
	return `sha256:${createHash("sha256").update(payload).digest("hex")}`;
}

export function loadBuildDatasetSnapshots(
	articleKeys: readonly string[],
	env: {
		BLOG_CONTENT_MODE?: string;
		DEV?: boolean;
		SNOW_BASE_JSON_DATASETS_BASE_URL?: string;
		SNOW_BASE_JSON_DATASETS_TOKEN?: string;
		SNOW_RESTS_JSON_DATASETS_REQUIRED?: string | boolean;
		SNOW_RESTS_SITE_DATASET_BUNDLE?: string;
		SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST?: string;
	} & BuildDatasetSnapshotEnvironment = import.meta.env,
	root: string = process.cwd(),
): Promise<BuildDatasetSnapshots> {
	if (env.BLOG_CONTENT_MODE?.trim() === "test")
		return Promise.resolve(emptyBuildDatasetSnapshots());
	const target = resolveBuildDatasetSnapshotTarget(env);
	if (env.DEV && target === "local") {
		const paths = resolveBuildDatasetSnapshotPaths(target, root);
		const allowlist = new Set(
			(env.SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST ?? "")
				.split(",")
				.map((id) => id.trim())
				.filter(Boolean),
		);
		return Promise.resolve(
			readOptionalSnapshot(paths.snapshotPath).then(async (snapshot) =>
				resolveLocalBuildDatasetSnapshots(
					snapshot ??
						(await readOptionalSnapshot(
							paths.fallbackSnapshotPath,
						)),
					allowlist,
				),
			),
		);
	}
	if (articleKeys.length > 0)
		return loadBuildDatasetSnapshotsUncached(articleKeys, env, root);
	const cached = emptyKeyLoadCache.get(env);
	if (cached) return cached;
	const request = loadBuildDatasetSnapshotsUncached(articleKeys, env, root);
	emptyKeyLoadCache.set(env, request);
	void request.catch(() => {
		if (emptyKeyLoadCache.get(env) === request)
			emptyKeyLoadCache.delete(env);
	});
	return request;
}

async function loadBuildDatasetSnapshotsUncached(
	articleKeys: readonly string[],
	env: {
		DEV?: boolean;
		SNOW_BASE_JSON_DATASETS_BASE_URL?: string;
		SNOW_BASE_JSON_DATASETS_TOKEN?: string;
		SNOW_RESTS_JSON_DATASETS_REQUIRED?: string | boolean;
		SNOW_RESTS_SITE_DATASET_BUNDLE?: string;
		SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST?: string;
	} & BuildDatasetSnapshotEnvironment,
	root: string,
): Promise<BuildDatasetSnapshots> {
	const target = resolveBuildDatasetSnapshotTarget(env);
	const paths = resolveBuildDatasetSnapshotPaths(target, root);
	const bundleKey = env.SNOW_RESTS_SITE_DATASET_BUNDLE?.trim();
	const requiredValue = env.SNOW_RESTS_JSON_DATASETS_REQUIRED;
	const required =
		typeof requiredValue === "boolean"
			? String(requiredValue)
			: requiredValue?.trim();
	if (required && required !== "true" && required !== "false")
		throw new Error(
			"SNOW_RESTS_JSON_DATASETS_REQUIRED must be true or false.",
		);
	if (required === "true") {
		requiredEnv(
			"SNOW_BASE_JSON_DATASETS_BASE_URL",
			env.SNOW_BASE_JSON_DATASETS_BASE_URL,
		);
		requiredEnv(
			"SNOW_BASE_JSON_DATASETS_TOKEN",
			env.SNOW_BASE_JSON_DATASETS_TOKEN,
		);
		requiredEnv("SNOW_RESTS_SITE_DATASET_BUNDLE", bundleKey);
	}
	const allowlist = new Set(
		(env.SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST ?? "")
			.split(",")
			.map((id) => id.trim())
			.filter(Boolean),
	);
	if (!bundleKey && !env.SNOW_BASE_JSON_DATASETS_BASE_URL?.trim())
		return resolveLocalBuildDatasetSnapshots(
			(await readOptionalSnapshot(paths.snapshotPath)) ??
				(target === "local"
					? await readOptionalSnapshot(paths.fallbackSnapshotPath)
					: null),
			allowlist,
		);
	if (articleKeys.length === 0 && !bundleKey) {
		const lastKnownGood =
			(await readOptionalSnapshot(paths.candidatePath)) ??
			(await readLastKnownGood(target, root));
		return applyPublicationAllowlist(
			{ enabled: true, ...lastKnownGood },
			allowlist,
		);
	}
	const baseUrl = requiredEnv(
		"SNOW_BASE_JSON_DATASETS_BASE_URL",
		env.SNOW_BASE_JSON_DATASETS_BASE_URL,
	);
	const token = env.SNOW_BASE_JSON_DATASETS_TOKEN?.trim();
	const headers = new Headers({ Accept: "application/json" });
	if (token) headers.set("Authorization", `Bearer ${token}`);
	const staged = await readOptionalSnapshot(paths.candidatePath);
	if (
		staged &&
		articleKeys.every((articleKey) => articleKey in staged.articles)
	)
		return applyPublicationAllowlist(
			{ enabled: true, ...staged },
			allowlist,
		);
	const articles: Record<string, Record<string, BuildDatasetItem[]>> = {};
	const site: Record<string, BuildDatasetItem> = {};
	try {
		for (const articleKey of articleKeys) articles[articleKey] = {};
		for (
			let offset = 0;
			offset < articleKeys.length;
			offset += maximumBatchSize
		) {
			const chunk = articleKeys.slice(offset, offset + maximumBatchSize);
			let response: Response;
			try {
				response = await fetch(
					datasetUrl(baseUrl, "resources:snapshot"),
					{
						method: "POST",
						headers: new Headers({
							...Object.fromEntries(headers.entries()),
							"Content-Type": "application/json",
						}),
						body: JSON.stringify({
							resources: [{ kind: "article", keys: chunk }],
						}),
						signal: AbortSignal.timeout(20_000),
					},
				);
			} catch (error) {
				throw new UnavailableDatasetSourceError(
					"JSON dataset source is unavailable.",
					{ cause: error },
				);
			}
			const payload = await readJsonResponse(response);
			if (
				payload.schemaVersion !== 1 ||
				payload.complete !== true ||
				payload.nextCursor !== null ||
				typeof payload.queryDigest !== "string" ||
				!/^sha256:[a-f0-9]{64}$/u.test(payload.queryDigest) ||
				payload.queryDigest !== articleQueryDigest(chunk) ||
				typeof payload.snapshotDigest !== "string" ||
				!/^sha256:[a-f0-9]{64}$/u.test(payload.snapshotDigest) ||
				!payload.resources ||
				typeof payload.resources !== "object" ||
				Array.isArray(payload.resources)
			)
				throw new Error(
					"JSON dataset resource snapshot is incomplete or has an invalid shape.",
				);
			const articleItems = payload.resources.article;
			if (
				!articleItems ||
				typeof articleItems !== "object" ||
				Array.isArray(articleItems)
			)
				throw new Error(
					"JSON dataset article snapshot has an invalid shape.",
				);
			if (
				Object.keys(articleItems).length !== chunk.length ||
				chunk.some((articleKey) => !(articleKey in articleItems))
			)
				throw new Error("JSON dataset article snapshot is incomplete.");
			for (const [articleKey, slots] of Object.entries(articleItems)) {
				if (
					!chunk.includes(articleKey) ||
					!slots ||
					typeof slots !== "object" ||
					Array.isArray(slots)
				)
					throw new Error(
						"JSON dataset article response has an invalid shape.",
					);
				const parsedSlots: Record<string, BuildDatasetItem[]> = {};
				for (const [slotKey, values] of Object.entries(slots)) {
					if (
						!slotKey.trim() ||
						!Array.isArray(values) ||
						!values.every(isBuildDatasetItem)
					)
						throw new Error(
							"JSON dataset article response has an invalid shape.",
						);
					parsedSlots[slotKey] = values;
				}
				articles[articleKey] = parsedSlots;
			}
		}
		if (bundleKey) {
			let response: Response;
			try {
				response = await fetch(
					datasetUrl(
						baseUrl,
						`site-bundles/${encodeURIComponent(bundleKey)}`,
					),
					{ headers, signal: AbortSignal.timeout(20_000) },
				);
			} catch (error) {
				throw new UnavailableDatasetSourceError(
					"JSON dataset source is unavailable.",
					{ cause: error },
				);
			}
			const payload = await readJsonResponse(response);
			if (
				payload.bundleKey !== bundleKey ||
				!payload.items ||
				typeof payload.items !== "object" ||
				Array.isArray(payload.items)
			)
				throw new Error(
					"JSON dataset site bundle response has an invalid shape.",
				);
			for (const [memberKey, item] of Object.entries(payload.items)) {
				if (!memberKey.trim() || !isBuildDatasetItem(item))
					throw new Error(
						"JSON dataset site bundle response has an invalid shape.",
					);
				if (memberKey === "music-playlist") {
					const playlist = normalizeMetingPlaylistSnapshot(
						item.value,
					);
					if (!playlist)
						throw new Error(
							"JSON dataset music playlist has an invalid shape.",
						);
					site[memberKey] = { ...item, value: playlist };
				} else {
					site[memberKey] = item;
				}
			}
		}
	} catch (error) {
		if (!(error instanceof UnavailableDatasetSourceError)) throw error;
		const lastKnownGood = await readLastKnownGood(target, root);
		await stageSnapshot(lastKnownGood, target, root);
		return applyPublicationAllowlist(
			{ enabled: true, ...lastKnownGood },
			allowlist,
		);
	}
	if (articleKeys.length === 0) {
		try {
			const currentCandidate = validateBuildDatasetSnapshot(
				JSON.parse(await readFile(paths.candidatePath, "utf8")),
			);
			Object.assign(articles, currentCandidate.articles);
		} catch {
			// 站点 bundle 先于文章批量读取时，候选快照暂时只有站点数据。
		}
	}
	if (!bundleKey) {
		const previous =
			(await readOptionalSnapshot(paths.candidatePath)) ??
			(await readLastKnownGood(target, root));
		Object.assign(site, previous.site);
	}
	const uniqueItems = new Map<string, BuildDatasetItem>();
	for (const slots of Object.values(articles))
		for (const values of Object.values(slots))
			for (const item of values) uniqueItems.set(item.datasetId, item);
	for (const item of Object.values(site))
		uniqueItems.set(item.datasetId, item);
	const snapshots = applyPublicationAllowlist(
		{
			enabled: true,
			articles,
			site,
			provenance: [...uniqueItems.values()]
				.map(({ datasetId, revision, digest }) => ({
					datasetId,
					revision,
					digest,
				}))
				.sort((a, b) => a.datasetId.localeCompare(b.datasetId)),
		},
		allowlist,
	);
	await stageSnapshot(createBuildDatasetSnapshot(snapshots), target, root);
	return snapshots;
}

function applyPublicationAllowlist(
	snapshot: BuildDatasetSnapshots,
	allowlist: ReadonlySet<string>,
): BuildDatasetSnapshots {
	const items = new Map<string, BuildDatasetItem>();
	for (const slots of Object.values(snapshot.articles))
		for (const values of Object.values(slots))
			for (const item of values) items.set(item.datasetId, item);
	for (const item of Object.values(snapshot.site))
		items.set(item.datasetId, item);
	for (const item of items.values())
		if (item.accessPolicy === "private" && !allowlist.has(item.datasetId))
			throw new Error(
				`Private JSON dataset ${item.datasetId} is not approved for static publication.`,
			);
	return snapshot;
}

export type UmamiStatsSnapshot = Readonly<{
	pageviews: number;
	visitors: number;
	visits: number;
}>;

export function parseUmamiStats(value: unknown): UmamiStatsSnapshot | null {
	if (!value || typeof value !== "object" || Array.isArray(value))
		return null;
	const stats = value as Record<string, unknown>;
	const values = [stats.pageviews, stats.visitors, stats.visits];
	if (
		!values.every(
			(item) =>
				typeof item === "number" && Number.isFinite(item) && item >= 0,
		)
	)
		return null;
	return {
		pageviews: stats.pageviews as number,
		visitors: stats.visitors as number,
		visits: stats.visits as number,
	};
}

export function readUmamiStats(
	slots: Readonly<Record<string, readonly BuildDatasetItem[]>>,
): UmamiStatsSnapshot | null {
	for (const item of slots["umami-stats"] ?? []) {
		const stats = parseUmamiStats(item.value);
		if (stats) return stats;
	}
	return null;
}
