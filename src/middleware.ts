import { defineMiddleware } from "astro:middleware";

// The newsletter now lives on bastienmirlicourtois.com/newsletter, written in Beehiiv.
// This site only keeps its API routes (the subscribe endpoint used by the new site's form),
// and sends every page to its new home with a permanent redirect.
const NEW_HOME = "https://bastienmirlicourtois.com";

function newLocation(pathname: string): string {
  const path = pathname.replace(/\/+$/, "");
  const article = path.match(/^\/articles\/([^/]+)$/);
  if (article) return `${NEW_HOME}/newsletter/${article[1]}`;
  if (path === "/rss.xml") return `${NEW_HOME}/newsletter/rss.xml`;
  if (path === "/about") return `${NEW_HOME}/about`;
  return `${NEW_HOME}/newsletter`;
}

export const onRequest = defineMiddleware((context, next) => {
  if (context.url.pathname.startsWith("/api/")) return next();
  return context.redirect(newLocation(context.url.pathname), 301);
});
