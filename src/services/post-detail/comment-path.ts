import { normalizeCanonicalPostPath } from "../core/post-routes";

export function buildTwikooCommentPath(canonicalPath: string): string {
	return normalizeCanonicalPostPath(canonicalPath);
}
