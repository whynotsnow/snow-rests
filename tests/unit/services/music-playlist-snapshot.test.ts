import { describe, expect, it } from "vitest";
import {
	normalizeMetingPlaylistSnapshot,
	parseMetingPlaylistSnapshot,
} from "@/services/music-playlist-snapshot";

describe("Meting playlist snapshot", () => {
	it("accepts stable track IDs and preserves provider metadata", () => {
		const songs = [
			{
				id: "track-42",
				name: "Song",
				artist: "Artist",
				pic: "https://example.test/cover.jpg",
				url: "https://example.test/song.mp3",
				duration: 120,
			},
		];

		expect(parseMetingPlaylistSnapshot(songs)).toEqual(songs);
	});

	it("rejects malformed or unstable track records", () => {
		expect(parseMetingPlaylistSnapshot({})).toBeNull();
		expect(parseMetingPlaylistSnapshot([])).toBeNull();
		expect(
			parseMetingPlaylistSnapshot([{ name: "No ID", url: "/song.mp3" }]),
		).toBeNull();
		expect(
			parseMetingPlaylistSnapshot([{ id: 1, title: "No media URL" }]),
		).toBeNull();
		expect(
			parseMetingPlaylistSnapshot([
				{ id: "same", title: "A", url: "/a.mp3" },
				{ id: "same", title: "B", url: "/b.mp3" },
			]),
		).toBeNull();
	});

	it("derives repeatable IDs from media URLs when the source omits IDs", () => {
		const songs = [
			{
				title: "Song A",
				author: "Artist",
				url: "https://example.test/a.mp3",
				lrc: "https://example.test/a.lrc",
			},
			{
				title: "Song B",
				url: "https://example.test/b.mp3",
			},
		];

		const first = normalizeMetingPlaylistSnapshot(songs);
		const second = normalizeMetingPlaylistSnapshot(songs);
		expect(first).not.toBeNull();
		expect(first?.map(({ id }) => id)).toEqual(second?.map(({ id }) => id));
		expect(first?.map(({ id }) => id)).toHaveLength(2);
	});

	it("keeps explicit IDs and disambiguates repeated media URLs", () => {
		const songs = normalizeMetingPlaylistSnapshot([
			{ id: "provider-1", title: "A", url: "/same.mp3" },
			{ title: "B", url: "/same.mp3" },
			{ title: "C", url: "/same.mp3" },
		]);

		expect(songs?.[0]?.id).toBe("provider-1");
		expect(songs?.[1]?.id).toMatch(/^meting-[a-f0-9]{16}$/u);
		expect(songs?.[2]?.id).toBe(`${songs?.[1]?.id}-2`);
		expect(new Set(songs?.map(({ id }) => id)).size).toBe(3);
	});
});
