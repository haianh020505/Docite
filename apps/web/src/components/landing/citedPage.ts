import { LANDING_PAGES } from "@/content/landingPages";
import type { LandingSource } from "@/lib/types";

/** Run and place on the page (x, y, width, height as fractions) of a word that the answer shares with its source. */
export type SharedWord = readonly [run: number, x: number, y: number, width: number, height: number];

export interface CitedPage {
  size: readonly [width: number, height: number];
  /** Left, top, right and bottom of the passage, as fractions. */
  place: readonly [number, number, number, number];
  /** One entry per word of the answer; null: the AI added it. */
  words: ReadonlyArray<SharedWord | null>;
}

export function citedPage(book: LandingSource["book"]): CitedPage {
  const document = LANDING_PAGES.documents.find(({ name }) => name === book);
  if (!document || !("cited" in document)) throw new Error(`no cited page for ${book}`);
  return document.cited;
}
