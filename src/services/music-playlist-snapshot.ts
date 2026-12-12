export type MetingPlaylistSnapshotSong = Readonly<{
	id: number | string;
	name: string;
	artist?: string;
	pic?: string;
	url: string;
	duration?: number;
}>;

/** 为上游未提供 ID 的曲目按媒体地址生成稳定 ID。 */
export function normalizeMetingPlaylistSnapshot(
	value: unknown,
): MetingPlaylistSnapshotSong[] | null {
	if (!Array.isArray(value) || value.length === 0) return null;
	const ids = new Set(
		value.flatMap((item) => {
			if (!item || typeof item !== "object" || Array.isArray(item))
				return [];
			const id = (item as Record<string, unknown>).id;
			return typeof id === "string" || typeof id === "number"
				? [String(id).trim()]
				: [];
		}),
	);
	const normalized = value.map((item) => {
		if (!item || typeof item !== "object" || Array.isArray(item))
			return item;
		const song = item as Record<string, unknown>;
		if (song.id !== undefined && song.id !== null && song.id !== "")
			return song;
		if (typeof song.url !== "string" || !song.url.trim()) return song;
		const baseId = `meting-${stableUrlHash(song.url.trim())}`;
		let id = baseId;
		let duplicate = 1;
		while (ids.has(id)) id = `${baseId}-${++duplicate}`;
		ids.add(id);
		return { ...song, id };
	});
	return parseMetingPlaylistSnapshot(normalized);
}

function stableUrlHash(value: string): string {
	let first = 0x811c9dc5;
	let second = 0x9e3779b9;
	for (let index = 0; index < value.length; index++) {
		const code = value.charCodeAt(index);
		first = Math.imul(first ^ code, 0x01000193);
		second = Math.imul(second ^ code, 0x85ebca6b);
	}
	return `${(first >>> 0).toString(16).padStart(8, "0")}${(second >>> 0)
		.toString(16)
		.padStart(8, "0")}`;
}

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
