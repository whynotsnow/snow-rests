import { describe, expect, it } from "vitest";
import type { ArchiveGroup } from "@/services/archive";
import { filterArchiveGroups } from "@/components/archive/archive-filter";

const groups: ArchiveGroup[] = [
	{
		year: 2026,
		posts: [
			{
				id: "first",
				url: "/posts/first/",
				data: {
					title: "First",
					description: "Summary",
					published: new Date(2026, 7, 10),
					category: { slug: "tech", name: "Tech" },
					tags: [{ slug: "astro", name: "Astro" }],
					words: 100,
					minutes: 1,
				},
			},
			{
				id: "second",
				url: "/posts/second/",
				data: {
					title: "Second",
					description: "Another summary",
					published: new Date(2026, 7, 11),
					category: { slug: "writing", name: "Writing" },
					tags: [{ slug: "notes", name: "Notes" }],
					words: 200,
					minutes: 2,
				},
			},
		],
	},
	{
		year: 2025,
		posts: [
			{
				id: "third",
				url: "/posts/third/",
				data: {
					title: "Old note",
					description: "Historical sample",
					published: new Date(2025, 0, 8),
					category: { slug: "tech", name: "Tech" },
					tags: [{ slug: "astro", name: "Astro" }],
					words: 150,
					minutes: 1,
				},
			},
		],
	},
];

describe("archive filters", () => {
	it("filters posts by day and composes date with taxonomy", () => {
		expect(
			filterArchiveGroups(groups, { date: "2026-08-10" })[0]?.posts.map(
				(post) => post.id,
			),
		).toEqual(["first"]);
		expect(
			filterArchiveGroups(groups, {
				date: "2026-08-10",
				category: "tech",
				tag: "astro",
			})[0]?.posts.map((post) => post.id),
		).toEqual(["first"]);
		expect(
			filterArchiveGroups(groups, { date: "2026-08-10", tag: "notes" }),
		).toEqual([]);
	});

	it("composes year, month, taxonomy, and keyword filters", () => {
		expect(
			filterArchiveGroups(groups, {
				year: "2025",
				month: "2025-01",
				category: "tech",
				tag: "astro",
				query: "HISTORICAL",
			}).flatMap((group) => group.posts.map((post) => post.id)),
		).toEqual(["third"]);
		expect(
			filterArchiveGroups(groups, {
				year: "2025",
				category: "tech",
				tag: "astro",
				query: "missing",
			}),
		).toEqual([]);
	});
});
