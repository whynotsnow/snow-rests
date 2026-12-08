import { onPageLifecycle } from "@/utils/page-lifecycle";

const DAY_IN_MS = 24 * 60 * 60 * 1000;

function getDaysSince(value: string, round: "ceil" | "floor"): number {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return 0;

	const difference = Math.max(0, Date.now() - date.getTime());
	return Math[round](difference / DAY_IN_MS);
}

function updateDateStats(root: HTMLElement) {
	const startDate = root.dataset.siteStartDate;
	const lastActivityDate = root.dataset.lastActivityDate;

	if (startDate) {
		const runningDays = root.querySelector<HTMLElement>(
			'[data-footer-stat="running-days"]',
		);
		if (runningDays)
			runningDays.textContent = String(getDaysSince(startDate, "ceil"));
	}

	if (lastActivityDate) {
		const lastUpdate = root.querySelector<HTMLElement>(
			'[data-footer-stat="last-update"]',
		);
		if (lastUpdate) {
			lastUpdate.textContent = String(
				getDaysSince(lastActivityDate, "floor"),
			);
		}
	}
}

async function updateTrafficStats(root: HTMLElement) {
	const traffic = root.querySelector<HTMLElement>("[data-footer-traffic]");
	if (!traffic) return;
	if (!window.umamiStats) {
		traffic.textContent = traffic.dataset.unavailableLabel ?? "";
		traffic.hidden = false;
		return;
	}

	try {
		const stats = await window.umamiStats.getSiteStats();
		const pageViewsLabel = traffic.dataset.pageViewsLabel ?? "";
		const visitorsLabel = traffic.dataset.visitorsLabel ?? "";
		const visitsLabel = traffic.dataset.visitsLabel ?? "";
		const number = (value?: number) => Number(value ?? 0).toLocaleString();
		traffic.textContent = `${pageViewsLabel} ${number(stats.pageviews)} · ${visitorsLabel} ${number(stats.visitors)} · ${visitsLabel} ${number(stats.visits)}`;
		traffic.hidden = false;
	} catch {
		traffic.textContent = traffic.dataset.unavailableLabel ?? "";
		traffic.hidden = false;
	}
}

function initFooterStats() {
	const root = document.querySelector<HTMLElement>(".footer-stats");
	if (!root) return;

	updateDateStats(root);
	void updateTrafficStats(root);
}

onPageLifecycle("first-load", initFooterStats);
onPageLifecycle("page-view", initFooterStats);
