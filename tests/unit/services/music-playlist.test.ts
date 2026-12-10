import { describe, expect, it } from "vitest";
import { findPlaylistTrackIndex } from "@/components/modules/music-player/playlist";
import type { Song } from "@/components/modules/music-player/types";

const playlist: Song[] = [
	{
		id: "song-a",
		title: "A",
		artist: "Artist",
		cover: "",
		url: "/a.mp3",
		duration: 10,
	},
	{
		id: 7,
		title: "B",
		artist: "Artist",
		cover: "",
		url: "/b.mp3",
		duration: 20,
	},
];

describe("music playlist identity", () => {
	it("matches the current song by stable provider ID across snapshots", () => {
		const nextPlaylist = [playlist[1]!, playlist[0]!];

		expect(findPlaylistTrackIndex(nextPlaylist, "song-a")).toBe(1);
		expect(findPlaylistTrackIndex(nextPlaylist, "7")).toBe(0);
		expect(findPlaylistTrackIndex(nextPlaylist, "missing")).toBe(-1);
	});
});
