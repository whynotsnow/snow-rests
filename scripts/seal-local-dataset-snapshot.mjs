import { createHash } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const snapshotPath = resolve(
	process.cwd(),
	"src/data/build-dataset-snapshot.local.json",
);

/**
 * @param {unknown} value
 * @returns {{schemaVersion: 1, dataVersion: string, generatedAt: string | null, sourceRevision: string | null, articles: Record<string, unknown>, site: Record<string, unknown>, provenance: unknown[]}}
 */
export function resealLocalSnapshot(value) {
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw new Error("Local dataset snapshot must be a JSON object.");
	const snapshot = /** @type {Record<string, unknown>} */ (value);
	if (
		snapshot.schemaVersion !== 1 ||
		!snapshot.articles ||
		typeof snapshot.articles !== "object" ||
		Array.isArray(snapshot.articles) ||
		!snapshot.site ||
		typeof snapshot.site !== "object" ||
		Array.isArray(snapshot.site) ||
		!Array.isArray(snapshot.provenance)
	)
		throw new Error("Local dataset snapshot has an invalid envelope.");
	const payload = {
		articles: snapshot.articles,
		site: snapshot.site,
		provenance: snapshot.provenance,
	};
	const dataVersion = createHash("sha256")
		.update(JSON.stringify(payload))
		.digest("hex")
		.slice(0, 16);
	return {
		schemaVersion: 1,
		dataVersion,
		generatedAt:
			typeof snapshot.generatedAt === "string" ||
			snapshot.generatedAt === null
				? snapshot.generatedAt
				: null,
		sourceRevision:
			typeof snapshot.sourceRevision === "string" ||
			snapshot.sourceRevision === null
				? snapshot.sourceRevision
				: null,
		articles: /** @type {Record<string, unknown>} */ (snapshot.articles),
		site: /** @type {Record<string, unknown>} */ (snapshot.site),
		provenance: snapshot.provenance,
	};
}

async function main() {
	const snapshot = JSON.parse(await readFile(snapshotPath, "utf8"));
	const sealed = resealLocalSnapshot(snapshot);
	const temporary = `${snapshotPath}.tmp`;
	await writeFile(temporary, `${JSON.stringify(sealed, null, 2)}\n`, "utf8");
	await rename(temporary, snapshotPath);
	console.log("Updated the local dataset snapshot version.");
}

if (import.meta.url === `file://${process.argv[1]}`) {
	try {
		await main();
	} catch (error) {
		console.error(
			error instanceof Error
				? error.message
				: "Unable to seal the local dataset snapshot.",
		);
		process.exitCode = 1;
	}
}
