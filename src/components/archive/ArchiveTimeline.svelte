<script lang="ts">
	import { onMount } from "svelte";
	import I18nKey from "@i18n/i18nKey";
	import { i18n } from "@i18n/translation";
	import type { ArchiveGroup } from "@/services/archive";
	import { filterArchiveGroups, type ArchiveFilter } from "./archive-filter";
	import { onPageLifecycle } from "@/utils/page-lifecycle";
	import { getArchiveCategoryUrl, getArchiveTagUrl } from "@/utils/url";

	export let groups: ArchiveGroup[];

	let activeFilter: ArchiveFilter = {};
	$: displayGroups = filterArchiveGroups(groups, activeFilter);

	function readFilterFromLocation(): ArchiveFilter {
		const params = new URLSearchParams(window.location.search);
		return {
			tag: params.get("tag"),
			category: params.get("category"),
			uncategorized: params.has("uncategorized"),
			year: params.get("year"),
			month: params.get("month"),
			date: params.get("date"),
			query: params.get("q"),
		};
	}

	function formatShortDate(date: Date): string {
		return `${(date.getMonth() + 1).toString().padStart(2, "0")}-${date.getDate().toString().padStart(2, "0")}`;
	}

	onMount(() => {
		const syncFilter = () => {
			activeFilter = readFilterFromLocation();
		};
		syncFilter();
		return onPageLifecycle("page-view", syncFilter);
	});
</script>

<div
	class="archive-timeline ds-surface-card"
	aria-label={i18n(I18nKey.archive)}
