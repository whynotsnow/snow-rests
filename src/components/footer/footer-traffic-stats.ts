const freshnessTtl = 10 * 60 * 1000;
const failureCooldown = 60 * 1000;
const requestTimeout = 8 * 1000;
const storageKey = "snow-rests:site-stats:v1";

export type SiteTrafficStats = {
	pageviews: number;
	visitors: number;
	visits: number;
};

type RefreshState = {
	refreshedAt: number;
	attemptedAt: number;
};

let refreshState: RefreshState | null = null;
let inFlight: Promise<SiteTrafficStats | null> | null = null;
let cachedStats: SiteTrafficStats | null = null;

function normalizeStats(value: unknown): SiteTrafficStats | null {
	if (!value || typeof value !== "object" || Array.isArray(value))
		return null;
	const stats = value as Record<string, unknown>;
	const values = [stats.pageviews, stats.visitors, stats.visits];
	if (
		!values.every(
			(item) =>
				typeof item === "number" && Number.isFinite(item) && item >= 0,
		)
	)
		return null;
	return {
		pageviews: stats.pageviews as number,
		visitors: stats.visitors as number,
		visits: stats.visits as number,
	};
}

export function getCachedSiteStats(): SiteTrafficStats | null {
	if (cachedStats) return cachedStats;
	if (typeof window === "undefined") return null;
	try {
		const serialized = window.localStorage.getItem(storageKey);
		if (!serialized) return null;
		cachedStats = normalizeStats(JSON.parse(serialized));
		return cachedStats;
	} catch {
		return null;
	}
}

export function rememberSiteStats(stats: SiteTrafficStats): void {
	cachedStats = stats;
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(storageKey, JSON.stringify(stats));
	} catch {
		// 存储不可用时继续使用当前页面内存缓存。
	}
}

function isFresh(now: number): boolean {
	if (!refreshState) return false;
	if (now - refreshState.refreshedAt < freshnessTtl) return true;
	return now - refreshState.attemptedAt < failureCooldown;
}

export function refreshSiteStats(): Promise<SiteTrafficStats | null> {
	if (typeof window === "undefined" || !window.umamiStats)
		return Promise.resolve(null);
	if (inFlight) return inFlight;
	const now = Date.now();
	if (isFresh(now)) return Promise.resolve(cachedStats);
	refreshState = {
		refreshedAt: refreshState?.refreshedAt ?? 0,
		attemptedAt: now,
	};

	let timeout: ReturnType<typeof setTimeout> | undefined;
	const request = Promise.race([
		Promise.resolve()
			.then(() => window.umamiStats?.getSiteStats())
			.then(normalizeStats)
			.catch(() => null),
		new Promise<null>((resolve) => {
			timeout = setTimeout(() => resolve(null), requestTimeout);
		}),
	])
		.then((stats) => {
			if (stats) {
				rememberSiteStats(stats);
				refreshState = { refreshedAt: Date.now(), attemptedAt: now };
			}
			return stats;
		})
		.finally(() => {
			if (timeout) clearTimeout(timeout);
			inFlight = null;
		});
	inFlight = request;
	return request;
}
