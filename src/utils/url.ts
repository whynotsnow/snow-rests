function normalizeBase(base: string): string {
	if (!base || base === "/") return "";
	return `/${base.replace(/^\/+|\/+$/g, "")}`;
}

export const POSTS_PATH = "/posts/";
export const ARCHIVES_PATH = "/archives/";

export function getArchiveUrl(): string {
	return url(ARCHIVES_PATH);
}

export function getArchiveTagUrl(slug: string): string {
	const normalized = slug.trim();
	return normalized
		? url(`${ARCHIVES_PATH}?tag=${encodeURIComponent(normalized)}`)
		: getArchiveUrl();
}

export function getArchiveCategoryUrl(slug: string): string {
	const normalized = slug.trim();
	return normalized
		? url(`${ARCHIVES_PATH}?category=${encodeURIComponent(normalized)}`)
		: getArchiveUrl();
}

export function getPostListUrl(page = 1): string {
	return url(page === 1 ? POSTS_PATH : `${POSTS_PATH}page/${page}/`);
}

export function isPostPaginationSlug(slug: string): boolean {
	return /^page\/\d+\/?$/.test(slug);
}

export function isPostDetailPath(pathname: string): boolean {
	const prefix = url(POSTS_PATH);
	if (!pathname.startsWith(prefix)) return false;
	const slug = pathname.slice(prefix.length);
	return slug !== "" && !isPostPaginationSlug(slug);
}

export function url(
	path: string,
	base: string = import.meta.env.BASE_URL ?? "/",
): string {
	const normalizedPath = path.startsWith("/") ? path : `/${path}`;
	return `${normalizeBase(base)}${normalizedPath}`;
}

export function pathsEqual(path1: string, path2: string): boolean {
	const normalize = (path: string) =>
		path.replace(/^\/+|\/+$/g, "").toLocaleLowerCase("en-US");
	return normalize(path1) === normalize(path2);
}

export function toSlug(value: string): string {
	return value.toLocaleLowerCase("en-US").trim().replace(/\s+/g, "-");
}

export function getTagUrl(tag: string): string {
	const normalized = tag.trim();
	if (!normalized) return getArchiveUrl();
	return getArchiveTagUrl(normalized);
}

export function getCategoryPageUrl(slug: string): string {
	return url(`/categories/${encodeURIComponent(slug.trim())}/`);
}

export function getCategoryHubUrl(): string {
	return url("/categories/");
}

export function getCategoryRecentUrl(): string {
	return url("/categories/recent/");
}

export function getCategoryRecommendedUrl(): string {
	return url("/categories/recommended/");
}

export function getCategoryTagUrl(
	categorySlug: string,
	tagSlug: string,
): string {
	const normalizedCategory = categorySlug.trim();
	const normalizedTag = tagSlug.trim();
	if (!normalizedCategory) return getTagUrl(normalizedTag);
	if (!normalizedTag) return getCategoryPageUrl(normalizedCategory);
	return url(
		`/categories/${encodeURIComponent(normalizedCategory)}/?tag=${encodeURIComponent(normalizedTag)}`,
	);
}
