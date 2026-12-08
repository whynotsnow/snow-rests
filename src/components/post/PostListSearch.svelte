<script lang="ts">
	import { onMount } from "svelte";
	import { POST_LIST_PAGE_SIZE } from "@constants/constants";
	import type { ClientPostCard } from "@/services/category-page";
	import LocalIcon from "@components/ui/LocalIcon.svelte";
	import PageHero from "@components/page/PageHero.svelte";
	import PostListView from "./PostListView.svelte";

	export let indexUrl: string;
	export let listUrl: string;
	export let categoryUrl: string;
	export let archiveUrl: string;

	let query = "";
	let currentPage = 1;
	let ready = false;
	let loading = false;
	let failed = false;
	let index: { post: ClientPostCard; text: string }[] | undefined;
	let input: HTMLInputElement;
	let status: HTMLParagraphElement;

	function normalize(text: string): string {
		return text.normalize("NFKC").toLowerCase().trim();
	}

	onMount(() => {
		ready = true;
	});
	$: terms = normalize(query).split(/\s+/u).filter(Boolean);
	$: matches =
		terms.length > 0 && index
			? index.filter(({ text }) =>
					terms.every((term) => text.includes(term)),
				)
			: [];
	$: pageCount = Math.ceil(matches.length / POST_LIST_PAGE_SIZE);
	$: pageStart = (currentPage - 1) * POST_LIST_PAGE_SIZE;
	$: results = matches
		.slice(pageStart, pageStart + POST_LIST_PAGE_SIZE)
		.map(({ post }) => post);

	async function loadIndex() {
		if (index || loading) return;
		loading = true;
		failed = false;
		try {
			const response = await fetch(indexUrl);
			if (!response.ok)
				throw new Error("Article search index is unavailable");
			const posts: ClientPostCard[] = await response.json();
			index = posts.map((post) => ({
				post,
				text: normalize(
					[
						post.title,
						post.summary,
						post.category.name,
						...post.tags.map(({ name }) => name),
					].join(" "),
				),
			}));
		} catch {
			failed = true;
		} finally {
			loading = false;
		}
	}

	function updateQuery(event: Event & { currentTarget: HTMLInputElement }) {
		query = event.currentTarget.value;
		currentPage = 1;
		if (query.trim() && !failed) void loadIndex();
	}

	function clearSearch() {
		query = "";
		currentPage = 1;
		input.focus();
	}

	function changePage(page: number) {
		currentPage = page;
		status.focus();
	}
</script>

<div id="page-content" class="listing-page all-posts-page ds-stack w-full">
	<PageHero
		headingId="all-posts-title"
		title="全部文章"
		description="按发布时间浏览，或搜索感兴趣的文章。"
	>
		<nav
			slot="toolbar"
			class="listing-hero__links ds-cluster"
			aria-label="文章浏览方式"
		>
			<a href={listUrl} class="listing-hero__link" aria-current="location"
				>全部文章</a
			>
			<a href={categoryUrl} class="listing-hero__link">分类</a>
			<a href={archiveUrl} class="listing-hero__link">归档</a>
		</nav>
		<form
			class="post-search"
			role="search"
			aria-label="文章列表搜索"
			on:submit|preventDefault={() => {
				if (query.trim()) void loadIndex();
			}}
		>
			<LocalIcon name="material-symbols:search" />
			<label class="sr-only" for="post-list-search">搜索文章</label>
			<input
				id="post-list-search"
				type="search"
				placeholder="搜索标题、摘要、分类或标签"
				value={query}
				bind:this={input}
				on:input={updateQuery}
				disabled={!ready}
			/>
			{#if query}
				<button
					type="button"
					class="post-search__button"
					on:click={clearSearch}>清除</button
				>
			{/if}
		</form>
	</PageHero>

	{#if terms.length > 0}
		<div class="post-search__state ds-stack" aria-busy={loading}>
			<p
				class="post-search__status"
				role="status"
				tabindex="-1"
				bind:this={status}
			>
				{#if loading || (!index && !failed)}
					正在加载文章…
				{:else if failed}
					文章搜索加载失败。
				{:else if matches.length === 0}
					没有找到相关文章。
				{:else}
					找到 {matches.length} 篇文章{pageCount > 1
						? ` · 第 ${currentPage} 页，共 ${pageCount} 页`
						: ""}
				{/if}
			</p>
			{#if failed}
				<button
					type="button"
					class="listing-hero__link self-start"
					on:click={loadIndex}>重试</button
				>
			{:else if results.length > 0}
				{#key results}
					<PostListView posts={results} />
				{/key}
				{#if pageCount > 1}
					<nav
						class="post-search__pagination ds-cluster"
						aria-label="搜索结果分页"
					>
						<button
							type="button"
							class="listing-hero__link"
							disabled={currentPage <= 1}
							on:click={() => changePage(currentPage - 1)}
							>上一页</button
						>
						<button
							type="button"
							class="listing-hero__link"
							disabled={currentPage >= pageCount}
							on:click={() => changePage(currentPage + 1)}
							>下一页</button
						>
					</nav>
				{/if}
			{/if}
		</div>
	{:else}
		<slot />
	{/if}
</div>

<style>
	.all-posts-page,
	.post-search__state {
		--stack-space: var(--space-grid-gap);
	}

	.post-search {
		display: flex;
		align-items: center;
		gap: var(--size-2);
		min-height: 2.75rem;
		padding-inline: var(--size-3);
		border: 1px solid var(--border-default);
		border-radius: var(--radius-md);
		background: var(--surface-raised);
		color: var(--text-secondary);
		font-size: var(--text-ui-size);
	}

	.post-search:focus-within {
		border-color: var(--accent);
		outline: 1px solid var(--accent);
	}

	.post-search input {
		flex: 1;
		min-width: 0;
		min-height: 2.75rem;
		color: var(--text-primary);
		outline: none;
		background: transparent;
	}

	.post-search input::placeholder {
		color: var(--text-muted);
	}
	.post-search input::-webkit-search-cancel-button {
		appearance: none;
	}
	.post-search__button {
		color: var(--accent);
		min-height: 2.75rem;
	}
	.post-search__button:hover {
		text-decoration: underline;
	}

	.post-search__status {
		padding-inline: var(--size-2);
		font-size: var(--text-ui-size);
		color: var(--text-secondary);
		scroll-margin-block-start: var(--page-entry-clearance);
	}

	.post-search__pagination {
		justify-content: center;
	}
	.post-search__pagination button:disabled {
		color: var(--text-disabled);
	}
</style>
