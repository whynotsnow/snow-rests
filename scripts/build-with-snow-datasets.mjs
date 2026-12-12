import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { requestOAuthClientToken } from "./oauth-client-token.mjs";

const localEnvPath = resolve(process.cwd(), ".env.local");
const allowedLocalKeys = new Set([
	"SNOW_BASE_JSON_DATASETS_BASE_URL",
	"SNOW_RESTS_JSON_DATASETS_REQUIRED",
	"SNOW_RESTS_SITE_DATASET_BUNDLE",
	"SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST",
	"SNOW_BASE_JSON_DATASETS_CLIENT_ID",
	"SNOW_BASE_JSON_DATASETS_CLIENT_SECRET",
	"SNOW_RESTS_DATASET_RUNTIME_REVALIDATION",
]);

/** @typedef {Record<string, string | undefined>} DatasetBuildEnv */
/** @typedef {{ baseEnv?: DatasetBuildEnv, localEnv?: DatasetBuildEnv, fetchImpl?: typeof fetch }} PrepareEnvironmentOptions */
/** @typedef {{ baseEnv?: DatasetBuildEnv, localEnv?: DatasetBuildEnv, fetchImpl?: typeof fetch, spawnImpl?: typeof spawn }} BuildOptions */

function unquoteEnvValue(value) {
	const trimmed = value.trim();
	if (
		trimmed.length >= 2 &&
		((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
			(trimmed.startsWith("'") && trimmed.endsWith("'")))
	)
		return trimmed.slice(1, -1);
	return trimmed.replace(/\s+#.*$/u, "").trim();
}

/** @param {string} source @returns {DatasetBuildEnv} */
export function parseLocalEnv(source) {
	/** @type {DatasetBuildEnv} */
	const values = {};
	for (const line of source.split(/\r?\n/u)) {
		const match = line.match(
			/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/u,
		);
		if (!match || !allowedLocalKeys.has(match[1])) continue;
		values[match[1]] = unquoteEnvValue(match[2]);
	}
	return values;
}

/** @param {string} [path] @returns {Promise<DatasetBuildEnv>} */
export async function loadLocalDatasetEnv(path = localEnvPath) {
	try {
		return parseLocalEnv(await readFile(path, "utf8"));
	} catch (error) {
		if (
			error &&
			typeof error === "object" &&
			"code" in error &&
			error.code === "ENOENT"
		)
			return /** @type {DatasetBuildEnv} */ ({});
		throw new Error("Unable to read local Snow Base build configuration.");
	}
}

/** @param {PrepareEnvironmentOptions} [options] @returns {Promise<DatasetBuildEnv>} */
export async function prepareBuildEnvironment({
	baseEnv = process.env,
	localEnv = {},
	fetchImpl = fetch,
} = {}) {
	const env = { ...localEnv, ...baseEnv };
	const clientId = env.SNOW_BASE_JSON_DATASETS_CLIENT_ID?.trim();
	const clientSecret = env.SNOW_BASE_JSON_DATASETS_CLIENT_SECRET?.trim();
	const childEnv = { ...env };
	delete childEnv.SNOW_BASE_JSON_DATASETS_CLIENT_ID;
	delete childEnv.SNOW_BASE_JSON_DATASETS_CLIENT_SECRET;
	if (Boolean(clientId) !== Boolean(clientSecret))
		throw new Error(
			"Both Snow Base JSON dataset OAuth Client values must be configured locally.",
		);
	if (!clientId) return childEnv;
	if (env.SNOW_BASE_JSON_DATASETS_TOKEN?.trim()) return childEnv;

	const datasetBaseUrl = env.SNOW_BASE_JSON_DATASETS_BASE_URL?.trim();
	if (!datasetBaseUrl)
		throw new Error(
			"SNOW_BASE_JSON_DATASETS_BASE_URL is required when local OAuth credentials are configured.",
		);
	let apiBaseUrl;
	try {
		apiBaseUrl = new URL(datasetBaseUrl).origin;
	} catch {
		throw new Error("SNOW_BASE_JSON_DATASETS_BASE_URL is invalid.");
	}
	const { accessToken } = await requestOAuthClientToken({
		env: {
			SNOW_BASE_API_BASE_URL: apiBaseUrl,
			DEPLOYMENT_OAUTH_CLIENT_ID: clientId,
			DEPLOYMENT_OAUTH_CLIENT_SECRET: clientSecret,
		},
		requestedScopes: ["json-datasets:read"],
		fetchImpl,
	});
	childEnv.SNOW_BASE_JSON_DATASETS_TOKEN = accessToken;
	delete childEnv.SNOW_BASE_API_BASE_URL;
	return childEnv;
}

/** @param {string} command @param {BuildOptions} [options] */
export async function runBuild(
	command,
	{
		baseEnv = process.env,
		localEnv,
		fetchImpl = fetch,
		spawnImpl = spawn,
	} = {},
) {
	if (!command || !/^[a-z0-9:_-]+$/iu.test(command))
		throw new Error("A valid internal build command is required.");
	const config = localEnv ?? (await loadLocalDatasetEnv());
	const childEnv = await prepareBuildEnvironment({
		baseEnv,
		localEnv: config,
		fetchImpl,
	});
	childEnv.SNOW_RESTS_DATASET_SNAPSHOT_TARGET ??= "local";
	return await new Promise((resolveRun, rejectRun) => {
		const child = spawnImpl("pnpm", ["run", command], {
			cwd: process.cwd(),
			env: childEnv,
			stdio: "inherit",
		});
		child.once("error", rejectRun);
		child.once("exit", (code, signal) => {
			if (signal) {
				process.kill(process.pid, signal);
				return;
			}
			resolveRun(code ?? 1);
		});
	});
}

if (import.meta.url === `file://${process.argv[1]}`) {
	try {
		const exitCode = await runBuild(process.argv[2]);
		process.exitCode = exitCode;
	} catch (error) {
		console.error(
			error instanceof Error
				? error.message
				: "Snow Base dataset build preparation failed safely.",
		);
		process.exitCode = 1;
	}
}
