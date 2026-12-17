import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle, BookMarked, CheckCircle2, Cloud, ExternalLink, FolderSync,
  Globe, Library, LoaderCircle, RefreshCw, Search,
} from "lucide-react";
import {
  getZoteroStatus, listSources, listZoteroPapers, searchSources, syncZotero, syncZoteroAttachments,
  type PaperItem, type SourceConfig, type ZoteroPaper, type ZoteroStatusResponse,
} from "../services/api";

type CollectionsViewProps = {
  onLibraryChanged: () => Promise<void>;
  onOpenSettings: () => void;
};

export default function CollectionsView({ onLibraryChanged, onOpenSettings }: CollectionsViewProps) {
  const [zoteroStatus, setZoteroStatus] = useState<ZoteroStatusResponse | null>(null);
  const [zoteroPapers, setZoteroPapers] = useState<ZoteroPaper[]>([]);
  const [sources, setSources] = useState<SourceConfig[]>([]);
  const [selectedProviders, setSelectedProviders] = useState<string[]>(["openalex", "crossref", "semantic_scholar"]);
  const [query, setQuery] = useState("");
  const [searchResult, setSearchResult] = useState<{
    results: PaperItem[];
    result_count: number;
    unique_papers_saved: number;
    matched_or_updated: number;
    warnings: string[];
  } | null>(null);
  const [syncMessage, setSyncMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const loadCollections = useCallback(async () => {
    try {
      const [zs, zp, sr] = await Promise.all([
        getZoteroStatus(),
        listZoteroPapers(100),
        listSources(),
      ]);
      setZoteroStatus(zs);
      setZoteroPapers(zp.papers);
      setSources(sr.sources);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load collections data");
    }
  }, []);

  useEffect(() => {
    void loadCollections();
  }, [loadCollections]);

  async function handleZoteroSync(library: "local" | "web", attachments = false) {
    setBusy(`${library}-${attachments ? "att" : "meta"}`);
    setError("");
    setSyncMessage("");
    try {
      const res = attachments
        ? await syncZoteroAttachments(library, 1000)
        : await syncZotero(library, 1000);
      setSyncMessage(JSON.stringify(res));
      await loadCollections();
      await onLibraryChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Zotero sync failed");
    } finally {
      setBusy("");
    }
  }

  function toggleProvider(id: string) {
    setSelectedProviders((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleMultiSearch() {
    if (query.trim().length < 3 || selectedProviders.length === 0) return;
    setBusy("multi-search");
    setError("");
    try {
      const res = await searchSources(query.trim(), selectedProviders, 10);
      setSearchResult(res);
      await onLibraryChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Multi-source search failed");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <span className="muted-label">PERSONAL & FEDERATED COLLECTIONS</span>
          <h1>Collections & Connectors</h1>
          <p>
            Connect Zotero Desktop or Web libraries and discover scholarly literature across external academic providers.
          </p>
        </div>
        <div className="page-actions">
          <button className="secondary-btn" onClick={() => void loadCollections()}>
            <RefreshCw size={14} /> Check Status
          </button>
        </div>
      </div>

      {error && <div className="error-banner"><AlertCircle size={16} />{error}</div>}
      {syncMessage && <div className="success-banner"><CheckCircle2 size={15} />Sync complete: <code>{syncMessage}</code></div>}

      <div className="view-grid-two">
        <section className="section-card">
          <div className="card-heading">
            <div>
              <span className="muted-label">MILESTONE 3 · ZOTERO INTEGRATION</span>
              <h2>Zotero Desktop & Cloud Sync</h2>
            </div>
            <Library size={18} color="#5f784b" />
          </div>

          <div className="status-cards">
            <div className="mini-status">
              <div className="mini-status-head">
                <b>Zotero Desktop Local API (127.0.0.1:23119)</b>
                <span className={zoteroStatus?.local.connected ? "badge-on" : "badge-off"}>
                  {zoteroStatus?.local.connected ? "Connected" : "Offline"}
                </span>
              </div>
              <small>{zoteroStatus?.local.message || "Checking local Zotero..."}</small>
              <div className="btn-row">
                <button className="primary-btn" disabled={!!busy} onClick={() => void handleZoteroSync("local", false)}>
                  {busy === "local-meta" ? <LoaderCircle className="spin" size={13} /> : <FolderSync size={13} />} Sync Desktop Metadata
                </button>
                <button className="secondary-btn" disabled={!!busy} onClick={() => void handleZoteroSync("local", true)}>
                  {busy === "local-att" ? <LoaderCircle className="spin" size={13} /> : <BookMarked size={13} />} Sync PDF Attachments
                </button>
              </div>
            </div>

            <div className="mini-status">
              <div className="mini-status-head">
                <b>Zotero Web API (Cloud Account)</b>
                <span className={zoteroStatus?.web.connected ? "badge-on" : "badge-off"}>
                  {zoteroStatus?.web.connected ? "Connected" : zoteroStatus?.web.configured ? "Error" : "Key Needed"}
                </span>
              </div>
              <small>{zoteroStatus?.web.message || "Configure ZOTERO_USER_ID and ZOTERO_API_KEY in backend/.env"}</small>
              <div className="btn-row">
                <button className="secondary-btn" disabled={!!busy || !zoteroStatus?.web.configured} onClick={() => void handleZoteroSync("web", false)}>
                  <Cloud size={13} /> Sync Web Library
                </button>
                <button className="secondary-btn" disabled={!!busy || !zoteroStatus?.web.configured} onClick={() => void handleZoteroSync("web", true)}>
                  Sync Web PDFs
                </button>
              </div>
            </div>
          </div>

          <h3 className="subhead">Zotero-Synced Papers ({zoteroPapers.length})</h3>
          {zoteroPapers.length === 0 ? (
            <p className="empty-state">
              No Zotero items synced yet. Open Zotero Desktop (enable local API in Preferences ➔ Advanced) and click "Sync Desktop Metadata".
            </p>
          ) : (
            <div className="document-list">
              {zoteroPapers.slice(0, 20).map((zp) => (
                <div className="document-item" key={`${zp.library_type}-${zp.item_key}`}>
                  <div>
                    <b>{zp.title}</b>
                    <small>{zp.publication_year || "n.d."} · {zp.venue || zp.item_type} · {zp.library_type}</small>
                  </div>
                  {zp.landing_page_url && (
                    <a className="link-btn" href={zp.landing_page_url} target="_blank" rel="noreferrer"><ExternalLink size={12} /></a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="section-card">
          <div className="card-heading">
            <div>
              <span className="muted-label">MILESTONE 4 · MULTI-SOURCE DISCOVERY</span>
              <h2>Academic Providers & Search</h2>
            </div>
            <Globe size={18} color="#5f784b" />
          </div>
          <p>Select scholarly providers to query in parallel (OpenAlex, Crossref, Semantic Scholar, and Scopus). Matching works are deduplicated by DOI, External ID, and Title+Year.</p>

          <div className="provider-chips">
            {sources.map((src) => {
              const checked = selectedProviders.includes(src.id);
              return (
                <button
                  type="button"
                  key={src.id}
                  className={`chip ${checked ? "chip-selected" : ""}`}
                  onClick={() => toggleProvider(src.id)}
                >
                  <span>{src.id.replace("_", " ")}</span>
                  <small className={src.configured ? "dot-ok" : "dot-warn"}>
                    {src.configured ? "Ready" : "Key"}
                  </small>
                </button>
              );
            })}
            {sources.some((s) => s.id === "scopus" && !s.configured) && (
              <button type="button" className="text-link-btn" onClick={onOpenSettings}>
                Configure Scopus API Key →
              </button>
            )}
          </div>

          <div className="inline-search-row" style={{ marginTop: 12 }}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void handleMultiSearch(); }}
              placeholder="Search OpenAlex, Crossref, Semantic Scholar, Scopus..."
            />
            <button
              className="primary-btn"
              disabled={!!busy || query.trim().length < 3 || selectedProviders.length === 0}
              onClick={() => void handleMultiSearch()}
            >
              {busy === "multi-search" ? <LoaderCircle className="spin" size={14} /> : <Search size={14} />} Search
            </button>
          </div>

          {searchResult && (
            <div style={{ marginTop: 14 }}>
              <div className="result-meta" style={{ margin: "0 0 10px" }}>
                <span>{searchResult.result_count} fetched</span>
                <span>{searchResult.unique_papers_saved} new saved</span>
                <span>{searchResult.matched_or_updated} deduplicated</span>
              </div>
              {searchResult.warnings.length > 0 && (
                <div className="warning-list" style={{ marginBottom: 10 }}>
                  {searchResult.warnings.map((w, i) => <p key={i}><AlertCircle size={13} />{w}</p>)}
                </div>
              )}
              <div className="document-list">
                {searchResult.results.slice(0, 12).map((item, idx) => (
                  <div className="document-item" key={`${item.source_name}-${item.doi || idx}`}>
                    <div>
                      <b>{item.title}</b>
                      <small>{item.source_name} · {item.publication_year || "n.d."}{item.doi ? ` · DOI: ${item.doi}` : ""}</small>
                    </div>
                    {item.landing_page_url && (
                      <a className="link-btn" href={item.landing_page_url} target="_blank" rel="noreferrer"><ExternalLink size={12} /></a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
