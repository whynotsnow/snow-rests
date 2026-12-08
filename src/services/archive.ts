import type { ContentStore, PostIndexEntry } from "./core/types";

import { buildCalendarPosts } from "./calendar";
import {
	buildArchiveCalendarData,
	type ArchiveCalendarData,
} from "./archive-calendar";
import { getArchiveCategoryUrl, getArchiveTagUrl } from "@/utils/url";

export interface SlugItem {
	name: string;
	slug: string;
	count?: number;
}

export type ArchivePost = {
	id: string;
	url: string;
	data: {
		title: string;
		tags: SlugItem[];
		category?: SlugItem;
		published: Date;
		description: string;
		updated?: Date;
		words: number;
		minutes: number;
		alias?: string;
	};
};

export interface ArchiveGroup {
	year: number;
	posts: ArchivePost[];
}

export type ArchivePageData = {
	groups: ArchiveGroup[];
	calendar: ArchiveCalendarData;
	discovery: ArchiveDiscoveryData;
};

export type ArchiveDiscoveryData = {
	categories: Array<{
		slug: string;
		name: string;
		count: number;
		url: string;
	}>;
	tags: Array<{ slug: string; name: string; count: number; url: string }>;
	filterOptions: {
		categories: Array<{ slug: string; name: string }>;
		tags: Array<{ slug: string; name: string }>;
	};
	stats: { postCount: number; categoryCount: number; tagCount: number };
};

function toArchivePost(post: PostIndexEntry): ArchivePost {
	const tags: SlugItem[] = post.tags.map((tag) => ({
		name: tag.name,
		slug: tag.slug,
	}));

	const category = post.category.name
		? {
				name: post.category.name,
				slug: post.category.slug,
			}
		: undefined;

	return {
		id: post.id,
		url: post.route.canonicalUrl,
		data: {
			title: post.title,
			tags,
			category,
			published: post.published,
			description: post.description || post.excerpt || post.title,
			updated: post.updated,
			words: post.words,
			minutes: post.minutes,
		},
	};
}

function buildArchiveGroups(posts: ArchivePost[]): ArchiveGroup[] {
	const map: Record<number, ArchivePost[]> = {};

	for (const post of posts) {
		const year = post.data.published.getFullYear();

		if (!map[year]) {
			map[year] = [];
		}

		map[year].push(post);
	}

	return Object.entries(map)
		.map(([year, posts]) => ({
			year: Number(year),
			posts: posts.sort(
				(a, b) =>
					b.data.published.getTime() - a.data.published.getTime(),
			),
		}))
		.sort((a, b) => b.year - a.year);
}

export async function buildArchivePageData(
	store: ContentStore,
	locale = "zh-CN",
): Promise<ArchivePageData> {
	const sortLocale = locale.replaceAll("_", "-");
	const { posts } = store;
	const archivePosts = posts.map(toArchivePost);
	const groups = buildArchiveGroups(archivePosts);
	const tagMap = new Map<
		string,
		{ slug: string; name: string; count: number; url: string }
	>();
	for (const category of store.categories) {
		for (const tag of category.tags) {
			const existing = tagMap.get(tag.slug);
			if (existing) existing.count += tag.count;
			else
				tagMap.set(tag.slug, {
					slug: tag.slug,
					name: tag.name,
					count: tag.count,
					url: getArchiveTagUrl(tag.slug),
				});
		}
	}
	const categories = store.categories
		.map(({ slug, name, count }) => ({
			slug,
			name,
			count,
			url: getArchiveCategoryUrl(slug),
		}))
		.sort(
			(a, b) =>
				b.count - a.count || a.name.localeCompare(b.name, sortLocale),
		);

	return {
		groups,
		calendar: buildArchiveCalendarData(buildCalendarPosts(posts)),
		discovery: {
			categories,
			tags: [...tagMap.values()]
				.sort(
					(a, b) =>
						b.count - a.count ||
						a.name.localeCompare(b.name, sortLocale),
				)
				.slice(0, 12),
			filterOptions: {
				categories: categories.map(({ slug, name }) => ({
					slug,
					name,
				})),
				tags: [...tagMap.values()].map(({ slug, name }) => ({
					slug,
					name,
				})),
			},
			stats: {
				postCount: store.stats.postCount,
				categoryCount: store.categories.length,
				tagCount: tagMap.size,
			},
		},
	};
}
