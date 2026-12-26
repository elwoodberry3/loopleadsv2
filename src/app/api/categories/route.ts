import { NextResponse, type NextRequest } from "next/server";
import { categorySuggestions } from "@/use-cases/categories";

/**
 * Category type-ahead (LL-CR-2026-1226-001): up to 20 Google Business Profile categories
 * matching `q` anywhere in the name. Public reference data, so responses are cacheable.
 */
export function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? "";
  return NextResponse.json(
    { results: categorySuggestions(q) },
    { headers: { "cache-control": "public, max-age=3600, s-maxage=86400" } },
  );
}
