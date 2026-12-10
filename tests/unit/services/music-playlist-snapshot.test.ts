import { describe, expect, it } from "vitest";
import { parseMetingPlaylistSnapshot } from "@/services/music-playlist-snapshot";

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
});
