import { getContentStore } from "./core/content-store";
import type { PostIndexEntry } from "./core/types";

export type CalendarPostData = {
	id: string;
	title: string;
	description: string;
	date: string;
	url: string;
	category?: { name: string; slug: string };
	tags: Array<{ name: string; slug: string }>;
	words: number;
	minutes: number;
};

export async function getCalendarData(): Promise<CalendarPostData[]> {
	const { posts } = await getContentStore();

	return buildCalendarPosts(posts);
}

export function buildCalendarPosts(
	posts: PostIndexEntry[],
): CalendarPostData[] {
	return posts.map((post) => {
		const date = post.published;
		const year = date.getFullYear();
		const month = String(date.getMonth() + 1).padStart(2, "0");
		const day = String(date.getDate()).padStart(2, "0");

		return {
			id: post.id,
			title: post.title,
			description: post.description || post.excerpt || post.title,
			date: `${year}-${month}-${day}`,
			url: post.route.canonicalUrl,
			category: post.category.name
				? { name: post.category.name, slug: post.category.slug }
				: undefined,
			tags: post.tags.map(({ name, slug }) => ({ name, slug })),
			words: post.words,
			minutes: post.minutes,
		};
	});
}
