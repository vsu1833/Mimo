import { clean, type PageMeta } from "../html";

/**
 * A research paper, as its page describes it for catalogues (`citation_…`,
 * which arXiv, PubMed, PLOS, Nature and most publishers have).
 */
export interface Paper {
  authors: string[];
  journal: string | null;
  doi: string | null;
  publishedAt: string | null;
  abstract: string | null;
  /** Where all of it is, if it's open to everyone. */
  pdfUrl: string | null;
}

/** "Vaswani, Ashish" → "Ashish Vaswani" */
const turned = (name: string) => clean(name.replace(/^([^,]+),\s*([^,]+)$/, "$2 $1"));

export function paperFrom({ meta, repeated }: PageMeta, address: string): Paper | null {
  if (!meta.citation_title) return null;
  const date = meta.citation_publication_date ?? meta.citation_date ?? meta.citation_online_date;
  const day = date?.match(/^(\d{4})(?:[/-](\d{1,2}))?(?:[/-](\d{1,2}))?/);
  const two = (part: string | undefined) => (part ?? "1").padStart(2, "0");
  let pdfUrl: string | null = null;
  try {
    const url = new URL(meta.citation_pdf_url ?? "", address);
    if (meta.citation_pdf_url && url.protocol === "https:") pdfUrl = url.toString();
  } catch {
    // Then there's only the page.
  }
  return {
    authors: [...new Set(repeated.citation_author.map(turned))].filter(Boolean).slice(0, 30),
    journal: meta.citation_journal_title ?? meta.citation_conference_title ?? null,
    doi: meta.citation_doi?.replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:)/i, "") ?? null,
    publishedAt: day ? `${day[1]}-${two(day[2])}-${two(day[3])}` : null,
    abstract: meta.citation_abstract
      ? clean(meta.citation_abstract.replace(/<[^>]+>/g, " "))
      : null,
    pdfUrl,
  };
}

const arxivId = (address: string) =>
  address.match(/^https:\/\/(?:www\.)?arxiv\.org\/(?:abs|pdf|html)\/([\w.\/-]+?)(?:\.pdf)?$/)?.[1];

/** arXiv has a page about every PDF, which says what the PDF itself doesn't. */
export function paperPage(address: string) {
  const id = arxivId(address);
  return id ? `https://arxiv.org/abs/${id}` : address;
}

/** It has most papers as a web page too, which reads far better than a PDF. */
export function wholePaperPage(address: string) {
  const id = arxivId(address);
  return id ? `https://arxiv.org/html/${id}` : null;
}
