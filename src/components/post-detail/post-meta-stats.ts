import { onPageLifecycle } from "@/utils/page-lifecycle";

async function updatePostStats() {
	const container = document.querySelector<HTMLElement>(".umami-page-views");
	const display = container?.querySelector<HTMLElement>(
		".page-views-display",
	);
	if (!container || !display || container.dataset.buildDatasetMode === "true")
		return;
	if (!window.umamiStats) {
		display.textContent = container.dataset.unavailableLabel ?? "";
		return;
	}

	try {
		const stats = await window.umamiStats.getPageStats(
			container.dataset.path ?? "",
		);
		const number = (value?: number) => Number(value ?? 0).toLocaleString();
		const pageViewsText = container.dataset.pageViewsLabel ?? "";
		const visitorsText = container.dataset.visitorsLabel ?? "";
		const visitsText = container.dataset.visitsLabel ?? "";
		display.textContent = `${pageViewsText} ${number(stats.pageviews)} · ${visitorsText} ${number(stats.visitors)} · ${visitsText} ${number(stats.visits)}`;
	} catch {
		display.textContent = container.dataset.unavailableLabel ?? "";
	}
}

onPageLifecycle("first-load", updatePostStats);
onPageLifecycle("page-view", updatePostStats);
