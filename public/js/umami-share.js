/* global document, fetch, URL, URLSearchParams, window -- 浏览器脚本运行环境提供 */
((global) => {
	const cache = new Map();
	const cacheTtl = 10 * 60 * 1000;
	const shareConfig = (() => {
		const shareUrl = document.currentScript?.dataset.shareUrl;
		if (!shareUrl) return null;
		try {
			const url = new URL(shareUrl);
			const segments = url.pathname.split("/").filter(Boolean);
			const shareIndex = segments.lastIndexOf("share");
			const shareId = segments[shareIndex + 1];
			if (shareIndex < 0 || !shareId) return null;

			const apiPrefix = segments.slice(0, shareIndex).join("/");
			return {
				apiBaseUrl: `${url.origin}${apiPrefix ? `/${apiPrefix}` : ""}`,
				shareId,
			};
		} catch {
			return null;
		}
	})();

	let shareContextPromise;

	async function getShareContext() {
		if (!shareConfig) throw new Error("Umami share URL is missing");
		if (!shareContextPromise) {
			shareContextPromise = fetch(
				`${shareConfig.apiBaseUrl}/api/share/${encodeURIComponent(shareConfig.shareId)}`,
			)
				.then(async (response) => {
					if (!response.ok)
						throw new Error("Umami share is unavailable");
					const share = await response.json();
					if (!share.websiteId || !share.token) {
						throw new Error("Umami share response is incomplete");
					}
					return { websiteId: share.websiteId, token: share.token };
				})
				.catch((error) => {
					shareContextPromise = undefined;
					throw error;
				});
		}
		return shareContextPromise;
	}

	async function fetchStats(path, retryWithFreshShare = true) {
		const cached = cache.get(path);
		if (cached && Date.now() - cached.timestamp < cacheTtl) {
			return cached.value;
		}

		const { websiteId, token } = await getShareContext();
		const query = new URLSearchParams({
			startAt: "0",
			endAt: String(Date.now()),
		});
		if (path) query.set("path", path);

		const response = await fetch(
			`${shareConfig.apiBaseUrl}/api/websites/${encodeURIComponent(websiteId)}/stats?${query}`,
			{
				headers: {
					"x-umami-share-context": "1",
					"x-umami-share-token": token,
				},
			},
		);
		if (response.status === 401 && retryWithFreshShare) {
			shareContextPromise = undefined;
			return fetchStats(path, false);
		}
		if (!response.ok) throw new Error("Umami stats are unavailable");
		const value = await response.json();
		cache.set(path, { timestamp: Date.now(), value });
		return value;
	}

	global.umamiStats = {
		getSiteStats: () => fetchStats(""),
		getPageStats: (path) => fetchStats(path),
		clearCache: () => cache.clear(),
	};
})(window);
