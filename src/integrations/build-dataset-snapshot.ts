import type { AstroIntegration } from "astro";
import {
	clearBuildDatasetCandidate,
	promoteBuildDatasetSnapshot,
} from "../services/build-datasets";

export function buildDatasetSnapshotIntegration(): AstroIntegration {
	return {
		name: "snow-rests-build-dataset-snapshot",
		hooks: {
			"astro:build:start": async () => {
				await clearBuildDatasetCandidate();
			},
			"astro:build:done": async () => {
				await promoteBuildDatasetSnapshot();
			},
		},
	};
}
