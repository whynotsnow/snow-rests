import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const scriptPath = resolve(
	dirname(fileURLToPath(import.meta.url)),
	"../../../public/js/umami-share.js",
);
const script = readFileSync(scriptPath, "utf8");

async function readSiteStats(shareUrl: string) {
	const requests: Array<{ url: string; headers?: HeadersInit }> = [];
	const fetch = async (input: string | URL, init?: RequestInit) => {
		requests.push({ url: String(input), headers: init?.headers });
		const payload =
			requests.length === 1
				? { websiteId: "site-id", token: "share-token" }
				: { pageviews: 12, visitors: 8, visits: 10 };
		return {
			ok: true,
			status: 200,
			json: async () => payload,
		};
	};
	const window: {
		umamiStats?: { getSiteStats: () => Promise<unknown> };
	} = {};

	runInNewContext(script, {
		document: { currentScript: { dataset: { shareUrl } } },
		fetch,
		Map,
		Date,
		URL,
		URLSearchParams,
		window,
	});

	return {
		stats: await window.umamiStats?.getSiteStats(),
		requests,
	};
}

describe("Umami Share API URL resolution", () => {
	it.each([
		[
			"Umami Cloud regional share",
			"https://cloud.umami.is/analytics/us/share/share-id",
			"https://cloud.umami.is/analytics/us/api/share/share-id",
			"/analytics/us/api/websites/site-id/stats",
		],
		[
			"self-hosted share",
			"https://umami.example/share/share-id",
			"https://umami.example/api/share/share-id",
			"/api/websites/site-id/stats",
		],
	])(
		"preserves the API base path for %s",
		async (_name, shareUrl, shareRequest, statsPath) => {
			const result = await readSiteStats(shareUrl);

			expect(result.stats).toEqual({
				pageviews: 12,
				visitors: 8,
				visits: 10,
			});
			expect(result.requests).toHaveLength(2);
			expect(result.requests[0].url).toBe(shareRequest);
			expect(new URL(result.requests[1].url).pathname).toBe(statsPath);
		},
	);
});
