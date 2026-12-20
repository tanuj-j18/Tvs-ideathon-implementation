import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle, BookMarked, CheckCircle2, Cloud, ExternalLink, FileText, FolderSync,
  Globe, KeyRound, Library, LoaderCircle, LogOut, RefreshCw, Search, Trash2,
} from "lucide-react";
import {
  connectZoteroWeb, disconnectZoteroWeb, getZoteroStatus, listSources, listZoteroPapers,
  openExternalUrl, openLocalDocumentPdf, resolvePaperUrl, searchSources, syncZotero, syncZoteroAttachments,
  type DocumentItem, type PaperItem, type SourceConfig, type ZoteroPaper, type ZoteroStatusResponse,
} from "../services/api";

type CollectionsViewProps = {
  documents: DocumentItem[];
  deletingDocId: string | null;
  onDeleteDocument: (doc: DocumentItem) => Promise<void>;
  onLibraryChanged: () => Promise<void>;
  onOpenSettings: () => void;
};

export default function CollectionsView({
  documents,
  deletingDocId,
  onDeleteDocument,
  onLibraryChanged,
  onOpenSettings,
}: CollectionsViewProps) {
  const [zoteroStatus, setZoteroStatus] = useState<ZoteroStatusResponse | null>(null);
  const [zoteroPapers, setZoteroPapers] = useState<ZoteroPaper[]>([]);
  const [sources, setSources] = useState<SourceConfig[]>([]);
  const [selectedProviders, setSelectedProviders] = useState<string[]>(["openalex", "crossref", "semantic_scholar"]);
  const [query, setQuery] = useState("");
  const [zotApiKey, setZotApiKey] = useState("");
  const [zotUserId, setZotUserId] = useState("");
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
      if (attachments && zoteroPapers.length === 0) {
        await syncZotero(library, 1000).catch(() => undefined);
      }
      const res = attachments
        ? await syncZoteroAttachments(library, 1000)
        : await syncZotero(library, 1000);
      const label = library === "web" ? "Web" : "Desktop";
      if (attachments) {
        const queued = Number(res.pdfs_queued ?? 0);
        const skipped = Number(res.skipped ?? 0);
        const failed = Number(res.failed ?? 0);
        let msg = `Zotero ${label} PDFs: ${queued} queued & syncing (${skipped} already synced/non-PDF, ${failed} failed).`;
        if (failed > 0 && queued === 0) {
          msg += " Note: Linked local-drive PDFs without Zotero Cloud storage cannot be downloaded remotely.";
        }
        setSyncMessage(msg);
        if (queued > 0) {
          window.setTimeout(() => { void onLibraryChanged(); }, 2500);
        }
      } else {
        const processed = Number(res.papers_processed ?? 0);
        const inserted = Number(res.inserted ?? 0);
        const updated = Number(res.matched_or_updated ?? 0);
        setSyncMessage(`Zotero ${label} library synced: ${processed} papers (${inserted} new, ${updated} updated).`);
      }
      await loadCollections();
      await onLibraryChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Zotero sync failed");
    } finally {
      setBusy("");
    }
  }

  async function handleConnectZotero() {
    if (zotApiKey.trim().length < 6) return;
    setBusy("zot-connect");
    setError("");
    setSyncMessage("");
    try {
      const res = await connectZoteroWeb(zotApiKey.trim(), zotUserId.trim() || undefined);
      setSyncMessage(res.message);
      setZotApiKey("");
      setZotUserId("");
      await loadCollections();
      await onLibraryChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect Zotero Web account");
    } finally {
      setBusy("");
    }
  }

  async function handleDisconnectZotero() {
    setBusy("zot-disconnect");
    setError("");
    try {
      const res = await disconnectZoteroWeb();
      setSyncMessage(res.message);
      await loadCollections();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to disconnect Zotero");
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
            Sync your local Zotero Desktop app (no key needed) OR connect your Zotero Cloud account, and search across OpenAlex, Crossref, Semantic Scholar &amp; Scopus.
          </p>
        </div>
        <div className="page-actions">
          <button className="secondary-btn" onClick={() => void loadCollections()}>
            <RefreshCw size={14} /> Check Status
          </button>
        </div>
      </div>

      {error && <div className="error-banner"><AlertCircle size={16} />{error}</div>}
      {syncMessage && <div className="success-banner"><CheckCircle2 size={15} />{syncMessage}</div>}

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
                  {zoteroStatus?.local.connected ? "Connected" : "Not Running"}
                </span>
              </div>
              <small>
                {zoteroStatus?.local.connected
                  ? "Zotero Desktop is running on this PC — zero login or key required!"
                  : "If Zotero Desktop is installed & running on this PC (enable Local API in Zotero Settings ➔ Advanced), click Sync below."}
              </small>
              <div className="btn-row">
                <button className="primary-btn" disabled={!!busy} onClick={() => void handleZoteroSync("local", false)}>
                  {busy === "local-meta" ? <LoaderCircle className="spin" size={13} /> : <FolderSync size={13} />} Sync Desktop Library
                </button>
                <button className="secondary-btn" disabled={!!busy} onClick={() => void handleZoteroSync("local", true)}>
                  {busy === "local-att" ? <LoaderCircle className="spin" size={13} /> : <BookMarked size={13} />} Sync Desktop PDFs
                </button>
              </div>
            </div>

            <div className="mini-status">
              <div className="mini-status-head">
                <b>Zotero Web Account (Cloud Sync)</b>
                <span className={zoteroStatus?.web.connected ? "badge-on" : "badge-off"}>
                  {zoteroStatus?.web.connected ? "Connected" : zoteroStatus?.web.configured ? "Error" : "Not Connected"}
                </span>
              </div>
              <small>
                For security, Zotero blocks third-party email/password logins—sign in to zotero.org to generate a free private key (your User ID is detected automatically).
              </small>

              {!zoteroStatus?.web.connected && (
                <div className="zot-connect-box">
                  <div className="btn-row" style={{ justifyContent: "space-between" }}>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() =>
                        void openExternalUrl(
                          "https://www.zotero.org/settings/keys/new?name=TVS+RiDE+Research+Assistant&library_access=1&write_access=0",
                        ).catch((e) => setError(e instanceof Error ? e.message : "Could not open browser"))
                      }
                    >
                      <KeyRound size={12} /> Get Free Zotero Key on zotero.org ↗
                    </button>
                  </div>
                  <div className="inline-search-row">
                    <input
                      type="password"
                      value={zotApiKey}
                      onChange={(e) => setZotApiKey(e.target.value)}
                      placeholder="Paste Zotero Private API Key..."
                    />
                  </div>
                  <div className="inline-search-row">
                    <input
                      value={zotUserId}
                      onChange={(e) => setZotUserId(e.target.value)}
                      placeholder="Numeric User ID (optional — auto-detected)"
                    />
                    <button
                      className="primary-btn"
                      disabled={!!busy || zotApiKey.trim().length < 6}
                      onClick={() => void handleConnectZotero()}
                    >
                      {busy === "zot-connect" ? <LoaderCircle className="spin" size={13} /> : <Cloud size={13} />} Connect
                    </button>
                  </div>
                </div>
              )}

              {zoteroStatus?.web.connected && (
                <div className="btn-row">
                  <button className="primary-btn" disabled={!!busy} onClick={() => void handleZoteroSync("web", false)}>
                    {busy === "web-meta" ? <LoaderCircle className="spin" size={13} /> : <Cloud size={13} />} Sync Web Library
                  </button>
                  <button className="secondary-btn" disabled={!!busy} onClick={() => void handleZoteroSync("web", true)}>
                    {busy === "web-att" ? <LoaderCircle className="spin" size={13} /> : <BookMarked size={13} />} Sync Web PDFs
                  </button>
                  <button className="secondary-btn" disabled={!!busy} onClick={() => void handleDisconnectZotero()}>
                    <LogOut size={12} /> Disconnect
                  </button>
                </div>
              )}
            </div>
          </div>

          <h3 className="subhead">Zotero-Synced Papers ({zoteroPapers.length})</h3>
          {zoteroPapers.length === 0 ? (
            <p className="empty-state">
              No Zotero items synced yet. Connect Zotero Cloud above or open Zotero Desktop and click "Sync Desktop Library".
            </p>
          ) : (
            <div className="document-list scrollable-docs">
              {zoteroPapers.slice(0, 40).map((zp) => {
                const zpUrl = resolvePaperUrl(zp);
                return (
                  <div className="document-item" key={`${zp.library_type}-${zp.item_key}`}>
                    <div>
                      <b>{zp.title}</b>
                      <small>{zp.publication_year || "n.d."} · {zp.venue || zp.item_type} · {zp.library_type}</small>
                    </div>
                    {zpUrl && (
                      <button type="button" className="link-btn" title="Open Paper" onClick={() => void openExternalUrl(zpUrl)}>
                        <ExternalLink size={12} /> Open
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <h3 className="subhead">Synced &amp; Local PDFs ({documents.length})</h3>
          {documents.length === 0 ? (
            <p className="empty-state">
              No PDFs indexed yet. Click "Sync Web PDFs" / "Sync Desktop PDFs" above or upload a PDF on Research / My Library.
            </p>
          ) : (
            <div className="document-list scrollable-docs">
              {documents.map((doc) => (
                <div className="document-item" key={doc.id}>
                  <div>
                    <b>{doc.filename}</b>
                    <small>{doc.page_count} pages · {doc.extraction_method || doc.status}</small>
                  </div>
                  <div className="doc-row-right">
                    <span className={`doc-status ${doc.status}`}>{doc.status}</span>
                    <button
                      type="button"
                      className="doc-action-btn"
                      onClick={() => void openLocalDocumentPdf(doc.id, doc.filename).catch((e) => setError(e instanceof Error ? e.message : "Could not open PDF"))}
                    >
                      <FileText size={11} /> View
                    </button>
                    <button
                      type="button"
                      className="doc-action-btn danger"
                      disabled={deletingDocId === doc.id}
                      onClick={() => void onDeleteDocument(doc).catch((e) => setError(e instanceof Error ? e.message : "Delete failed"))}
                    >
                      {deletingDocId === doc.id ? <LoaderCircle className="spin" size={11} /> : <Trash2 size={11} />}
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
              <span className="muted-label">MILESTONE 4 · MULTI-SOURCE DISCOVERY</span>
              <h2>Academic Providers & Search</h2>
            </div>
            <Globe size={18} color="#5f784b" />
          </div>
          <p>Select scholarly providers to query in parallel (OpenAlex, Crossref, Semantic Scholar, and Scopus). Matching works are deduplicated and indexed for Hybrid Search.</p>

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
              <div className="document-list scrollable-docs">
                {searchResult.results.slice(0, 20).map((item, idx) => {
                  const itemUrl = resolvePaperUrl(item);
                  return (
                    <div className="document-item" key={`${item.source_name}-${item.doi || idx}`}>
                      <div>
                        <b>{item.title}</b>
                        <small>{item.source_name} · {item.publication_year || "n.d."}{item.doi ? ` · DOI: ${item.doi}` : ""}</small>
                      </div>
                      {itemUrl && (
                        <button type="button" className="link-btn" title="Open Paper" onClick={() => void openExternalUrl(itemUrl)}>
                          <ExternalLink size={12} /> Open
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
