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

type DatasetApiResponse = {
	items?: Record<string, unknown>;
	bundleKey?: string;
};

function isBuildDatasetItem(value: unknown): value is BuildDatasetItem {
	if (!value || typeof value !== "object" || Array.isArray(value))
		return false;
	const item = value as Partial<BuildDatasetItem>;
	return (
		typeof item.datasetId === "string" &&
		Number.isSafeInteger(item.revision) &&
		typeof item.digest === "string" &&
		(item.accessPolicy === "private" || item.accessPolicy === "public") &&
		"value" in item
	);
}

const maximumBatchSize = 25;
const maximumResponseBytes = 8 * 1024 * 1024;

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
	if (!response.ok)
		throw new Error(
			`JSON dataset request failed with HTTP ${response.status}.`,
		);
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

export async function loadBuildDatasetSnapshots(
	articleKeys: readonly string[],
	env: {
		SNOW_BASE_JSON_DATASETS_BASE_URL?: string;
		SNOW_BASE_JSON_DATASETS_TOKEN?: string;
		SNOW_RESTS_SITE_DATASET_BUNDLE?: string;
		SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST?: string;
	} = import.meta.env,
): Promise<BuildDatasetSnapshots> {
	const bundleKey = env.SNOW_RESTS_SITE_DATASET_BUNDLE?.trim();
	if (!bundleKey && !env.SNOW_BASE_JSON_DATASETS_BASE_URL?.trim())
		return { enabled: false, articles: {}, site: {}, provenance: [] };
	const baseUrl = requiredEnv(
		"SNOW_BASE_JSON_DATASETS_BASE_URL",
		env.SNOW_BASE_JSON_DATASETS_BASE_URL,
	);
	const token = env.SNOW_BASE_JSON_DATASETS_TOKEN?.trim();
	const allowlist = new Set(
		(env.SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST ?? "")
			.split(",")
			.map((id) => id.trim())
			.filter(Boolean),
	);
	const headers = new Headers({ Accept: "application/json" });
	if (token) headers.set("Authorization", `Bearer ${token}`);
	const articles: Record<string, Record<string, BuildDatasetItem[]>> = {};
	for (
		let offset = 0;
		offset < articleKeys.length;
		offset += maximumBatchSize
	) {
		const chunk = articleKeys.slice(offset, offset + maximumBatchSize);
		const response = await fetch(datasetUrl(baseUrl, "articles:batch"), {
			method: "POST",
			headers: new Headers({
				...Object.fromEntries(headers.entries()),
				"Content-Type": "application/json",
			}),
			body: JSON.stringify({ articleKeys: chunk }),
			signal: AbortSignal.timeout(20_000),
		});
		const payload = await readJsonResponse(response);
		for (const [articleKey, slots] of Object.entries(payload.items ?? {})) {
			if (!slots || typeof slots !== "object" || Array.isArray(slots))
				throw new Error(
					"JSON dataset article response has an invalid shape.",
				);
			const parsedSlots: Record<string, BuildDatasetItem[]> = {};
			for (const [slotKey, values] of Object.entries(slots)) {
				if (!Array.isArray(values) || !values.every(isBuildDatasetItem))
					throw new Error(
						"JSON dataset article response has an invalid shape.",
					);
				parsedSlots[slotKey] = values;
			}
			articles[articleKey] = parsedSlots;
		}
	}
	const site: Record<string, BuildDatasetItem> = {};
	if (bundleKey) {
		const response = await fetch(
			datasetUrl(
				baseUrl,
				`site-bundles/${encodeURIComponent(bundleKey)}`,
			),
			{
				headers,
				signal: AbortSignal.timeout(20_000),
			},
		);
		const payload = await readJsonResponse(response);
		for (const [memberKey, item] of Object.entries(payload.items ?? {})) {
			if (!isBuildDatasetItem(item))
				throw new Error(
					"JSON dataset site bundle response has an invalid shape.",
				);
			site[memberKey] = item;
		}
	}
	const uniqueItems = new Map<string, BuildDatasetItem>();
	for (const slots of Object.values(articles))
		for (const values of Object.values(slots))
			for (const item of values) uniqueItems.set(item.datasetId, item);
	for (const item of Object.values(site))
		uniqueItems.set(item.datasetId, item);
	for (const item of uniqueItems.values())
		if (item.accessPolicy === "private" && !allowlist.has(item.datasetId))
			throw new Error(
				`Private JSON dataset ${item.datasetId} is not approved for static publication.`,
			);
	return {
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
	};
}

export function readUmamiStats(
	slots: Readonly<Record<string, readonly BuildDatasetItem[]>>,
): Readonly<{ pageviews: number; visitors: number; visits: number }> | null {
	const candidates = slots["umami-stats"] ?? [];
	for (const item of candidates) {
		if (
			!item.value ||
			typeof item.value !== "object" ||
			Array.isArray(item.value)
		)
			continue;
		const value = item.value as Record<string, unknown>;
		if (
			[value.pageviews, value.visitors, value.visits].every(
				Number.isFinite,
			)
		) {
			return {
				pageviews: value.pageviews as number,
				visitors: value.visitors as number,
				visits: value.visits as number,
			};
		}
	}
	return null;
}
