export type MetingPlaylistSnapshotSong = Readonly<{
	id: number | string;
	name: string;
	artist?: string;
	pic?: string;
	url: string;
	duration?: number;
}>;

export function parseMetingPlaylistSnapshot(
	value: unknown,
): MetingPlaylistSnapshotSong[] | null {
	if (!Array.isArray(value) || value.length === 0) return null;
	const songs: MetingPlaylistSnapshotSong[] = [];
	const stableIds = new Set<string>();
	for (const item of value) {
		if (!item || typeof item !== "object" || Array.isArray(item))
			return null;
		const song = item as Record<string, unknown>;
		const id =
			typeof song.id === "string"
				? song.id.trim()
				: typeof song.id === "number" && Number.isSafeInteger(song.id)
					? String(song.id)
					: "";
		const name =
			(typeof song.name === "string" && song.name.trim()) ||
			(typeof song.title === "string" && song.title.trim()) ||
			"";
		if (
			!id ||
			stableIds.has(id) ||
			!name ||
			typeof song.url !== "string" ||
			!song.url.trim() ||
			["name", "title"].some(
				(key) =>
					song[key] !== undefined && typeof song[key] !== "string",
			)
		)
			return null;
		if (
			song.duration !== undefined &&
			(typeof song.duration !== "number" ||
				!Number.isFinite(song.duration) ||
				song.duration < 0)
		)
			return null;
		if (
			["artist", "author", "pic", "cover"].some(
				(key) =>
					song[key] !== undefined && typeof song[key] !== "string",
			)
		)
			return null;
		stableIds.add(id);
		const artist =
			(typeof song.artist === "string" && song.artist.trim()) ||
			(typeof song.author === "string" && song.author.trim()) ||
			undefined;
		const pic =
			(typeof song.pic === "string" && song.pic.trim()) ||
			(typeof song.cover === "string" && song.cover.trim()) ||
			undefined;
		songs.push({
			id: typeof song.id === "string" ? id : (song.id as number),
			name: name.trim(),
			artist,
			pic,
			url: song.url.trim(),
			duration: song.duration as number | undefined,
		});
	}
	return songs;
}
