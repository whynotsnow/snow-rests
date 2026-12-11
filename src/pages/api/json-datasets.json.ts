import { loadBuildDatasetSnapshots } from "@/services/build-datasets";

export const prerender = true;

export async function GET(): Promise<Response> {
	const snapshot = await loadBuildDatasetSnapshots([]);
	return Response.json(
		{ site: snapshot.site, provenance: snapshot.provenance },
		{ headers: { "Cache-Control": "public, max-age=0, must-revalidate" } },
	);
}
