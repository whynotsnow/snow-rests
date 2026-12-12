/// <reference types="astro/client" />
/// <reference path="../.astro/types.d.ts" />

interface ImportMetaEnv {
	readonly UMAMI_SHARE_URL?: string;
	readonly SNOW_BASE_JSON_DATASETS_BASE_URL?: string;
	readonly SNOW_BASE_JSON_DATASETS_TOKEN?: string;
	readonly SNOW_RESTS_JSON_DATASETS_REQUIRED?: string;
	readonly SNOW_RESTS_SITE_DATASET_BUNDLE?: string;
	readonly SNOW_RESTS_DATASET_PUBLICATION_ALLOWLIST?: string;
	readonly SNOW_RESTS_DATASET_SNAPSHOT_TARGET?: string;
	readonly SNOW_RESTS_DATASET_RUNTIME_REVALIDATION?: string;
	readonly GTM_ID?: string;
	readonly CLARITY_PROJECT_ID?: string;
	readonly MONGODB_URI?: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
