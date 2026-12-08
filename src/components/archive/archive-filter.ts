import type { ArchiveGroup } from "@/services/archive";

export interface ArchiveFilter {
	tag?: string | null;
	category?: string | null;
	uncategorized?: boolean;
	year?: string | null;
	month?: string | null;
	date?: string | null;
	query?: string | null;
}

export function filterArchiveGroups(
	groups: ArchiveGroup[],
	filter: ArchiveFilter,
): ArchiveGroup[] {
	const { tag, category, uncategorized, year, month, date, query } = filter;
	const normalizedQuery = query?.trim().toLocaleLowerCase();

	if (
		!tag &&
		!category &&
		!uncategorized &&
		!year &&
		!month &&
		!date &&
		!normalizedQuery
	) {
		return groups;
	}

	const result: ArchiveGroup[] = [];

	for (const group of groups) {
		const posts = group.posts.filter((post) => {
			if (year && post.data.published.getFullYear() !== Number(year))
				return false;
			if (date) {
				const publishedDate = `${post.data.published.getFullYear()}-${String(post.data.published.getMonth() + 1).padStart(2, "0")}-${String(post.data.published.getDate()).padStart(2, "0")}`;
				if (publishedDate !== date) return false;
			}
			if (month) {
				const publishedMonth = `${post.data.published.getFullYear()}-${String(post.data.published.getMonth() + 1).padStart(2, "0")}`;
				if (publishedMonth !== month) return false;
			}
			if (tag && !post.data.tags.some((item) => item.slug === tag))
				return false;
			if (category && post.data.category?.slug !== category) return false;
			if (uncategorized && post.data.category) return false;
			if (normalizedQuery) {
				const searchableText = [
					post.data.title,
					post.data.description,
					post.data.category?.name,
					...post.data.tags.map((item) => item.name),
				]
					.filter(Boolean)
					.join(" ")
					.toLocaleLowerCase();
				if (!searchableText.includes(normalizedQuery)) return false;
			}
			return true;
		});

		if (posts.length > 0) {
			result.push({
				year: group.year,
				posts,
			});
		}
	}

	return result;
}
