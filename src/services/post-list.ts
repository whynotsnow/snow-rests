import { POST_LIST_PAGE_SIZE } from "@constants/constants";
import type { LinkPagination } from "@utils/pagination";
import { getPostListUrl } from "@utils/url";
import { getContentStore } from "./core/content-store";
import { toPostCardViewModel } from "./core/inject";
import type { PostCardViewModel, PostIndexEntry } from "./core/types";
import { buildListingSupport } from "./category-hub";
import {
	toClientPostCard,
	type CategorySupportViewModel,
	type ClientPostCard,
} from "./category-page";

export interface PostListPageViewModel {
	posts: PostCardViewModel[];
	pagination: LinkPagination;
	support: CategorySupportViewModel;
}

function sortByPublication(posts: readonly PostIndexEntry[]): PostIndexEntry[] {
	return [...posts].sort((a, b) => {
		const publishedDifference =
			b.published.getTime() - a.published.getTime();
		return publishedDifference || a.id.localeCompare(b.id, "en");
	});
}

export function buildPostListPages(
	posts: readonly PostIndexEntry[],
): Pick<PostListPageViewModel, "posts" | "pagination">[] {
	const ordered = sortByPublication(posts);
	const lastPage = Math.max(
		1,
		Math.ceil(ordered.length / POST_LIST_PAGE_SIZE),
	);

	return Array.from({ length: lastPage }, (_, index) => {
		const currentPage = index + 1;
		const offset = index * POST_LIST_PAGE_SIZE;
		return {
			posts: ordered
				.slice(offset, offset + POST_LIST_PAGE_SIZE)
				.map(toPostCardViewModel),
			pagination: {
				currentPage,
				lastPage,
				url: {
					current: getPostListUrl(currentPage),
					prev:
						currentPage > 1
							? getPostListUrl(currentPage - 1)
							: undefined,
					next:
						currentPage < lastPage
							? getPostListUrl(currentPage + 1)
							: undefined,
				},
			},
		};
	});
}

export async function getPostListPages(): Promise<PostListPageViewModel[]> {
	const store = await getContentStore();
	const support = buildListingSupport(store);
	return buildPostListPages(store.posts).map((page) => ({
		...page,
		support,
	}));
}

export async function getPostSearchIndex(): Promise<ClientPostCard[]> {
	const { posts } = await getContentStore();
	return sortByPublication(posts).map((post) =>
		toClientPostCard(post.encrypted ? { ...post, excerpt: "" } : post),
	);
}

export async function buildPostListStaticPaths(): Promise<
	{ params: { page: string }; props: { model: PostListPageViewModel } }[]
> {
	const pages = await getPostListPages();
	return pages.slice(1).map((model) => ({
		params: { page: String(model.pagination.currentPage) },
		props: { model },
	}));
}
