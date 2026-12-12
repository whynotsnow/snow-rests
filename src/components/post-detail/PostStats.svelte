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
		if (!stats) {
			const cachedStats = getCachedPostStats(path);
			if (cachedStats) updateVersion += 1;
			stats = cachedStats;
		}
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
		margin-inline: -0.12em;
		padding-inline: 0.12em;
		border-radius: 0.2em;
		animation: post-stats-update 800ms ease-out;
	}

	@keyframes post-stats-update {
		0% {
			opacity: 0.15;
			transform: translateY(0.45em) scale(0.97);
			color: var(--accent);
			background-color: color-mix(
				in srgb,
				var(--accent) 22%,
				transparent
			);
			box-shadow: 0 0 0 0.2em
				color-mix(in srgb, var(--accent) 22%, transparent);
		}
		35% {
			opacity: 1;
			transform: translateY(0) scale(1);
			color: var(--accent);
			background-color: color-mix(
				in srgb,
				var(--accent) 22%,
				transparent
			);
			box-shadow: 0 0 0 0.2em
				color-mix(in srgb, var(--accent) 22%, transparent);
		}
		65% {
			color: var(--accent);
			background-color: color-mix(
				in srgb,
				var(--accent) 14%,
				transparent
			);
			box-shadow: 0 0 0 0.12em
				color-mix(in srgb, var(--accent) 14%, transparent);
		}
		100% {
			opacity: 1;
			transform: translateY(0) scale(1);
			color: inherit;
			background-color: transparent;
			box-shadow: 0 0 0 0 transparent;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.post-stats__updated {
			animation: none;
		}
	}
</style>
