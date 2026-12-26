import {
  categoryName,
  searchCategories,
  type CategoryEntry,
} from "@/contracts/category-catalog";

export { categoryName, type CategoryEntry };

/** Type-ahead results for the category picker (LL-CR-2026-1226-001). */
export function categorySuggestions(query: string): CategoryEntry[] {
  return searchCategories(query.slice(0, 60), 20);
}
