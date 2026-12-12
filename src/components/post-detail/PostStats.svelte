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
	export let allowRevalidation = true;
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
	let pageviewsVersion = 0;
	let visitorsVersion = 0;
	let visitsVersion = 0;
	let outgoingStats: PageStats | null = null;
	let outgoingStatsTimer: ReturnType<typeof setTimeout> | undefined;

	function numberRollDuration() {
		return window.matchMedia("(prefers-reduced-motion: reduce)").matches
			? 0
			: 360;
	}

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
			outgoingStats = stats;
			if (stats.pageviews !== next.pageviews) pageviewsVersion += 1;
			if (stats.visitors !== next.visitors) visitorsVersion += 1;
			if (stats.visits !== next.visits) visitsVersion += 1;
			if (outgoingStatsTimer) clearTimeout(outgoingStatsTimer);
			outgoingStatsTimer = setTimeout(() => {
				outgoingStats = null;
				outgoingStatsTimer = undefined;
			}, numberRollDuration());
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
		if (!allowRevalidation) return;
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
			if (outgoingStatsTimer) clearTimeout(outgoingStatsTimer);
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
				{#if outgoingStats && outgoingStats.pageviews !== stats.pageviews}
					<span class="post-stats__number-exit" aria-hidden="true"
						>{outgoingStats.pageviews.toLocaleString()}</span
					>
				{/if}
				{#key pageviewsVersion}
					{#if pageviewsVersion > 0}
						<span class="post-stats__number-roll"
							>{stats.pageviews.toLocaleString()}</span
						>
					{:else}
						<span class="post-stats__number"
							>{stats.pageviews.toLocaleString()}</span
						>
					{/if}
				{/key}
			</span>
			<span> · {labels.visitors}&nbsp;</span><span
				class="post-stats__number-window"
			>
				{#if outgoingStats && outgoingStats.visitors !== stats.visitors}
					<span class="post-stats__number-exit" aria-hidden="true"
						>{outgoingStats.visitors.toLocaleString()}</span
					>
				{/if}
				{#key visitorsVersion}
					{#if visitorsVersion > 0}
						<span class="post-stats__number-roll"
							>{stats.visitors.toLocaleString()}</span
						>
					{:else}
						<span class="post-stats__number"
							>{stats.visitors.toLocaleString()}</span
						>
					{/if}
				{/key}
			</span>
			<span> · {labels.visits}&nbsp;</span><span
				class="post-stats__number-window"
			>
				{#if outgoingStats && outgoingStats.visits !== stats.visits}
					<span class="post-stats__number-exit" aria-hidden="true"
						>{outgoingStats.visits.toLocaleString()}</span
					>
				{/if}
				{#key visitsVersion}
					{#if visitsVersion > 0}
						<span class="post-stats__number-roll"
							>{stats.visits.toLocaleString()}</span
						>
					{:else}
						<span class="post-stats__number"
							>{stats.visits.toLocaleString()}</span
						>
					{/if}
				{/key}
			</span>
		{:else if requestFailed}
			{labels.unavailable}
		{:else}
			{labels.loading}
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
	.post-stats__number-roll,
	.post-stats__number-exit {
		display: inline-block;
		grid-area: 1 / 1;
	}

	.post-stats__number-roll {
		animation: post-stats-number-enter 360ms cubic-bezier(0.2, 0, 0, 1);
	}

	.post-stats__number-exit {
		animation: post-stats-number-exit 360ms cubic-bezier(0.2, 0, 0, 1);
	}

	@keyframes post-stats-number-enter {
		from {
			opacity: 0.35;
			transform: translateY(105%);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@keyframes post-stats-number-exit {
		from {
			opacity: 1;
			transform: translateY(0);
		}
		to {
			opacity: 0.35;
			transform: translateY(-105%);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.post-stats__number-roll,
		.post-stats__number-exit {
			animation: none;
		}
	}
</style>
