import type { AstroIntegration } from "astro";
import {
	clearBuildDatasetCandidate,
	promoteBuildDatasetSnapshotForTarget,
} from "../services/build-datasets";
import {
	resolveBuildDatasetSnapshotTarget,
	type BuildDatasetSnapshotEnvironment,
} from "../services/build-dataset-snapshot-paths";

export function buildDatasetSnapshotIntegration(
	env: BuildDatasetSnapshotEnvironment = process.env,
): AstroIntegration {
	const target = resolveBuildDatasetSnapshotTarget(env);
	return {
		name: "snow-rests-build-dataset-snapshot",
		hooks: {
			"astro:build:start": async () => {
				await clearBuildDatasetCandidate();
			},
			"astro:build:done": async () => {
				await promoteBuildDatasetSnapshotForTarget(target);
			},
		},
	};
}