>
	{#if displayGroups.length === 0}
		<p class="archive-timeline__empty">{i18n(I18nKey.archiveNoResults)}</p>
	{/if}
	{#each displayGroups as group (group.year)}
		<section
			class="archive-timeline__year-group"
			aria-labelledby={`archive-year-${group.year}`}
		>
			<header class="archive-timeline__year-heading">
				<h2 id={`archive-year-${group.year}`}>{group.year}</h2>
				<span
					>{group.posts.length}
					{i18n(
						group.posts.length === 1
							? I18nKey.postCount
							: I18nKey.postsCount,
					)}</span
				>
			</header>
			<ol class="archive-timeline__posts">
				{#each group.posts as post (post.id)}
					<li>
						<article class="archive-timeline__post ds-surface-card">
							<div class="archive-timeline__post-heading">
								<time
									class="archive-timeline__post-date"
									datetime={post.data.published.toISOString()}
								>
									{formatShortDate(post.data.published)}
								</time>
								<a
									href={post.url}
									class="archive-timeline__post-title"
									>{post.data.title}</a
								>
							</div>
							<p class="archive-timeline__post-description">
								{post.data.description}
							</p>
							<div class="archive-timeline__post-meta">
								{#if post.data.category}<a
										href={getArchiveCategoryUrl(
											post.data.category.slug,
										)}>{post.data.category.name}</a
									>{/if}
								<span>{post.data.minutes} 分钟阅读</span>
								{#each post.data.tags.slice(0, 2) as tag (tag.slug)}<a
										class="archive-timeline__tag"
										href={getArchiveTagUrl(tag.slug)}
										>#{tag.name}</a
									>{/each}
								{#if post.data.tags.length > 2}<span
										class="archive-timeline__more-tags"
										>+{post.data.tags.length - 2}</span
									>{/if}
							</div>
						</article>
					</li>
				{/each}
			</ol>
		</section>
	{/each}
</div>

<style>
	.archive-timeline {
		--archive-timeline-heading-size: var(--text-section-title-size);
		--archive-timeline-card-title-size: var(--text-body-regular-size);
		display: grid;
		gap: var(--space-content);
		padding: var(--space-card);
	}
	.archive-timeline__year-group {
		display: grid;
		grid-template-columns: minmax(4.5rem, 6rem) minmax(0, 1fr);
		gap: var(--space-cluster);
	}
	.archive-timeline__year-heading {
		display: grid;
		align-content: start;
		justify-items: end;
		gap: var(--size-1);
		padding-block-start: var(--size-2);
	}
	.archive-timeline__year-heading h2 {
		color: var(--text-primary);
		font-size: var(--archive-timeline-heading-size);
		font-weight: var(--text-weight-bold);
		font-variant-numeric: tabular-nums;
		line-height: var(--text-heading-leading);
	}
	.archive-timeline__year-heading span {
		color: var(--text-muted);
		font-size: var(--text-caption-size);
		text-align: end;
	}
	.archive-timeline__posts {
		position: relative;
		display: grid;
		margin: 0;
		padding: 0 0 0 var(--space-content);
		list-style: none;
	}
	.archive-timeline__posts::before {
		position: absolute;
		inset-block: 0.55rem 0.65rem;
		inset-inline-start: 0.25rem;
		width: 1px;
		background: color-mix(in srgb, var(--accent) 38%, var(--border-subtle));
		content: "";
	}
	.archive-timeline__posts li {
		position: relative;
		min-width: 0;
	}
	.archive-timeline__posts li::before {
		position: absolute;
		z-index: 1;
		inset-block-start: 0.55rem;
		inset-inline-start: calc(-1 * var(--space-content) - 0.1rem);
		width: 0.65rem;
		aspect-ratio: 1;
		border: 2px solid var(--accent);
		border-radius: 50%;
		background: var(--surface-card);
		content: "";
	}
	.archive-timeline__post {
		position: relative;
		isolation: isolate;
		display: grid;
		gap: var(--size-1);
		min-width: 0;
		padding: var(--size-2) var(--size-3);
		transition:
			border-color var(--motion-fast) var(--motion-ease-standard),
			background-color var(--motion-fast) var(--motion-ease-standard),
			box-shadow var(--motion-fast) var(--motion-ease-standard);
	}
	.archive-timeline__post-title::after {
		position: absolute;
		z-index: 0;
		inset: 0;
		border-radius: inherit;
		content: "";
	}
	.archive-timeline__post:hover {
		border-color: var(--border-strong);
		background: color-mix(in srgb, var(--accent) 3%, var(--surface-card));
		box-shadow: inset 0 0 0 1px
			color-mix(in srgb, var(--accent) 10%, transparent);
	}
	.archive-timeline__post:focus-within {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.archive-timeline__post-heading {
		display: flex;
		align-items: baseline;
		gap: var(--size-2);
		min-width: 0;
	}
	.archive-timeline__post-date {
		flex: none;
		color: var(--accent);
		font-size: var(--text-caption-size);
		font-variant-numeric: tabular-nums;
	}
	.archive-timeline__post-title {
		min-width: 0;
		overflow: hidden;
		color: var(--text-primary);
		font-size: var(--archive-timeline-card-title-size);
		font-weight: var(--text-weight-bold);
		line-height: var(--text-heading-leading);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.archive-timeline__post:hover .archive-timeline__post-title {
		color: var(--accent);
	}
	.archive-timeline__post-description {
		overflow: hidden;
		color: var(--text-secondary);
		font-size: var(--text-ui-size);
		line-height: var(--text-body-leading);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.archive-timeline__post-meta {
		position: relative;
		z-index: 1;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--size-2) var(--size-3);
		color: var(--text-muted);
		font-size: var(--text-caption-size);
		pointer-events: none;
	}
	.archive-timeline__post-meta a,
	.archive-timeline__post-meta .archive-timeline__more-tags {
		color: var(--text-secondary);
	}
	.archive-timeline__post-meta a:hover,
	.archive-timeline__post-meta a:focus-visible {
		color: var(--accent);
	}
	.archive-timeline__post-meta a {
		pointer-events: auto;
	}
	.archive-timeline__tag {
		padding-inline: var(--size-1);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-full);
	}
	.archive-timeline__empty {
		padding: var(--space-content);
		color: var(--text-muted);
		text-align: center;
	}
	@media (max-width: 40rem) {
		.archive-timeline__year-group {
			grid-template-columns: 3rem minmax(0, 1fr);
			gap: var(--size-3);
		}
		.archive-timeline__year-heading {
			justify-items: start;
		}
		.archive-timeline__year-heading h2 {
			font-size: var(--text-ui-emphasis-size);
		}
		.archive-timeline__year-heading span {
			text-align: start;
		}
		.archive-timeline__posts {
			padding-inline-start: var(--size-4);
		}
		.archive-timeline__posts::before {
			inset-inline-start: 0.2rem;
		}
		.archive-timeline__posts li::before {
			inset-inline-start: calc(-1 * var(--size-4) - 0.05rem);
			width: 0.55rem;
		}
		.archive-timeline__post {
			padding: var(--size-2);
		}
		.archive-timeline__post-meta {
			column-gap: var(--size-2);
		}
	}
</style>
