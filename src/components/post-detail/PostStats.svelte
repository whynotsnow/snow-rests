<script lang="ts">
	import { onMount } from "svelte";
	import { onPageLifecycle } from "@/utils/page-lifecycle";
	import { getCachedPostStats, refreshPostStats } from "./post-meta-stats";
	import type { PageStats } from "./post-meta-stats";

	export let path: string;
	export let initialStats: PageStats | null;
	export let buildDatasetMode: boolean;
	export let labels: {
		pageViews: string;
		visitors: string;
		visits: string;
		loading: string;
		unavailable: string;
	};

	let stats = initialStats;
	let requestFailed = false;
	let active = true;
	$: display = stats
		? `${labels.pageViews} ${stats.pageviews.toLocaleString()} · ${labels.visitors} ${stats.visitors.toLocaleString()} · ${labels.visits} ${stats.visits.toLocaleString()}`
		: buildDatasetMode || requestFailed
			? labels.unavailable
			: labels.loading;

	async function revalidate() {
		const freshStats = await refreshPostStats(path);
		if (!active) return;
		if (freshStats) {
			stats = freshStats;
			requestFailed = false;
		} else if (!stats) {
			requestFailed = true;
		}
	}

	onMount(() => {
		if (!stats) stats = getCachedPostStats(path);
		void revalidate();
		const unsubscribe = onPageLifecycle(
			"page-view",
			() => void revalidate(),
		);
		const onPageShow = (event: PageTransitionEvent) => {
			if (event.persisted) void revalidate();
		};
		window.addEventListener("pageshow", onPageShow);
		return () => {
			active = false;
			unsubscribe();
			window.removeEventListener("pageshow", onPageShow);
		};
	});
</script>

<span>
	<span class="page-views-display" aria-live="polite">{display}</span>
</span>
