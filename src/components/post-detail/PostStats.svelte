<script lang="ts">
	import { onMount } from "svelte";
	import { onPageLifecycle } from "@/utils/page-lifecycle";
	import {
		getCachedPostStats,
		rememberPostStats,
		refreshPostStats,
	} from "./post-meta-stats";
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
	let pageviewsVersion = 0;
	let visitorsVersion = 0;
	let visitsVersion = 0;

	function statsChanged(current: PageStats | null, next: PageStats): boolean {
		return (
			!current ||
			current.pageviews !== next.pageviews ||
			current.visitors !== next.visitors ||
			current.visits !== next.visits
		);
	}

	function applyFreshStats(next: PageStats) {
		if (stats) {
			if (stats.pageviews !== next.pageviews) pageviewsVersion += 1;
			if (stats.visitors !== next.visitors) visitorsVersion += 1;
			if (stats.visits !== next.visits) visitsVersion += 1;
		}
		stats = next;
	}

	async function revalidate() {
		const freshStats = await refreshPostStats(path);
		if (!active) return;
		if (freshStats) {
			if (statsChanged(stats, freshStats)) applyFreshStats(freshStats);
			requestFailed = false;
		} else if (!stats) {
			requestFailed = true;
		}
	}

	onMount(() => {
		if (!stats) stats = getCachedPostStats(path);
		if (stats) rememberPostStats(path, stats);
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
		{#if stats}
			<span>{labels.pageViews}&nbsp;</span><span
				class="post-stats__number-window"
			>
				{#key pageviewsVersion}
					<span
						class={pageviewsVersion > 0
							? "post-stats__number-roll"
							: "post-stats__number"}
						>{stats.pageviews.toLocaleString()}</span
					>
				{/key}
			</span>
			<span> · {labels.visitors}&nbsp;</span><span
				class="post-stats__number-window"
			>
				{#key visitorsVersion}
					<span
						class={visitorsVersion > 0
							? "post-stats__number-roll"
							: "post-stats__number"}
						>{stats.visitors.toLocaleString()}</span
					>
				{/key}
			</span>
			<span> · {labels.visits}&nbsp;</span><span
				class="post-stats__number-window"
			>
				{#key visitsVersion}
					<span
						class={visitsVersion > 0
							? "post-stats__number-roll"
							: "post-stats__number"}
						>{stats.visits.toLocaleString()}</span
					>
				{/key}
			</span>
		{:else if buildDatasetMode || requestFailed}
			{labels.unavailable}
		{/if}
	</span>
</span>

<style>
	.post-stats__number-window {
		display: inline-grid;
		overflow: hidden;
		vertical-align: bottom;
	}

	.post-stats__number,
	.post-stats__number-roll {
		display: inline-block;
		grid-area: 1 / 1;
	}

	.post-stats__number-roll {
		animation: post-stats-number-roll 360ms cubic-bezier(0.2, 0, 0, 1);
	}

	@keyframes post-stats-number-roll {
		from {
			opacity: 0.35;
			transform: translateY(105%);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.post-stats__number-roll {
			animation: none;
		}
	}
</style>
