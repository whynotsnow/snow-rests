const freshnessTtl = 10 * 60 * 1000;
const failureCooldown = 60 * 1000;
const requestTimeout = 8 * 1000;
const persistentCachePrefix = "snow-rests:post-stats:v1:";

export type PageStats = {
	pageviews: number;
	visitors: number;
	visits: number;
};

type RefreshState = {
	refreshedAt: number;
	attemptedAt: number;
};

const refreshState = new Map<string, RefreshState>();
const inFlight = new Map<string, Promise<PageStats | null>>();
const cachedStats = new Map<string, PageStats>();

export function getCachedPostStats(path: string): PageStats | null {
	const memoryCache = cachedStats.get(path);
	if (memoryCache) return memoryCache;
	if (typeof window === "undefined") return null;
	try {
		const serialized = window.localStorage.getItem(
			`${persistentCachePrefix}${path}`,
		);
		if (!serialized) return null;
		const persistentCache = normalizeStats(JSON.parse(serialized));
		if (persistentCache) cachedStats.set(path, persistentCache);
		return persistentCache;
	} catch {
		return null;
	}
}

export function rememberPostStats(path: string, stats: PageStats): void {
	cachedStats.set(path, stats);
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(
			`${persistentCachePrefix}${path}`,
			JSON.stringify(stats),
		);
	} catch {
		// 存储不可用时继续使用当前页面内存缓存。
	}
}

function normalizeStats(value: unknown): PageStats | null {
	if (!value || typeof value !== "object") return null;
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

function isFresh(path: string, now: number): boolean {
	const state = refreshState.get(path);
	if (!state) return false;
	if (now - state.refreshedAt < freshnessTtl) return true;
	return now - state.attemptedAt < failureCooldown;
}

export function refreshPostStats(path: string): Promise<PageStats | null> {
	if (!path || typeof window === "undefined") return Promise.resolve(null);
	const umamiStats = window.umamiStats;
	if (!umamiStats) return Promise.resolve(null);

	const active = inFlight.get(path);
	if (active) return active;
	const now = Date.now();
	if (isFresh(path, now))
		return Promise.resolve(cachedStats.get(path) ?? null);

	const previous = refreshState.get(path);
	refreshState.set(path, {
		refreshedAt: previous?.refreshedAt ?? 0,
		attemptedAt: now,
	});

	let timeout: ReturnType<typeof setTimeout> | undefined;
	const request = Promise.race([
		Promise.resolve()
			.then(() => umamiStats.getPageStats(path))
			.then(normalizeStats)
			.catch(() => null),
		new Promise<null>((resolve) => {
			timeout = setTimeout(() => resolve(null), requestTimeout);
		}),
	])
		.then((stats) => {
			if (stats) {
				rememberPostStats(path, stats);
				refreshState.set(path, {
					refreshedAt: Date.now(),
					attemptedAt: now,
				});
			}
			return stats;
		})
		.finally(() => {
			if (timeout) clearTimeout(timeout);
			inFlight.delete(path);
		});
	inFlight.set(path, request);
	return request;
}
