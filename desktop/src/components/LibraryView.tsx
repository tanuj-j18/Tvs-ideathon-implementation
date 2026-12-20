import { useCallback, useEffect, useState } from "react";
import type { ChangeEvent } from "react";
import {
  AlertCircle, BookOpen, CheckCircle2, ExternalLink, FileText, FileUp,
  LoaderCircle, RefreshCw, Search, Sparkles, Trash2,
} from "lucide-react";
import {
  keywordSearch, listPapers, openExternalUrl, openLocalDocumentPdf, resolvePaperUrl,
  type DocumentItem, type HealthResponse, type KeywordHit, type PaperItem,
} from "../services/api";

type LibraryViewProps = {
  documents: DocumentItem[];
  health: HealthResponse | null;
  uploading: boolean;
  deletingDocId: string | null;
  onUpload: (event: ChangeEvent<HTMLInputElement>) => void;
  onDeleteDocument: (doc: DocumentItem) => Promise<void>;
  onRefresh: () => Promise<void>;
  onAskQuestion: (query: string) => void;
};

function formatAuthors(raw?: string | null): string {
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.slice(0, 4).join(", ");
  } catch {
    // Plain text / semicolon separated
  }
  return raw;
}

export default function LibraryView({
  documents,
  health,
  uploading,
  deletingDocId,
  onUpload,
  onDeleteDocument,
  onRefresh,
  onAskQuestion,
}: LibraryViewProps) {
  const [papers, setPapers] = useState<PaperItem[]>([]);
  const [filterText, setFilterText] = useState("");
  const [kwQuery, setKwQuery] = useState("");
  const [kwHits, setKwHits] = useState<KeywordHit[] | null>(null);
  const [loadingPapers, setLoadingPapers] = useState(false);
  const [loadingKw, setLoadingKw] = useState(false);
  const [error, setError] = useState("");

  const fetchPapers = useCallback(async (q = "") => {
    setLoadingPapers(true);
    setError("");
    try {
      const res = await listPapers(q, 200);
      setPapers(res.papers);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load library papers");
    } finally {
      setLoadingPapers(false);
    }
  }, []);

  useEffect(() => {
    void fetchPapers();
  }, [fetchPapers]);

  async function handleFilterSubmit() {
    await fetchPapers(filterText);
  }

  async function handleKeywordSearch() {
    if (kwQuery.trim().length < 2) return;
    setLoadingKw(true);
    setError("");
    try {
      const res = await keywordSearch(kwQuery.trim(), 12);
      setKwHits(res.results);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Keyword search failed");
    } finally {
      setLoadingKw(false);
    }
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <span className="muted-label">LOCAL KNOWLEDGE BASE</span>
          <h1>My Library</h1>
          <p>
            Manage uploaded PDFs, browse every deduplicated paper in SQLite, and run instant FTS5 exact keyword lookups.
          </p>
        </div>
        <div className="page-actions">
          <button className="secondary-btn" onClick={() => { void onRefresh(); void fetchPapers(filterText); }}>
            <RefreshCw size={14} /> Refresh
          </button>
          <label className={`upload-button ${uploading ? "disabled" : ""}`}>
            <input type="file" accept="application/pdf,.pdf" onChange={onUpload} disabled={uploading} />
            {uploading ? <LoaderCircle className="spin" size={14} /> : <FileUp size={14} />} Add PDF
          </label>
        </div>
      </div>

      <div className="stats-strip">
        <div className="stat-tile"><span>Indexed Papers</span><b>{health?.library?.papers ?? papers.length}</b></div>
        <div className="stat-tile"><span>Uploaded PDFs</span><b>{health?.library?.documents ?? documents.length}</b></div>
        <div className="stat-tile"><span>Text Chunks</span><b>{health?.library?.chunks ?? 0}</b></div>
        <div className="stat-tile"><span>Vector Embeddings</span><b>{health?.library?.vectors ?? 0}</b></div>
      </div>

      {error && <div className="error-banner"><AlertCircle size={16} />{error}</div>}

      <div className="view-grid-two">
        <section className="section-card">
          <div className="card-heading">
            <div>
              <span className="muted-label">PDF DOCUMENTS</span>
              <h2>Uploaded & Synced PDFs ({documents.length})</h2>
            </div>
          </div>
          {documents.length === 0 ? (
            <p className="empty-state">No PDFs uploaded yet. Click "Add PDF" above to index local papers.</p>
          ) : (
            <div className="document-list scrollable-docs">
              {documents.map((doc) => (
                <div className="document-item" key={doc.id}>
                  <div>
                    <b><FileText size={12} style={{ verticalAlign: "-2px", marginRight: 5 }} />{doc.filename}</b>
                    <small>{doc.page_count} pages · {doc.extraction_method || "Processing"}</small>
                    {doc.error && <small className="doc-error">{doc.error}</small>}
                  </div>
                  <div className="doc-row-right">
                    <span className={`doc-status ${doc.status}`}>
                      {doc.status === "ready" ? <CheckCircle2 size={13} /> :
                       doc.status === "queued" || doc.status === "processing" ? <LoaderCircle className="spin" size={13} /> :
                       <AlertCircle size={13} />} {doc.status}
                    </span>
                    <button
                      type="button"
                      className="doc-action-btn"
                      title="Open PDF"
                      onClick={() => void openLocalDocumentPdf(doc.id, doc.filename).catch((e) => setError(e instanceof Error ? e.message : "Could not open PDF"))}
                    >
                      <FileText size={11} /> View
                    </button>
                    <button
                      type="button"
                      className="doc-action-btn danger"
                      title="Remove PDF"
                      disabled={deletingDocId === doc.id}
                      onClick={() => void onDeleteDocument(doc).then(() => fetchPapers(filterText)).catch((e) => setError(e instanceof Error ? e.message : "Delete failed"))}
                    >
                      {deletingDocId === doc.id ? <LoaderCircle className="spin" size={11} /> : <Trash2 size={11} />} Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="section-card">
          <div className="card-heading">
            <div>
              <span className="muted-label">EXACT TOKEN MATCH (SQLITE FTS5 BM25)</span>
              <h2>Quick Keyword Chunk Search</h2>
            </div>
          </div>
          <p>Find exact codes, acronyms, equations, or model names across all indexed chunks instantly.</p>
          <div className="inline-search-row">
            <input
              value={kwQuery}
              onChange={(e) => setKwQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void handleKeywordSearch(); }}
              placeholder="e.g. NMC-811, leukemia, thermal cooling..."
            />
            <button
              className="primary-btn"
              disabled={kwQuery.trim().length < 2 || loadingKw}
              onClick={() => void handleKeywordSearch()}
            >
              {loadingKw ? <LoaderCircle className="spin" size={14} /> : <Search size={14} />} Search
            </button>
          </div>
          {kwHits !== null && (
            <div className="kw-results">
              {kwHits.length === 0 ? (
                <p className="empty-state">No chunks matched "{kwQuery}".</p>
              ) : (
                kwHits.map((hit) => {
                  const hitUrl = resolvePaperUrl({ doi: hit.doi });
                  return (
                    <article className="evidence-card" key={hit.chunk_id}>
                      <div className="evidence-top">
                        <b>{hit.title || hit.source_label}</b>
                        <small>{hit.page_number ? `Page ${hit.page_number}` : "Abstract"}</small>
                      </div>
                      <p>{hit.content.slice(0, 260)}{hit.content.length > 260 ? "..." : ""}</p>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <small>{hit.source_label}{hit.doi ? ` · DOI: ${hit.doi}` : ""}</small>
                        <div className="doc-row-right">
                          {hitUrl && (
                            <button type="button" className="link-btn" onClick={() => void openExternalUrl(hitUrl)}>
                              <ExternalLink size={11} /> Open Paper
                            </button>
                          )}
                          {hit.document_id && (
                            <button
                              type="button"
                              className="doc-action-btn"
                              onClick={() => void openLocalDocumentPdf(hit.document_id!, `${hit.title || "document"}.pdf`).catch((e) => setError(e instanceof Error ? e.message : "Could not open PDF"))}
                            >
                              <FileText size={11} /> View PDF
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}
        </section>
      </div>

      <section className="section-card" style={{ marginTop: 18 }}>
        <div className="card-heading" style={{ gap: 12, flexWrap: "wrap" }}>
          <div>
            <span className="muted-label">CANONICAL PAPERS CATALOG</span>
            <h2>All Indexed Papers ({papers.length})</h2>
          </div>
          <div className="inline-search-row" style={{ minWidth: 300 }}>
            <input
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void handleFilterSubmit(); }}
              placeholder="Filter by title, DOI, author, or source..."
            />
            <button className="secondary-btn" onClick={() => void handleFilterSubmit()} disabled={loadingPapers}>
              {loadingPapers ? <LoaderCircle className="spin" size={13} /> : <Search size={13} />} Filter
            </button>
          </div>
        </div>

        {papers.length === 0 ? (
          <p className="empty-state">No papers found matching your filter. Try running a research query or syncing Zotero.</p>
        ) : (
          <div className="catalog-list">
            {papers.map((paper) => {
              const authors = formatAuthors(paper.authors);
              const paperUrl = resolvePaperUrl(paper);
              return (
                <article className="catalog-card" key={paper.id}>
                  <div className="catalog-top">
                    <div className="catalog-title">
                      <BookOpen size={14} style={{ flexShrink: 0, marginTop: 2, color: "#5f784b" }} />
                      <b>{paper.title}</b>
                    </div>
                    <div className="catalog-badges">
                      {paper.source_name && <span className="pill">{paper.source_name}</span>}
                      {paper.publication_year && <span className="pill">{paper.publication_year}</span>}
                      <span className="pill">{paper.chunk_count ?? 0} chunks</span>
                    </div>
                  </div>
                  {authors && <small className="catalog-meta">{authors}{paper.venue ? ` · ${paper.venue}` : ""}</small>}
                  {paper.abstract && <p className="catalog-abstract">{paper.abstract.slice(0, 300)}{paper.abstract.length > 300 ? "..." : ""}</p>}
                  <div className="catalog-footer">
                    <span className="muted-tiny">{paper.doi ? `DOI: ${paper.doi}` : "No DOI"}</span>
                    <div className="catalog-actions">
                      {paperUrl && (
                        <button type="button" className="link-btn" onClick={() => void openExternalUrl(paperUrl)}>
                          <ExternalLink size={12} /> Open Paper
                        </button>
                      )}
                      <button
                        className="tiny-btn"
                        onClick={() => onAskQuestion(`Analyze key methods, findings, and limitations related to: ${paper.title}`)}
                      >
                        <Sparkles size={12} /> Research Topic
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
