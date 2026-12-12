<script lang="ts">
	import { onMount } from "svelte";
	import { onPageLifecycle } from "@/utils/page-lifecycle";
	import {
		getCachedSiteStats,
		refreshSiteStats,
		rememberSiteStats,
		type SiteTrafficStats,
	} from "./footer-traffic-stats";

	export let initialStats: SiteTrafficStats | null;
	export let allowRevalidation = true;
	export let labels: {
		pageViews: string;
		visitors: string;
		visits: string;
		loading: string;
		unavailable: string;
	};

	const metrics = [
		{ key: "pageviews", labelKey: "pageViews" },
		{ key: "visitors", labelKey: "visitors" },
		{ key: "visits", labelKey: "visits" },
	] as const;

	let stats = initialStats;
	let requestFailed = false;
	let active = true;
	let versions = { pageviews: 0, visitors: 0, visits: 0 };
	let outgoingStats: SiteTrafficStats | null = null;
	let outgoingStatsTimer: ReturnType<typeof setTimeout> | undefined;

	function statsChanged(
		current: SiteTrafficStats | null,
		next: SiteTrafficStats,
	) {
		return (
			!current ||
			current.pageviews !== next.pageviews ||
			current.visitors !== next.visitors ||
			current.visits !== next.visits
		);
	}

	function applyFreshStats(next: SiteTrafficStats) {
		if (stats) {
			outgoingStats = stats;
			versions = {
				pageviews:
					versions.pageviews +
					Number(stats.pageviews !== next.pageviews),
				visitors:
					versions.visitors +
					Number(stats.visitors !== next.visitors),
				visits: versions.visits + Number(stats.visits !== next.visits),
			};
			if (outgoingStatsTimer) clearTimeout(outgoingStatsTimer);
			outgoingStatsTimer = setTimeout(
				() => {
					outgoingStats = null;
					outgoingStatsTimer = undefined;
				},
				window.matchMedia("(prefers-reduced-motion: reduce)").matches
					? 0
					: 360,
			);
		}
		stats = next;
	}

	async function revalidate() {
		const freshStats = await refreshSiteStats();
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
		if (!stats) stats = getCachedSiteStats();
		if (stats) rememberSiteStats(stats);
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

<span class="footer-stats__traffic" aria-live="polite">
	{#if stats}
		{#each metrics as metric, index (metric.key)}
			{#if index > 0}<span> · </span>{/if}
			<span>{labels[metric.labelKey]}&nbsp;</span><span
				class="footer-stats__number-window"
			>
				{#if outgoingStats && outgoingStats[metric.key] !== stats[metric.key]}
					<span class="footer-stats__number-exit" aria-hidden="true">
						{outgoingStats[metric.key].toLocaleString()}
					</span>
				{/if}
				{#key versions[metric.key]}
					{#if versions[metric.key] > 0}
						<span class="footer-stats__number-roll">
							{stats[metric.key].toLocaleString()}
						</span>
					{:else}
						<span class="footer-stats__number">
							{stats[metric.key].toLocaleString()}
						</span>
					{/if}
				{/key}
			</span>
		{/each}
	{:else if requestFailed}
		{labels.unavailable}
	{:else}
		{labels.loading}
	{/if}
</span>

<style>
	.footer-stats__traffic {
		color: var(--text-muted);
	}

	.footer-stats__number-window {
		display: inline-grid;
		overflow: hidden;
		vertical-align: bottom;
	}

	.footer-stats__number,
	.footer-stats__number-roll,
	.footer-stats__number-exit {
		display: inline-block;
		grid-area: 1 / 1;
	}

	.footer-stats__number-roll {
		animation: footer-stats-number-enter 360ms cubic-bezier(0.2, 0, 0, 1);
	}

	.footer-stats__number-exit {
		animation: footer-stats-number-exit 360ms cubic-bezier(0.2, 0, 0, 1);
	}

	@keyframes footer-stats-number-enter {
		from {
			opacity: 0.35;
			transform: translateY(105%);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@keyframes footer-stats-number-exit {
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
		.footer-stats__number-roll,
		.footer-stats__number-exit {
			animation: none;
		}
	}
</style>
