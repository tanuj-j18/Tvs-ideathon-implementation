import { useCallback, useEffect, useState } from "react";
import type { ChangeEvent } from "react";
import {
  Activity, BookOpen, FileSearch, FolderOpen, KeyRound, Search, Settings2, ShieldCheck,
  FileUp, LoaderCircle, ExternalLink, RefreshCw, AlertCircle, CheckCircle2,
} from "lucide-react";
import ResearchTools from "./components/ResearchTools";
import LibraryView from "./components/LibraryView";
import CollectionsView from "./components/CollectionsView";
import HistoryView from "./components/HistoryView";
import SettingsView from "./components/SettingsView";
import MarkdownAnswer from "./components/MarkdownAnswer";
import {
  checkBackendHealth, createResearch, getResearch, listDocuments, uploadPdf,
  type DocumentItem, type HealthResponse, type ResearchStatus,
} from "./services/api";

type ConnectionState = "checking" | "connected" | "offline";
type ActiveTab = "research" | "library" | "collections" | "history" | "settings";

const TAB_LABELS: Record<ActiveTab, string> = {
  research: "Research",
  library: "My Library",
  collections: "Collections",
  history: "Research History",
  settings: "Settings",
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("research");
  const [connection, setConnection] = useState<ConnectionState>("checking");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [query, setQuery] = useState("");
  const [research, setResearch] = useState<ResearchStatus | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const tryRefresh = useCallback(async (): Promise<boolean> => {
    try {
      const [healthResult, documentResult] = await Promise.all([checkBackendHealth(), listDocuments()]);
      setHealth(healthResult); setDocuments(documentResult.documents); setConnection("connected");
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

  async function runResearchQuery(text: string) {
    const clean = text.trim();
    if (clean.length < 3 || busy) return;
    setActiveTab("research");
    setQuery(clean);
    setBusy(true); setError(""); setResearch(null);
    try {
      const created = await createResearch(clean);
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

  useEffect(() => { if (research?.status === "completed") void refresh(); }, [research?.status, refresh]);

  const capabilities = health?.capabilities;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">R</div><div><strong>RiDE</strong><span>Research Assistant</span></div></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav>
          <button
            type="button"
            className={`nav-item ${activeTab === "research" ? "active" : ""}`}
            onClick={() => setActiveTab("research")}
          >
            <Search size={17} /> Research
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === "library" ? "active" : ""}`}
            onClick={() => setActiveTab("library")}
          >
            <BookOpen size={17} /> My Library
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === "collections" ? "active" : ""}`}
            onClick={() => setActiveTab("collections")}
          >
            <FolderOpen size={17} /> Collections
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === "history" ? "active" : ""}`}
            onClick={() => setActiveTab("history")}
          >
            <FileSearch size={17} /> Research History
          </button>
        </nav>
        <div className="sidebar-bottom">
          <button
            type="button"
            className={`nav-item ${activeTab === "settings" ? "active" : ""}`}
            onClick={() => setActiveTab("settings")}
          >
            <Settings2 size={17} /> Settings
          </button>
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
            <button type="button" className="topbar-key-btn" onClick={() => setActiveTab("settings")}>
              <KeyRound size={13} /> API Keys
            </button>
            <div className={`connection ${connection}`}>
              <span className="dot" />
              {connection === "checking" ? "Checking backend" : connection === "connected" ? "Local service connected" : "Backend offline"}
              <button className="icon-button" title="Refresh status" onClick={() => void refresh()}><RefreshCw size={13} /></button>
            </div>
          </div>
        </header>

        {activeTab === "research" && (
          <>
            <section className="hero">
              <div className="eyebrow"><Activity size={14} /> EVIDENCE-BASED RESEARCH</div>
              <h1>Turn research questions<br />into <em>clear insights.</em></h1>
              <p>Search OpenAlex and your indexed PDFs, retrieve relevant passages with semantic search, and generate answers grounded in traceable sources.</p>
              <div className="search-panel">
                <label htmlFor="research-query">What are you researching today?</label>
                <textarea id="research-query" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="e.g. Compare recent approaches to battery thermal management in electric two-wheelers..." />
                <div className="search-footer"><span>OpenAlex + your PDFs · evidence retrieval · citations</span><button disabled={query.trim().length < 3 || busy || connection !== "connected"} onClick={() => void handleResearch()}>{busy ? "Starting..." : "Start research"} {busy ? <LoaderCircle className="spin" size={15} /> : <Search size={15} />}</button></div>
              </div>
              {error && <div className="error-banner"><AlertCircle size={16} />{error}</div>}
            </section>

            {research && <section className="result-panel">
              <div className="result-heading"><div><span className="muted-label">RESEARCH RUN</span><h2>{research.query}</h2></div><span className={`run-status ${research.status}`}>{research.status}</span></div>
              {research.status !== "completed" && research.status !== "failed" && <><div className="progress-track"><div style={{ width: `${research.progress}%` }} /></div><div className="progress-caption">{research.stage || "Working"} <b>{research.progress}%</b></div></>}
              {research.status === "failed" && <div className="error-banner"><AlertCircle size={16} />{research.error || "Research failed"}</div>}
              {research.result && <>
                <div className="result-meta"><span>{research.result.papers_found} papers found</span><span>{research.result.evidence_count} evidence passages</span><span>Mode: {research.result.synthesis_mode.replace(/_/g, " ")}</span></div>
                {research.result.citation_validation && <div className={`citation-check ${research.result.citation_validation.all_references_valid ? "valid" : "invalid"}`}>
                  <ShieldCheck size={14} />{research.result.citation_validation.all_references_valid ? "Citation reference IDs verified" : "Some citation references need review"}
                  <small>{research.result.citation_validation.validation_scope}</small>
                </div>}
                <MarkdownAnswer content={research.result.answer} />
                <h3 className="sources-title">Traceable evidence</h3>
                <div className="evidence-list">{research.result.sources.map((source) => <article className="evidence-card" key={source.label}>
                  <div className="evidence-top"><b>[{source.label}] {source.title}</b>{source.url && <a href={source.url} target="_blank" rel="noreferrer" title="Open paper"><ExternalLink size={14} /></a>}</div>
                  <p>{source.content}</p><small>{source.source}{source.page_number ? ` · Page ${source.page_number}` : ""}{source.doi ? ` · DOI: ${source.doi}` : ""}</small>
                </article>)}</div>
                {research.result.warnings.length > 0 && <div className="warning-list">{research.result.warnings.map((warning, i) => <p key={i}><AlertCircle size={13} />{warning}</p>)}</div>}
              </>}
            </section>}

            <section className="lower-grid">
              <div className="section-card library-card"><div className="card-heading"><div><span className="muted-label">YOUR SOURCES</span><h2>Research library</h2></div><label className={`upload-button ${uploading ? "disabled" : ""}`}><input type="file" accept="application/pdf,.pdf" onChange={handleUpload} disabled={uploading} />{uploading ? <LoaderCircle className="spin" size={14} /> : <FileUp size={14} />} Add PDF</label></div>
                <p>Upload papers to extract text, run OCR on scanned pages when available, and index their passages for semantic retrieval.</p>
                <div className="source-row"><div className="source-icon openalex">O</div><div><b>OpenAlex</b><span>Scholarly metadata and abstracts</span></div><span className="source-status">Available</span></div>
                <div className="source-row"><div className="source-icon pdf">PDF</div><div><b>Local PDF library</b><span>{health?.library?.documents ?? 0} uploaded documents · {health?.library?.chunks ?? 0} chunks</span></div><span className="source-status">{health?.library?.vectors ?? 0} vectors</span></div>
                {documents.length > 0 && <div className="document-list">{documents.slice(0, 5).map((doc) => <div className="document-item" key={doc.id}><div><b>{doc.filename}</b><small>{doc.page_count} pages · {doc.extraction_method || "Processing"}</small>{doc.error && <small className="doc-error">{doc.error}</small>}</div><span className={`doc-status ${doc.status}`}>{doc.status === "ready" ? <CheckCircle2 size={13} /> : doc.status === "queued" || doc.status === "processing" ? <LoaderCircle className="spin" size={13} /> : <AlertCircle size={13} />} {doc.status}</span></div>)}</div>}
                {documents.length > 0 && (
                  <button type="button" className="text-link-btn" onClick={() => setActiveTab("library")}>
                    View full library &amp; {health?.library?.papers ?? 0} papers →
                  </button>
                )}
              </div>
              <div className="section-card activity-card"><span className="muted-label">ENGINE STATUS</span><h2>Research pipeline</h2><ul className="capability-list">
                <li><span className={capabilities?.openalex ? "cap-on" : "cap-off"} /><div><b>OpenAlex search</b><small>External scholarly discovery</small></div></li>
                <li><span className={capabilities?.local_embeddings_configured ? "cap-on" : "cap-off"} /><div><b>Local embeddings</b><small>FastEmbed · first run downloads model</small></div></li>
                <li><span className={capabilities?.cloud_embeddings_configured ? "cap-on" : "cap-off"} /><div><b>Cloud embeddings</b><small>{capabilities?.cloud_embeddings_configured ? "Configured" : "Optional · add OPENAI_API_KEY"}</small></div></li>
                <li><span className={capabilities?.faiss_available ? "cap-on" : "cap-off"} /><div><b>FAISS vector search</b><small>{capabilities?.faiss_available ? "Installed and available" : "NumPy fallback until FAISS is installed"}</small></div></li>
                <li><span className={capabilities?.cloud_llm_configured ? "cap-on" : "cap-off"} /><div><b>Cloud LLM synthesis</b><small>{capabilities?.cloud_llm_configured ? "Configured" : "Add OPENAI_API_KEY to enable"}</small></div></li>
                <li><span className={capabilities?.ocr_configured ? "cap-on" : "cap-off"} /><div><b>Tesseract OCR</b><small>{capabilities?.ocr_configured ? "Executable path configured" : "Optional · configure TESSERACT_CMD"}</small></div></li>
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
            onUpload={handleUpload}
            onRefresh={refresh}
            onAskQuestion={(q) => void runResearchQuery(q)}
          />
        )}

        {activeTab === "collections" && (
          <CollectionsView onLibraryChanged={refresh} onOpenSettings={() => setActiveTab("settings")} />
        )}

        {activeTab === "history" && (
          <HistoryView
            onOpenResearch={(run) => {
              setQuery(run.query);
              setResearch(run);
              setActiveTab("research");
            }}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView health={health} onRefreshHealth={refresh} />
        )}

        <footer>TVS RiDE Research Assistant <span>·</span> Local-first research workspace</footer>
      </main>
    </div>
  );
}
