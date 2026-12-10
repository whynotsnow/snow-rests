import { createHash } from "node:crypto";
import type { PostIndexEntry } from "@/services/core/types";
import { normalizeCanonicalPostPath } from "@/services/core/post-routes";

export type ArticleDatasetManifest = Readonly<{
	schemaVersion: 1;
	dataVersion: string;
	articles: readonly Readonly<{
		articleKey: string;
		title: string;
		usesAlias: boolean;
	}>[];
}>;

export function buildArticleDatasetManifest(
	posts: readonly PostIndexEntry[],
): ArticleDatasetManifest {
	const articles = posts
		.filter((post) => !post.draft)
		.map((post) => ({
			articleKey: normalizeCanonicalPostPath(post.route.canonicalUrl),
			title: post.title,
			usesAlias: post.route.usesAlias,
		}))
		.sort((left, right) => left.articleKey.localeCompare(right.articleKey));

	const keys = new Set<string>();
	for (const article of articles) {
		if (keys.has(article.articleKey)) {
			throw new Error(
				`Duplicate article dataset key: ${article.articleKey}`,
			);
		}
		keys.add(article.articleKey);
	}

	const dataVersion = createHash("sha256")
		.update(JSON.stringify(articles))
		.digest("hex")
		.slice(0, 16);

	return { schemaVersion: 1, dataVersion, articles };
}
