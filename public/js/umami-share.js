/* global document, fetch, URL, URLSearchParams, window -- 浏览器脚本运行环境提供 */
((global) => {
	const cache = new Map();
	const cacheTtl = 10 * 60 * 1000;
	const apiOrigin = (() => {
		const shareUrl = document.currentScript?.dataset.shareUrl;
		if (!shareUrl) return null;
		try {
			return new URL(shareUrl).origin;
		} catch {
			return null;
		}
	})();
	const shareId = (() => {
		const shareUrl = document.currentScript?.dataset.shareUrl;
		if (!shareUrl) return null;
		try {
			return (
				new URL(shareUrl).pathname.split("/").filter(Boolean).at(-1) ??
				null
			);
		} catch {
			return null;
		}
	})();

	let shareContextPromise;

	async function getShareContext() {
		if (!apiOrigin || !shareId)
			throw new Error("Umami share URL is missing");
		if (!shareContextPromise) {
			shareContextPromise = fetch(
				`${apiOrigin}/api/share/${encodeURIComponent(shareId)}`,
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
			`${apiOrigin}/api/websites/${encodeURIComponent(websiteId)}/stats?${query}`,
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
