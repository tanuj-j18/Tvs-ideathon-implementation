import { useCallback, useEffect, useState } from "react";
import type { ChangeEvent } from "react";
import {
  Activity, BookOpen, CheckCircle2, Download, ExternalLink, FileSearch, FileText, FileUp,
  FolderOpen, GitCompareArrows, KeyRound, LoaderCircle, Moon, RefreshCw, Search, Settings2,
  ShieldCheck, AlertCircle, Sun, Trash2,
} from "lucide-react";
import ResearchTools from "./components/ResearchTools";
import LibraryView from "./components/LibraryView";
import CollectionsView from "./components/CollectionsView";
import HistoryView from "./components/HistoryView";
import SettingsView from "./components/SettingsView";
import MarkdownAnswer from "./components/MarkdownAnswer";
import BenchmarkMatrix from "./components/BenchmarkMatrix";
import {
  benchmarkTools, checkBackendHealth, compareEvidence, createResearch, deleteDocument,
  downloadReport, getResearch, getSettings, isTauriRuntime, listDocuments, openExternalUrl,
  openLocalDocumentPdf, openSavedFilePath, patchSettings, resolvePaperUrl, uploadPdf,
  type BenchmarkResponse, type ComparePaperGroup, type DocumentItem,
  type HealthResponse, type ResearchStatus,
} from "./services/api";

type ThemeMode = "light" | "dark";

type ConnectionState = "checking" | "connected" | "offline";
type ActiveTab = "research" | "library" | "collections" | "history" | "settings";

const TAB_LABELS: Record<ActiveTab, string> = {
  research: "Research",
  library: "My Library",
  collections: "Collections",
  history: "Research History",
  settings: "Settings",
};

