import { useEffect, useState } from "react";
import { RefreshCw, Search, GitCompareArrows, Lightbulb, Download, Library, AlertCircle, LoaderCircle } from "lucide-react";
import { downloadReport, getApiConfig } from "../services/api";

type HistoryItem = { id: string; query: string; status: string; created_at: string };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const { baseUrl, token } = await getApiConfig();
  const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${baseUrl}${path}`, { ...init, headers: { Accept: "application/json", ...authHeaders, ...(init?.headers ?? {}) } });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try { const body = await response.json(); message = body.detail ?? message; } catch { /* ignore */ }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

export default function ResearchTools() {
  const [sourceQuery, setSourceQuery] = useState("");
  const [intelQuery, setIntelQuery] = useState("");
  const [provider, setProvider] = useState("openalex,crossref,semantic_scholar");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [output, setOutput] = useState<unknown>(null);
  const [busy, setBusy] = useState("");
  const [downloading, setDownloading] = useState("");
  const [error, setError] = useState("");
  const [researchId, setResearchId] = useState("");

  async function run(key: string, task: () => Promise<unknown>) {
    setBusy(key); setError(""); setOutput(null);
    try { setOutput(await task()); }
    catch (e) { setError(e instanceof Error ? e.message : "Request failed"); }
    finally { setBusy(""); }
  }
  async function loadHistory() {
    await run("history", async () => {
      const data = await api<{ items: HistoryItem[] }>("/history"); setHistory(data.items); return data;
    });
  }
  async function handleExport(format: "pdf" | "docx" | "json") {
    if (!researchId || downloading) return;
    setDownloading(format);
    setError("");
    try {
      await downloadReport(researchId, format);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Could not export ${format.toUpperCase()}`);
    } finally {
      setDownloading("");
    }
  }
  useEffect(() => { void api<{ items: HistoryItem[] }>("/history").then((d) => setHistory(d.items)).catch(() => undefined); }, []);

  return <section className="section-card" style={{ marginTop: 22 }}>
    <span className="muted-label">MILESTONES 3–6</span><h2>Research tools</h2>
    <p>Connect Zotero, discover across OpenAlex, Crossref, Semantic Scholar & Scopus, inspect cross-paper evidence and export completed research runs.</p>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))", gap: 14 }}>
      <div className="tool-panel">
        <h3><Library size={16} /> Zotero library</h3>
        <p>Sync metadata first, then queue available PDF attachments for ingestion.</p>
        <button disabled={!!busy} onClick={() => void run("zotero", () => api("/integrations/zotero/sync?library=local&limit=1000", { method: "POST" }))}>Sync desktop library</button>
        <button disabled={!!busy} onClick={() => void run("attachments", () => api("/integrations/zotero/sync-attachments?library=local&limit=1000", { method: "POST" }))}>Sync PDF attachments</button>
      </div>
      <div className="tool-panel">
        <h3><Search size={16} /> Multi-source discovery</h3>
        <input value={sourceQuery} onChange={(e) => setSourceQuery(e.target.value)} placeholder="Search scholarly literature" />
        <select value={provider} onChange={(e) => setProvider(e.target.value)}>
          <option value="openalex,crossref,semantic_scholar">OpenAlex + Crossref + Semantic Scholar</option>
          <option value="openalex,crossref,semantic_scholar,scopus">Include Scopus (Scopus key required)</option>
          <option value="scopus">Scopus only (Scopus key required)</option>
        </select>
        <button disabled={!!busy || sourceQuery.trim().length < 3} onClick={() => void run("sources", () => api("/sources/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: sourceQuery, providers: provider.split(","), limit: 10 }) }))}>Search sources</button>
      </div>
      <div className="tool-panel">
        <h3><GitCompareArrows size={16} /> Compare evidence</h3>
        <input value={intelQuery} onChange={(e) => setIntelQuery(e.target.value)} placeholder="Question or topic to compare" />
        <button disabled={!!busy || intelQuery.trim().length < 3} onClick={() => void run("compare", () => api(`/intelligence/compare?query=${encodeURIComponent(intelQuery)}&limit=8`, { method: "POST" }))}>Group evidence by paper</button>
        <button disabled={!!busy || intelQuery.trim().length < 3} onClick={() => void run("gaps", () => api(`/intelligence/gaps?query=${encodeURIComponent(intelQuery)}&limit=12`, { method: "POST" }))}><Lightbulb size={14} /> Find gap candidates</button>
      </div>
      <div className="tool-panel">
        <h3><RefreshCw size={16} /> Research history & export</h3>
        <select value={researchId} onChange={(e) => setResearchId(e.target.value)}>
          <option value="">Select a completed research run</option>
          {history.filter((item) => item.status === "completed").map((item) => <option key={item.id} value={item.id}>{item.query.slice(0, 75)} · {item.status}</option>)}
        </select>
        <button disabled={!!busy} onClick={() => void loadHistory()}>Refresh history</button>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(["pdf", "docx", "json"] as const).map((format) => (
            <button key={format} disabled={!researchId || !!downloading} onClick={() => void handleExport(format)}>
              {downloading === format ? <LoaderCircle className="spin" size={13} /> : <Download size={13} />} {format.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
    </div>
    {busy && <p className="tool-status">Working: {busy}…</p>}
    {error && <p className="tool-error"><AlertCircle size={14} />{error}</p>}
    {Boolean(output) && <pre className="tool-output">{JSON.stringify(output, null, 2)}</pre>}
    <div className="tool-history"><b>Recent research runs</b>{history.slice(0, 5).map((item) => <button className="history-row" key={item.id} onClick={() => setResearchId(item.id)}><span>{item.query}</span><small>{item.status}</small></button>)}</div>
    <small className="tool-disclaimer">Add optional Scopus, Zotero Web, or OpenAI keys anytime in the Settings ➔ API Keys page. Gap candidates are heuristic evidence signals and require expert validation.</small>
  </section>;
}
