import { useEffect, useState } from "react";
import {
  AlertCircle, CheckCircle2, Download, ExternalLink, FolderOpen, GitCompareArrows,
  Library, Lightbulb, LoaderCircle, RefreshCw, Search, Sparkles,
} from "lucide-react";
import BenchmarkMatrix from "./BenchmarkMatrix";
import {
  benchmarkTools, compareEvidence, downloadReport, findGapCandidates, isTauriRuntime,
  listHistory, openExternalUrl, openSavedFilePath, resolvePaperUrl, searchSources, syncZotero, syncZoteroAttachments,
  type BenchmarkResponse, type ComparePaperGroup, type HistoryItem, type PaperItem,
} from "../services/api";

export default function ResearchTools() {
  const [sourceQuery, setSourceQuery] = useState("");
  const [intelQuery, setIntelQuery] = useState("");
  const [provider, setProvider] = useState("openalex,crossref,semantic_scholar");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [busy, setBusy] = useState("");
  const [downloading, setDownloading] = useState("");
  const [savedPath, setSavedPath] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");
  const [researchId, setResearchId] = useState("");

  // Structured visual results instead of opaque raw JSON blobs
  const [multiResults, setMultiResults] = useState<{
    result_count: number;
    unique_papers_saved: number;
    matched_or_updated: number;
    warnings: string[];
    results: PaperItem[];
  } | null>(null);
  const [compareGroups, setCompareGroups] = useState<ComparePaperGroup[] | null>(null);
  const [benchmarkData, setBenchmarkData] = useState<BenchmarkResponse | null>(null);
  const [gapResults, setGapResults] = useState<{
    candidate_count: number;
    candidates: Array<{ source: string; page?: number | null; evidence_snippets: string[]; candidate_type: string }>;
    warnings: string[];
  } | null>(null);

  useEffect(() => {
    void listHistory(50).then((d) => setHistory(d.items)).catch(() => undefined);
  }, []);

  async function handleZotero(attachments: boolean) {
    setBusy(attachments ? "attachments" : "zotero");
    setError("");
    setStatusMsg("");
    try {
      const res = attachments
        ? await syncZoteroAttachments("local", 1000)
        : await syncZotero("local", 1000);
      if (attachments) {
        const q = Number(res.pdfs_queued ?? 0);
        const s = Number(res.skipped ?? 0);
        const f = Number(res.failed ?? 0);
        setStatusMsg(`Zotero Desktop PDF sync: ${q} queued for indexing, ${s} skipped/existing, ${f} failed.`);
      } else {
        const proc = Number(res.papers_processed ?? 0);
        const ins = Number(res.inserted ?? 0);
        setStatusMsg(`Zotero Desktop sync: ${proc} papers processed (${ins} new added).`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Zotero sync failed");
    } finally {
      setBusy("");
    }
  }

  async function handleMultiSearch() {
    if (sourceQuery.trim().length < 3) {
      setError("Please enter at least 3 characters to search scholarly sources.");
      return;
    }
    setBusy("sources");
    setError("");
    setStatusMsg("");
    setMultiResults(null);
    try {
      const res = await searchSources(sourceQuery.trim(), provider.split(","), 10);
      setMultiResults(res);
      setStatusMsg(`Fetched ${res.result_count} records (${res.unique_papers_saved} new saved, ${res.matched_or_updated} deduplicated).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Multi-source search failed");
    } finally {
      setBusy("");
    }
  }

  async function handleCompare() {
    if (intelQuery.trim().length < 3) {
      setError("Enter a topic (at least 3 characters) to compare evidence across papers.");
      return;
    }
    setBusy("compare");
    setError("");
    setGapResults(null);
    try {
      const [cmp, bench] = await Promise.all([
        compareEvidence(intelQuery.trim(), 8),
        benchmarkTools({ query: intelQuery.trim() }),
      ]);
      setCompareGroups(cmp.papers);
      setBenchmarkData(bench);
      setStatusMsg(`Grouped evidence across ${cmp.papers.length} papers and generated tool comparison.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Compare failed");
    } finally {
      setBusy("");
    }
  }

  async function handleGaps() {
    if (intelQuery.trim().length < 3) {
      setError("Enter a topic (at least 3 characters) to find gap candidates.");
      return;
    }
    setBusy("gaps");
    setError("");
    setCompareGroups(null);
    setBenchmarkData(null);
    try {
      const res = await findGapCandidates(intelQuery.trim(), 12);
      setGapResults(res);
      setStatusMsg(`Extracted ${res.candidate_count} limitation / future-work candidate signal(s).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gap discovery failed");
    } finally {
      setBusy("");
    }
  }

  async function handleExport(format: "pdf" | "docx" | "json") {
    if (!researchId || downloading) return;
    setDownloading(format);
    setError("");
    setSavedPath("");
    try {
      const path = await downloadReport(researchId, format);
      setSavedPath(path);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Could not export ${format.toUpperCase()}`);
    } finally {
      setDownloading("");
    }
  }

  async function loadHistoryNow() {
    setBusy("history");
    setError("");
    try {
      const data = await listHistory(50);
      setHistory(data.items);
      setStatusMsg(`Loaded ${data.items.length} research run(s).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to refresh history");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="section-card" style={{ marginTop: 22 }}>
      <span className="muted-label">MILESTONES 3–6</span>
      <h2>Research tools</h2>
      <p>Connect Zotero, run multi-source scholarly discovery, compare evidence against ChatGPT &amp; ResearchRabbit, and export reports to Downloads.</p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))", gap: 14 }}>
        <div className="tool-panel">
          <h3><Library size={16} /> Zotero library</h3>
          <p>Sync metadata first, then queue available PDF attachments for ingestion.</p>
          <button disabled={!!busy} onClick={() => void handleZotero(false)}>
            {busy === "zotero" ? <LoaderCircle className="spin" size={13} /> : null} Sync desktop library
          </button>
          <button disabled={!!busy} onClick={() => void handleZotero(true)}>
            {busy === "attachments" ? <LoaderCircle className="spin" size={13} /> : null} Sync PDF attachments
          </button>
        </div>

        <div className="tool-panel">
          <h3><Search size={16} /> Multi-source discovery</h3>
          <input
            value={sourceQuery}
            onChange={(e) => setSourceQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void handleMultiSearch(); }}
            placeholder="e.g. battery thermal cooling"
          />
          <select value={provider} onChange={(e) => setProvider(e.target.value)}>
            <option value="openalex,crossref,semantic_scholar">OpenAlex + Crossref + Semantic Scholar</option>
            <option value="openalex,crossref">OpenAlex + Crossref (Fast, no rate limits)</option>
            <option value="openalex,crossref,semantic_scholar,scopus">Include Scopus (Scopus key required)</option>
            <option value="scopus">Scopus only (Scopus key required)</option>
          </select>
          <button disabled={!!busy} onClick={() => void handleMultiSearch()}>
            {busy === "sources" ? <LoaderCircle className="spin" size={13} /> : <Search size={13} />} Search sources
          </button>
        </div>

        <div className="tool-panel">
          <h3><GitCompareArrows size={16} /> Compare &amp; benchmark</h3>
          <input
            value={intelQuery}
            onChange={(e) => setIntelQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void handleCompare(); }}
            placeholder="Topic to compare across papers"
          />
          <button disabled={!!busy} onClick={() => void handleCompare()}>
            {busy === "compare" ? <LoaderCircle className="spin" size={13} /> : <Sparkles size={13} />} Compare &amp; vs ChatGPT/Rabbit
          </button>
          <button disabled={!!busy} onClick={() => void handleGaps()}>
            {busy === "gaps" ? <LoaderCircle className="spin" size={13} /> : <Lightbulb size={14} />} Find gap candidates
          </button>
        </div>

        <div className="tool-panel">
          <h3><RefreshCw size={16} /> Research history &amp; export</h3>
          <select value={researchId} onChange={(e) => setResearchId(e.target.value)}>
            <option value="">Select a completed research run</option>
            {history.filter((item) => item.status === "completed").map((item) => (
              <option key={item.id} value={item.id}>{item.query.slice(0, 75)} · {item.status}</option>
            ))}
          </select>
          <button disabled={!!busy} onClick={() => void loadHistoryNow()}>Refresh history</button>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {(["pdf", "docx", "json"] as const).map((format) => (
              <button key={format} disabled={!researchId || !!downloading} onClick={() => void handleExport(format)}>
                {downloading === format ? <LoaderCircle className="spin" size={13} /> : <Download size={13} />} {format.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {busy && <p className="tool-status"><LoaderCircle className="spin" size={14} /> Working: {busy}…</p>}
      {statusMsg && !error && <div className="success-banner" style={{ marginTop: 12 }}><CheckCircle2 size={15} />{statusMsg}</div>}
      {savedPath && (
        <div className="success-banner" style={{ marginTop: 10, justifyContent: "space-between", flexWrap: "wrap" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <CheckCircle2 size={15} /> Saved report to: <code>{savedPath}</code>
          </span>
          {isTauriRuntime() && (
            <button type="button" className="tiny-btn" onClick={() => void openSavedFilePath(savedPath)}>
              <FolderOpen size={12} /> Open File
            </button>
          )}
        </div>
      )}
      {error && <p className="tool-error"><AlertCircle size={14} />{error}</p>}

      {multiResults && (
        <div style={{ marginTop: 14 }}>
          {multiResults.warnings.length > 0 && (
            <div className="warning-list" style={{ marginBottom: 10 }}>
              {multiResults.warnings.map((w, i) => <p key={i}><AlertCircle size={13} />{w}</p>)}
            </div>
          )}
          <div className="catalog-list">
            {multiResults.results.map((paper, idx) => {
              const link = resolvePaperUrl(paper);
              return (
                <article className="catalog-card" key={`${paper.source_name}-${paper.doi || idx}`}>
                  <div className="catalog-top">
                    <b>{paper.title}</b>
                    <div className="catalog-badges">
                      {paper.source_name && <span className="pill">{paper.source_name}</span>}
                      {paper.publication_year && <span className="pill">{paper.publication_year}</span>}
                    </div>
                  </div>
                  {paper.abstract && <p className="catalog-abstract">{paper.abstract.replace(/<[^>]+>/g, " ").slice(0, 260)}...</p>}
                  <div className="catalog-footer">
                    <span className="muted-tiny">{paper.doi ? `DOI: ${paper.doi}` : "No DOI"}</span>
                    {link && (
                      <button type="button" className="link-btn" onClick={() => void openExternalUrl(link)}>
                        <ExternalLink size={12} /> Open Paper ↗
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {(benchmarkData || compareGroups) && (
        <BenchmarkMatrix benchmark={benchmarkData} compareGroups={compareGroups} />
      )}

      {gapResults && (
        <div style={{ marginTop: 14 }}>
          <div className="catalog-list">
            {gapResults.candidates.length === 0 ? (
              <p className="empty-state">No explicit limitation/future-work signals found in retrieved passages.</p>
            ) : (
              gapResults.candidates.map((cand, idx) => (
                <article className="catalog-card" key={idx}>
                  <div className="catalog-top">
                    <b>{cand.source}</b>
                    <span className="pill">{cand.page ? `Page ${cand.page}` : "Abstract"}</span>
                  </div>
                  {cand.evidence_snippets.map((snip, si) => (
                    <p className="catalog-abstract" key={si}>• {snip}</p>
                  ))}
                </article>
              ))
            )}
          </div>
        </div>
      )}

      <div className="tool-history">
        <b>Recent research runs</b>
        {history.slice(0, 5).map((item) => (
          <button className="history-row" key={item.id} onClick={() => setResearchId(item.id)}>
            <span>{item.query}</span><small>{item.status}</small>
          </button>
        ))}
      </div>
      <small className="tool-disclaimer">Add optional Scopus, Zotero Web, or OpenAI keys anytime in Settings ➔ API Keys. Gap candidates are heuristic evidence signals and require expert validation.</small>
    </section>
  );
}
