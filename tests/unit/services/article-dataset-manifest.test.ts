import { describe, expect, it } from "vitest";
import type { PostIndexEntry } from "@/services/core/types";
import { buildArticleDatasetManifest } from "@/services/article-dataset-manifest";

function post(
	id: string,
	canonicalUrl: string,
	options: Partial<PostIndexEntry> = {},
): PostIndexEntry {
	return {
		id,
		postId: 1,
		route: {
			postId: id,
			defaultSlug: id,
			canonicalSlug: id,
			canonicalUrl,
			usesAlias: false,
		},
		title: `Title ${id}`,
		description: "Description",
		published: new Date("2026-01-01T00:00:00.000Z"),
		category: { name: "Tech", slug: "tech", url: "/categories/tech/" },
		tags: [],
		score: 0,
		words: 10,
		minutes: 1,
		excerpt: "Excerpt",
		pinned: false,
		draft: false,
		encrypted: false,
		...options,
	};
}

describe("article dataset manifest", () => {
	it("exports stable canonical paths without article bodies or draft entries", () => {
		const manifest = buildArticleDatasetManifest([
			post("one", "/posts/one/"),
			post("draft", "/posts/draft/", { draft: true }),
			post("cafe", "/posts/Caf%C3%A9/", {
				route: {
					postId: "cafe",
					defaultSlug: "cafe",
					canonicalSlug: "Caf%C3%A9",
					canonicalUrl: "/posts/Caf%C3%A9/",
					usesAlias: true,
				},
			}),
		]);

		expect(manifest.schemaVersion).toBe(1);
		expect(manifest.articles).toEqual([
			{
				articleKey: "/posts/Caf%C3%A9/",
				title: "Title cafe",
				usesAlias: true,
			},
			{ articleKey: "/posts/one/", title: "Title one", usesAlias: false },
		]);
		expect(JSON.stringify(manifest)).not.toContain("Description");
		expect(JSON.stringify(manifest)).not.toContain('"id"');
	});

	it("rejects duplicate normalized canonical paths", () => {
		expect(() =>
			buildArticleDatasetManifest([
				post("one", "/posts/one/"),
				post(
					"other",
					"https://example.test/posts/one/?source=test#top",
				),
			]),
		).toThrow("Duplicate article dataset key: /posts/one/");
	});
});
