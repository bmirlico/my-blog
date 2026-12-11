import type { APIRoute } from "astro";
import feed from "@/data/beehiiv-import.xml?raw";

// Temporary: full-text feed of every article, in the WordPress export format,
// so Beehiiv's content importer can pull the posts. Remove once the import is done.
export const GET: APIRoute = () =>
	new Response(feed, {
		headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
	});
