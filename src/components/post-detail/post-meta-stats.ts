import { onPageLifecycle } from "@/utils/page-lifecycle";

const freshnessTtl = 10 * 60 * 1000;
const failureCooldown = 60 * 1000;

type RefreshState = {
	refreshedAt: number;
	attemptedAt: number;
};

type PageStats = {
	pageviews: number;
	visitors: number;
	visits: number;
};

const refreshState = new Map<string, RefreshState>();
const inFlight = new Map<string, Promise<PageStats | null>>();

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

function renderStats(container: HTMLElement, stats: PageStats): void {
	const display = container.querySelector<HTMLElement>(".page-views-display");
	if (!display) return;
	const number = (value: number) => value.toLocaleString();
	display.textContent = `${container.dataset.pageViewsLabel ?? ""} ${number(stats.pageviews)} · ${container.dataset.visitorsLabel ?? ""} ${number(stats.visitors)} · ${container.dataset.visitsLabel ?? ""} ${number(stats.visits)}`;
}

function markUnavailableWhenEmpty(container: HTMLElement): void {
	if (container.dataset.hasInitialStats === "true") return;
	const display = container.querySelector<HTMLElement>(".page-views-display");
	if (display) display.textContent = container.dataset.unavailableLabel ?? "";
}

function isFresh(path: string, now: number): boolean {
	const state = refreshState.get(path);
	if (!state) return false;
	if (now - state.refreshedAt < freshnessTtl) return true;
	return now - state.attemptedAt < failureCooldown;
}

async function fetchPageStats(path: string): Promise<PageStats | null> {
	const active = inFlight.get(path);
	if (active) return active;
	if (!window.umamiStats) return null;
	const request = window.umamiStats
		.getPageStats(path)
		.then(normalizeStats)
		.catch(() => null);
	inFlight.set(path, request);
	try {
		return await request;
	} finally {
		inFlight.delete(path);
	}
}

async function updatePostStats(): Promise<void> {
	const container = document.querySelector<HTMLElement>(".umami-page-views");
	if (!container) return;
	const path = container.dataset.path ?? "";
	if (!path) return;
	const pending = inFlight.get(path);
	if (pending) {
		const stats = await pending;
		if (stats) renderIfActive(container, path, stats);
		return;
	}
	if (isFresh(path, Date.now())) return;
	if (!window.umamiStats) {
		markUnavailableWhenEmpty(container);
		return;
	}

	const now = Date.now();
	const previous = refreshState.get(path);
	refreshState.set(path, {
		refreshedAt: previous?.refreshedAt ?? 0,
		attemptedAt: now,
	});
	const stats = await fetchPageStats(path);
	if (!stats) {
		markUnavailableWhenEmpty(container);
		return;
	}

	refreshState.set(path, { refreshedAt: Date.now(), attemptedAt: now });
	renderIfActive(container, path, stats);
}

function renderIfActive(
	container: HTMLElement,
	path: string,
	stats: PageStats,
): void {
	const activeContainer =
		document.querySelector<HTMLElement>(".umami-page-views");
	if (
		activeContainer === container &&
		container.isConnected &&
		container.dataset.path === path
	)
		renderStats(container, stats);
}

onPageLifecycle("first-load", () => void updatePostStats());
onPageLifecycle("content-replace", () => void updatePostStats());
onPageLifecycle("page-view", () => void updatePostStats());

window.addEventListener("pageshow", (event) => {
	if (event.persisted) void updatePostStats();
});
