import { dataMeta } from "../../../lib/source.ts";

export const dynamic = "force-dynamic";

/** When the records in use were collected. The page shows the same date. The schedule reads it to see that a build is up. */
export async function GET() {
  const { mode, builtAt, cveAsOf, plugins } = await dataMeta();
  return Response.json({ mode, builtAt, cveAsOf, plugins }, { headers: { "Cache-Control": "no-store" } });
}