const RESEARCH_PROVIDERS = [
  { id: "openalex", label: "OpenAlex" },
  { id: "crossref", label: "Crossref" },
  { id: "semantic_scholar", label: "Semantic Scholar" },
  { id: "scopus", label: "Scopus" },
];

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() =>
    typeof window !== "undefined" && window.localStorage.getItem("ride_theme") === "dark" ? "dark" : "light",
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>("research");
  const [connection, setConnection] = useState<ConnectionState>("checking");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [query, setQuery] = useState("");
  const [selectedProviders, setSelectedProviders] = useState<string[]>(["openalex", "crossref"]);
  const [research, setResearch] = useState<ResearchStatus | null>(null);
  const [highlightedSource, setHighlightedSource] = useState("");
  const [benchmarkData, setBenchmarkData] = useState<BenchmarkResponse | null>(null);
  const [compareGroups, setCompareGroups] = useState<ComparePaperGroup[] | null>(null);
  const [loadingBench, setLoadingBench] = useState(false);
  const [exportSavedPath, setExportSavedPath] = useState("");
  const [exportingFmt, setExportingFmt] = useState("");
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("ride_theme", theme);
  }, [theme]);

  const handleChangeTheme = useCallback((next: ThemeMode) => {
    setTheme(next);
    void patchSettings({ theme: next }).catch(() => undefined);
  }, []);

  const tryRefresh = useCallback(async (): Promise<boolean> => {
    try {
      const [healthResult, documentResult] = await Promise.all([checkBackendHealth(), listDocuments()]);
      setHealth(healthResult); setDocuments(documentResult.documents); setConnection("connected");
      getSettings()
        .then((res) => {
          const row = res.settings.find((s) => s.key === "theme");
          if (row) {
            const parsed = JSON.parse(row.value);
            if (parsed === "light" || parsed === "dark") setTheme(parsed);
          }
        })
        .catch(() => undefined);
      return true;
    } catch {
      setConnection("offline");
      return false;
    }
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    await tryRefresh();
  }, [tryRefresh]);

  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    const bootPoll = async () => {
      const ok = await tryRefresh();
      attempts += 1;
      if (!ok && !cancelled && attempts < 18) {
        setConnection("checking");
        window.setTimeout(() => { void bootPoll(); }, 1000);
      }
    };
    void bootPoll();
    return () => { cancelled = true; };
  }, [tryRefresh]);

  useEffect(() => {
    if (!research?.research_id || research.status === "completed" || research.status === "failed") return;
    let active = true;
    const poll = async () => {
      try { const latest = await getResearch(research.research_id); if (active) setResearch(latest); }
      catch (e) { if (active) setError(e instanceof Error ? e.message : "Unable to check research status"); }
    };
    const timer = window.setInterval(poll, 1800);
    void poll();
    return () => { active = false; window.clearInterval(timer); };
  }, [research?.research_id, research?.status]);

  useEffect(() => {
    if (!documents.some((doc) => doc.status === "queued" || doc.status === "processing")) return;
    const timer = window.setInterval(() => { void refresh(); }, 1800);
    return () => window.clearInterval(timer);
  }, [documents, refresh]);

  function toggleProvider(id: string) {
    setSelectedProviders((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((p) => p !== id) : prev;
      }
      return [...prev, id];
    });
  }

  async function runResearchQuery(text: string) {
    const clean = text.trim();
    if (clean.length < 3 || busy) return;
    setActiveTab("research");
    setQuery(clean);
    setBusy(true);
    setError("");
    setResearch(null);
    setBenchmarkData(null);
    setCompareGroups(null);
    setExportSavedPath("");
    try {
      const created = await createResearch(clean, selectedProviders);
      setResearch({ research_id: created.research_id, query: clean, status: "queued", progress: 0, stage: "Queued" });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start research"); }
    finally { setBusy(false); }
  }

  async function handleResearch() {
    await runResearchQuery(query);
  }

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true); setError("");
    try {
      await uploadPdf(file);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "PDF upload failed"); }
    finally { setUploading(false); }
  }

  async function handleDeleteDocument(doc: DocumentItem) {
    if (deletingDocId) return;
    setDeletingDocId(doc.id);
    setError("");
    try {
      await deleteDocument(doc.id);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : `Could not remove ${doc.filename}`);
    } finally {
      setDeletingDocId(null);
    }
  }

  async function handleRunBenchmark() {
    if (!research?.research_id || loadingBench) return;
    setLoadingBench(true);
    setError("");
    try {
      const [bench, cmp] = await Promise.all([
        benchmarkTools({ researchId: research.research_id, query: research.query }),
        compareEvidence(research.query, 8),
      ]);
      setBenchmarkData(bench);
      setCompareGroups(cmp.papers);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not run comparison benchmark");
    } finally {
      setLoadingBench(false);
    }
  }

  async function handleResultExport(format: "pdf" | "docx" | "json") {
    if (!research?.research_id || exportingFmt) return;
    setExportingFmt(format);
    setError("");
    setExportSavedPath("");
    try {
      const saved = await downloadReport(research.research_id, format);
      setExportSavedPath(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Failed exporting ${format.toUpperCase()}`);
    } finally {
      setExportingFmt("");
    }
  }

  function jumpToCitation(label: string) {
    setHighlightedSource(label);
    const el = document.getElementById(`evidence-${label}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  useEffect(() => { if (research?.status === "completed") void refresh(); }, [research?.status, refresh]);

  const capabilities = health?.capabilities;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">R</div><div><strong>RiDE</strong><span>Research Assistant</span></div></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav>
          <button type="button" title="Research" className={`nav-item ${activeTab === "research" ? "active" : ""}`} onClick={() => setActiveTab("research")}>
            <Search size={17} /> Research
          </button>
          <button type="button" title="My Library" className={`nav-item ${activeTab === "library" ? "active" : ""}`} onClick={() => setActiveTab("library")}>
            <BookOpen size={17} /> My Library
          </button>
          <button type="button" title="Collections" className={`nav-item ${activeTab === "collections" ? "active" : ""}`} onClick={() => setActiveTab("collections")}>
            <FolderOpen size={17} /> Collections
          </button>
          <button type="button" title="Research History" className={`nav-item ${activeTab === "history" ? "active" : ""}`} onClick={() => setActiveTab("history")}>
            <FileSearch size={17} /> Research History
          </button>
          <button type="button" title="Settings" className={`nav-item ${activeTab === "settings" ? "active" : ""}`} onClick={() => setActiveTab("settings")}>
            <Settings2 size={17} /> Settings
          </button>
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-note">
            <ShieldCheck size={16} />
            <span>PDFs and indexed text stay on this computer. Text is sent to cloud providers only when cloud features are configured.</span>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> <b>{TAB_LABELS[activeTab]}</b></div>
          <div className="topbar-right">
            <button
              type="button"
              className="topbar-key-btn"
              title={`Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`}
              onClick={() => handleChangeTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun size={13} /> : <Moon size={13} />} {theme === "dark" ? "Light" : "Dark"}
            </button>
            <button type="button" className="topbar-key-btn" onClick={() => setActiveTab("settings")}>
              <KeyRound size={13} /> API Keys
            </button>
            <div className={`connection ${connection}`}>
              <span className="dot" />
              {connection === "checking" ? "Starting local service..." : connection === "connected" ? "Local service connected" : "Backend offline"}
              <button className="icon-button" title="Refresh status" onClick={() => void refresh()}><RefreshCw size={13} /></button>
            </div>
          </div>
        </header>

        {activeTab === "research" && (
          <>
            <section className="hero">
              <div className="eyebrow"><Activity size={14} /> EVIDENCE-BASED RESEARCH</div>
              <h1>Turn research questions<br />into <em>clear insights.</em></h1>
              <p>Search multiple scholarly sources and your local/Zotero PDFs, retrieve exact passages with Hybrid RRF, and inspect verified clickable citations.</p>
              <div className="search-panel">
                <label htmlFor="research-query">What are you researching today?</label>
                <textarea id="research-query" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="e.g. Compare recent approaches to battery thermal management in electric two-wheelers..." />
                <div className="provider-bar">
                  <span className="muted-tiny">Scholarly sources (+ local PDFs):</span>
                  <div className="provider-chips" style={{ marginTop: 0 }}>
                    {RESEARCH_PROVIDERS.map((p) => {
                      const active = selectedProviders.includes(p.id);
                      return (
                        <button
                          type="button"
                          key={p.id}
                          className={`chip chip-sm ${active ? "chip-selected" : ""}`}
                          onClick={() => toggleProvider(p.id)}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="search-footer"><span>Multi-source + your PDFs · hybrid RRF · verified citations</span><button disabled={query.trim().length < 3 || busy || connection !== "connected"} onClick={() => void handleResearch()}>{busy ? "Starting..." : "Start research"} {busy ? <LoaderCircle className="spin" size={15} /> : <Search size={15} />}</button></div>
              </div>
              {error && <div className="error-banner"><AlertCircle size={16} />{error}</div>}
            </section>

            {research && <section className="result-panel">
              <div className="result-heading"><div><span className="muted-label">RESEARCH RUN</span><h2>{research.query}</h2></div><span className={`run-status ${research.status}`}>{research.status}</span></div>
              {research.status !== "completed" && research.status !== "failed" && <><div className="progress-track"><div style={{ width: `${research.progress}%` }} /></div><div className="progress-caption">{research.stage || "Working"} <b>{research.progress}%</b></div></>}
              {research.status === "failed" && <div className="error-banner"><AlertCircle size={16} />{research.error || "Research failed"}</div>}
              {research.result && <>
                <div className="result-meta" style={{ alignItems: "center" }}>
                  <span>{research.result.papers_found} papers found</span>
                  <span>{research.result.evidence_count} evidence passages</span>
                  <span>Mode: {research.result.synthesis_mode.replace(/_/g, " ")}</span>
                  <button type="button" className="tiny-btn" disabled={loadingBench} onClick={() => void handleRunBenchmark()}>
                    {loadingBench ? <LoaderCircle className="spin" size={12} /> : <GitCompareArrows size={12} />} Compare vs ChatGPT &amp; ResearchRabbit
                  </button>
                  {(["pdf", "docx", "json"] as const).map((fmt) => (
                    <button key={fmt} type="button" className="secondary-btn" style={{ padding: "5px 9px", fontSize: 11 }} disabled={!!exportingFmt} onClick={() => void handleResultExport(fmt)}>
                      {exportingFmt === fmt ? <LoaderCircle className="spin" size={11} /> : <Download size={11} />} {fmt.toUpperCase()}
                    </button>
                  ))}
                </div>
                {exportSavedPath && (
                  <div className="success-banner" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 7 }}><CheckCircle2 size={14} /> Saved to: <code>{exportSavedPath}</code></span>
                    {isTauriRuntime() && <button type="button" className="tiny-btn" onClick={() => void openSavedFilePath(exportSavedPath)}><FolderOpen size={12} /> Open File</button>}
                  </div>
                )}
                {research.result.citation_validation && <div className={`citation-check ${research.result.citation_validation.all_references_valid ? "valid" : "invalid"}`}>
                  <ShieldCheck size={14} />
                  {research.result.citation_validation.all_references_valid
                    ? `All ${research.result.citation_validation.verified_count ?? research.result.citation_validation.references_used.length}/${research.result.citation_validation.total_cited ?? research.result.citation_validation.references_used.length} cited references verified against SQLite evidence (0 fake IDs)`
                    : "Some citation references were not found in retrieved evidence"}
                  <small>{research.result.citation_validation.validation_scope}</small>
                </div>}
                <MarkdownAnswer content={research.result.answer} sources={research.result.sources} onCiteClick={jumpToCitation} />
                <h3 className="sources-title">Traceable verified citations (click any paper or PDF to verify)</h3>
                <div className="evidence-list">{research.result.sources.map((source) => {
                  const verifyUrl = resolvePaperUrl(source);
                  const badgeLabel =
                    source.verification_type === "verified_doi" ? "Verified DOI" :
                    source.verification_type === "verified_local_pdf" ? "Verified Local PDF" :
                    source.verification_type === "verified_url" ? "Verified Paper URL" : "Indexed Record";
                  return (
                    <article
                      className={`evidence-card ${highlightedSource === source.label ? "evidence-highlighted" : ""}`}
                      id={`evidence-${source.label}`}
                      key={source.label}
                    >
                      <div className="evidence-top">
                        <div>
                          <b>[{source.label}] {source.title}</b>
                          <div style={{ marginTop: 4, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                            <span className="badge-on"><CheckCircle2 size={10} style={{ verticalAlign: "-1px", marginRight: 3 }} />{badgeLabel}</span>
                            {source.score ? <span className="pill">RRF {Number(source.score).toFixed(4)}</span> : null}
                          </div>
                        </div>
                        <div className="catalog-actions">
                          {verifyUrl && (
                            <button
                              type="button"
                              className="secondary-btn"
                              style={{ fontSize: 11, padding: "5px 9px" }}
                              onClick={() => void openExternalUrl(verifyUrl).catch((e) => setError(e instanceof Error ? e.message : "Could not open paper link"))}
                            >
                              <ExternalLink size={12} /> Open Paper
                            </button>
                          )}
                          {source.document_id && (
                            <button
                              type="button"
                              className="secondary-btn"
                              style={{ fontSize: 11, padding: "5px 9px" }}
                              onClick={() => void openLocalDocumentPdf(source.document_id!, `${source.title || "source"}.pdf`).catch((e) => setError(e instanceof Error ? e.message : "Could not open PDF"))}
                            >
                              <FileText size={12} /> View PDF
                            </button>
                          )}
                        </div>
                      </div>
                      <p>{source.content}</p>
                      <small>{source.source}{source.page_number ? ` · Page ${source.page_number}` : ""}{source.doi ? ` · DOI: ${source.doi}` : ""}</small>
                    </article>
                  );
                })}</div>
                {research.result.warnings.length > 0 && <div className="warning-list">{research.result.warnings.map((warning, i) => <p key={i}><AlertCircle size={13} />{warning}</p>)}</div>}
                {(benchmarkData || compareGroups) && <BenchmarkMatrix benchmark={benchmarkData} compareGroups={compareGroups} />}
              </>}
            </section>}

            <section className="lower-grid">
              <div className="section-card library-card"><div className="card-heading"><div><span className="muted-label">YOUR SOURCES</span><h2>Research library</h2></div><label className={`upload-button ${uploading ? "disabled" : ""}`}><input type="file" accept="application/pdf,.pdf" onChange={handleUpload} disabled={uploading} />{uploading ? <LoaderCircle className="spin" size={14} /> : <FileUp size={14} />} Add PDF</label></div>
                <p>Upload papers to extract text, run OCR on scanned pages when available, and index their passages for semantic retrieval.</p>
                <div className="source-row"><div className="source-icon openalex">O</div><div><b>OpenAlex &amp; Crossref</b><span>Scholarly metadata and abstracts</span></div><span className="source-status">Available</span></div>
                <div className="source-row"><div className="source-icon pdf">PDF</div><div><b>Local PDF library</b><span>{health?.library?.documents ?? 0} uploaded documents · {health?.library?.chunks ?? 0} chunks</span></div><span className="source-status">{health?.library?.vectors ?? 0} vectors</span></div>
                {documents.length > 0 && (
                  <div className="document-list scrollable-docs">
                    {documents.map((doc) => (
                      <div className="document-item" key={doc.id}>
                        <div>
                          <b>{doc.filename}</b>
                          <small>{doc.page_count} pages · {doc.extraction_method || "Processing"}</small>
                          {doc.error && <small className="doc-error">{doc.error}</small>}
                        </div>
                        <div className="doc-row-right">
                          <span className={`doc-status ${doc.status}`}>
                            {doc.status === "ready" ? <CheckCircle2 size={13} /> : doc.status === "queued" || doc.status === "processing" ? <LoaderCircle className="spin" size={13} /> : <AlertCircle size={13} />} {doc.status}
                          </span>
                          <button
                            type="button"
                            className="doc-action-btn"
                            title="Open PDF"
                            onClick={() => void openLocalDocumentPdf(doc.id, doc.filename).catch((e) => setError(e instanceof Error ? e.message : "Could not open PDF"))}
                          >
                            <FileText size={11} />
                          </button>
                          <button
                            type="button"
                            className="doc-action-btn danger"
                            title={`Remove ${doc.filename}`}
                            disabled={deletingDocId === doc.id}
                            onClick={() => void handleDeleteDocument(doc)}
                          >
                            {deletingDocId === doc.id ? <LoaderCircle className="spin" size={11} /> : <Trash2 size={11} />}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {documents.length > 0 && (
                  <button type="button" className="text-link-btn" onClick={() => setActiveTab("library")}>
                    View full library &amp; {health?.library?.papers ?? 0} papers →
                  </button>
                )}
              </div>
              <div className="section-card activity-card"><span className="muted-label">ENGINE STATUS</span><h2>Research pipeline</h2><ul className="capability-list">
                <li><span className={capabilities?.openalex ? "cap-on" : "cap-off"} /><div><b>OpenAlex &amp; Crossref search</b><small>External scholarly discovery</small></div></li>
                <li><span className={capabilities?.local_embeddings_configured ? "cap-on" : "cap-off"} /><div><b>Local embeddings</b><small>FastEmbed · all-MiniLM-L6-v2 CPU</small></div></li>
                <li><span className={capabilities?.faiss_available ? "cap-on" : "cap-off"} /><div><b>FAISS + SQLite FTS5 hybrid</b><small>{capabilities?.faiss_available ? "Active (RRF rank fusion)" : "NumPy + FTS5 active"}</small></div></li>
                <li><span className={capabilities?.cloud_llm_configured ? "cap-on" : "cap-off"} /><div><b>LLM synthesis (OpenAI / Ollama)</b><small>{capabilities?.cloud_llm_configured ? "Configured" : "Add key in API Keys for prose synthesis"}</small></div></li>
                <li><span className={capabilities?.scopus_configured ? "cap-on" : "cap-off"} /><div><b>Elsevier Scopus</b><small>{capabilities?.scopus_configured ? "Configured" : "Optional · add key in API Keys"}</small></div></li>
                <li><span className={capabilities?.ocr_configured ? "cap-on" : "cap-off"} /><div><b>Tesseract OCR</b><small>{capabilities?.ocr_configured ? "Executable path configured" : "Optional · set in API Keys for scans"}</small></div></li>
              </ul>
              </div>
            </section>
            <ResearchTools />
          </>
        )}

        {activeTab === "library" && (
          <LibraryView
            documents={documents}
            health={health}
            uploading={uploading}
            deletingDocId={deletingDocId}
            onUpload={handleUpload}
            onDeleteDocument={handleDeleteDocument}
            onRefresh={refresh}
            onAskQuestion={(q) => void runResearchQuery(q)}
          />
        )}

        {activeTab === "collections" && (
          <CollectionsView
            documents={documents}
            deletingDocId={deletingDocId}
            onDeleteDocument={handleDeleteDocument}
            onLibraryChanged={refresh}
            onOpenSettings={() => setActiveTab("settings")}
          />
        )}

        {activeTab === "history" && (
          <HistoryView
            onOpenResearch={(run) => {
              setQuery(run.query);
              setResearch(run);
              setBenchmarkData(null);
              setCompareGroups(null);
              setActiveTab("research");
            }}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView health={health} theme={theme} onChangeTheme={handleChangeTheme} onRefreshHealth={refresh} />
        )}

        <footer>TVS RiDE Research Assistant <span>·</span> Local-first research workspace</footer>
      </main>
    </div>
  );
}
