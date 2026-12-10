import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { AstroIntegration } from "astro";

const snapshotPath = resolve(
	process.cwd(),
	"src/data/build-dataset-snapshot.json",
);
const candidatePath = resolve(
	process.cwd(),
	".astro/build-dataset-candidate.json",
);

type SnapshotEnvelope = {
	schemaVersion: 1;
	dataVersion: string;
	generatedAt: string | null;
	sourceRevision: string | null;
	articles: Record<string, Record<string, unknown[]>>;
	site: Record<string, Record<string, unknown>>;
	provenance: Array<{
		datasetId: string;
		revision: number;
		digest: string;
	}>;
};

function validateSnapshot(value: unknown): SnapshotEnvelope {
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw new Error(
			"Build dataset snapshot candidate has an invalid shape.",
		);
	const snapshot = value as Partial<SnapshotEnvelope>;
	if (
		snapshot.schemaVersion !== 1 ||
		typeof snapshot.dataVersion !== "string" ||
		!(
			snapshot.generatedAt === null ||
			typeof snapshot.generatedAt === "string"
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
		throw new Error(
			"Build dataset snapshot candidate has an invalid shape.",
		);
	for (const [articleKey, slots] of Object.entries(snapshot.articles)) {
		if (
			!articleKey.startsWith("/") ||
			!slots ||
			typeof slots !== "object" ||
			Array.isArray(slots)
		)
			throw new Error(
				"Build dataset snapshot candidate has an invalid article entry.",
			);
		for (const items of Object.values(slots))
			if (!Array.isArray(items) || !items.every(isDatasetItem))
				throw new Error(
					"Build dataset snapshot candidate has an invalid article entry.",
				);
	}
	for (const [memberKey, item] of Object.entries(snapshot.site)) {
		if (!isDatasetItem(item))
			throw new Error(
				"Build dataset snapshot candidate has an invalid site entry.",
			);
		if (memberKey === "music-playlist" && !isMetingPlaylist(item.value))
			throw new Error(
				"Build dataset snapshot candidate has an invalid music playlist.",
			);
	}
	if (!snapshot.provenance.every(isProvenance))
		throw new Error(
			"Build dataset snapshot candidate has invalid provenance.",
		);
	const payload = {
		articles: snapshot.articles,
		site: snapshot.site,
		provenance: snapshot.provenance,
	};
	const dataVersion = createHash("sha256")
		.update(JSON.stringify(payload))
		.digest("hex")
		.slice(0, 16);
	if (snapshot.dataVersion !== dataVersion)
		throw new Error(
			"Build dataset snapshot candidate digest does not match its payload.",
		);
	return snapshot as SnapshotEnvelope;
}

function isDatasetItem(value: unknown): value is Record<string, unknown> {
	if (!value || typeof value !== "object" || Array.isArray(value))
		return false;
	const item = value as Record<string, unknown>;
	return (
		typeof item.datasetId === "string" &&
		Number.isSafeInteger(item.revision) &&
		Number(item.revision) > 0 &&
		typeof item.digest === "string" &&
		/^sha256:[a-f0-9]{64}$/u.test(item.digest) &&
		(item.accessPolicy === "private" || item.accessPolicy === "public") &&
		"value" in item
	);
}

function isProvenance(
	value: unknown,
): value is SnapshotEnvelope["provenance"][number] {
	if (!value || typeof value !== "object" || Array.isArray(value))
		return false;
	const item = value as Record<string, unknown>;
	return (
		typeof item.datasetId === "string" &&
		Number.isSafeInteger(item.revision) &&
		typeof item.digest === "string" &&
		/^sha256:[a-f0-9]{64}$/u.test(item.digest)
	);
}

function isMetingPlaylist(value: unknown): boolean {
	if (!Array.isArray(value) || value.length === 0) return false;
	const ids = new Set<string>();
	return value.every((song) => {
		if (!song || typeof song !== "object" || Array.isArray(song))
			return false;
		const item = song as Record<string, unknown>;
		const id =
			typeof item.id === "string" || typeof item.id === "number"
				? String(item.id).trim()
				: "";
		const title =
			(typeof item.name === "string" && item.name.trim()) ||
			(typeof item.title === "string" && item.title.trim());
		if (
			!id ||
			ids.has(id) ||
			!title ||
			typeof item.url !== "string" ||
			!item.url.trim()
		)
			return false;
		ids.add(id);
		return true;
	});
}

async function clearCandidate(): Promise<void> {
	await Promise.all([
		rm(candidatePath, { force: true }),
		rm(`${candidatePath}.tmp`, { force: true }),
	]);
}

async function promoteCandidate(): Promise<void> {
	let candidate: SnapshotEnvelope;
	try {
		candidate = validateSnapshot(
			JSON.parse(await readFile(candidatePath, "utf8")),
		);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
		throw error;
	}
	try {
		const current = validateSnapshot(
			JSON.parse(await readFile(snapshotPath, "utf8")),
		);
		if (current.dataVersion === candidate.dataVersion) return;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
	}
	await mkdir(resolve(process.cwd(), "src/data"), { recursive: true });
	const temporary = `${snapshotPath}.tmp`;
	await writeFile(
		temporary,
		`${JSON.stringify(candidate, null, 2)}\n`,
		"utf8",
	);
	await rename(temporary, snapshotPath);
}

export function buildDatasetSnapshotIntegration(): AstroIntegration {
	return {
		name: "snow-rests-build-dataset-snapshot",
		hooks: {
			"astro:build:start": clearCandidate,
			"astro:build:done": promoteCandidate,
		},
	};
}
