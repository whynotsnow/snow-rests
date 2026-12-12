import { resolve } from "node:path";

export type BuildDatasetSnapshotTarget = "local" | "release";

export type BuildDatasetSnapshotEnvironment = Readonly<{
	SNOW_RESTS_DATASET_SNAPSHOT_TARGET?: string;
	SNOW_RESTS_DATASET_RUNTIME_REVALIDATION?: string | boolean;
}>;

export type BuildDatasetSnapshotPaths = Readonly<{
	snapshotPath: string;
	fallbackSnapshotPath: string;
	candidatePath: string;
}>;

export function resolveBuildDatasetSnapshotTarget(
	env: BuildDatasetSnapshotEnvironment = import.meta.env,
): BuildDatasetSnapshotTarget {
	const target = env.SNOW_RESTS_DATASET_SNAPSHOT_TARGET?.trim();
	if (!target) return "local";
	if (target === "local" || target === "release") return target;
	throw new Error(
		"SNOW_RESTS_DATASET_SNAPSHOT_TARGET must be local or release.",
	);
}

export function isBuildDatasetRuntimeRevalidationEnabled(
	env: BuildDatasetSnapshotEnvironment = import.meta.env,
): boolean {
	const configured = String(
		env.SNOW_RESTS_DATASET_RUNTIME_REVALIDATION ?? "",
	).trim();
	if (configured === "true") return true;
	if (configured === "false") return false;
	return resolveBuildDatasetSnapshotTarget(env) === "release";
}

export function resolveBuildDatasetSnapshotPaths(
	target: BuildDatasetSnapshotTarget,
	root: string = process.cwd(),
): BuildDatasetSnapshotPaths {
	return {
		snapshotPath: resolve(
			root,
			"src/data",
			target === "local"
				? "build-dataset-snapshot.local.json"
				: "build-dataset-snapshot.json",
		),
		fallbackSnapshotPath: resolve(
			root,
			"src/data/build-dataset-snapshot.json",
		),
		candidatePath: resolve(
			root,
			".astro",
			`build-dataset-candidate-${target}.json`,
		),
	};
}
