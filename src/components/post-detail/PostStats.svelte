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
		unavailable: string;
	};

	let stats = initialStats;
	let requestFailed = false;
	let active = true;
	let updateVersion = 0;
	$: display = stats
		? `${labels.pageViews} ${stats.pageviews.toLocaleString()} · ${labels.visitors} ${stats.visitors.toLocaleString()} · ${labels.visits} ${stats.visits.toLocaleString()}`
		: buildDatasetMode || requestFailed
			? labels.unavailable
			: "";

	function statsChanged(current: PageStats | null, next: PageStats): boolean {
		return (
			!current ||
			current.pageviews !== next.pageviews ||
			current.visitors !== next.visitors ||
			current.visits !== next.visits
		);
	}

	async function revalidate() {
		const freshStats = await refreshPostStats(path);
		if (!active) return;
		if (freshStats) {
			if (statsChanged(stats, freshStats)) updateVersion += 1;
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
	<span class="page-views-display" aria-live="polite">
		{#key updateVersion}
			<span
				class={updateVersion > 0
					? "post-stats__updated"
					: "post-stats__value"}>{display}</span
			>
		{/key}
	</span>
</span>

<style>
	.post-stats__updated {
		display: inline-block;
		animation: post-stats-update 420ms ease-out;
	}

	@keyframes post-stats-update {
		from {
			opacity: 0.05;
			transform: translateY(3px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.post-stats__updated {
			animation: none;
		}
	}
</style>
