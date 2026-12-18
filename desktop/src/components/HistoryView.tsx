import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle, ArrowUpRight, CheckCircle2, Clock, Download,
  FileSearch, FolderOpen, LoaderCircle, RefreshCw, Search,
} from "lucide-react";
import {
  downloadReport, getResearch, listHistory, openSavedFilePath, isTauriRuntime,
  type HistoryItem, type ResearchStatus,
} from "../services/api";

type HistoryViewProps = {
  onOpenResearch: (run: ResearchStatus) => void;
};

export default function HistoryView({ onOpenResearch }: HistoryViewProps) {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [openingId, setOpeningId] = useState("");
  const [exportingKey, setExportingKey] = useState("");
  const [savedPath, setSavedPath] = useState("");
  const [error, setError] = useState("");

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await listHistory(100);
      setItems(res.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load research history");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  async function handleOpen(id: string) {
    setOpeningId(id);
    setError("");
    try {
      const full = await getResearch(id);
      onOpenResearch(full);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load saved research session");
    } finally {
      setOpeningId("");
    }
  }

  async function handleExport(id: string, fmt: "pdf" | "docx" | "json") {
    const key = `${id}-${fmt}`;
    setExportingKey(key);
    setError("");
    setSavedPath("");
    try {
      const resultPath = await downloadReport(id, fmt);
      setSavedPath(resultPath);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExportingKey("");
    }
  }

  const visible = items.filter((it) =>
    !filter.trim() || it.query.toLowerCase().includes(filter.trim().toLowerCase()),
  );

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <span className="muted-label">MILESTONE 6 · AUDITABLE SESSIONS</span>
          <h1>Research History</h1>
          <p>Re-open any completed research run to inspect clickable `[S1..S8]` citations or download formatted PDF, DOCX, and JSON reports into your Downloads folder.</p>
        </div>
        <div className="page-actions">
          <button className="secondary-btn" onClick={() => void fetchHistory()} disabled={loading}>
            {loading ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />} Refresh
          </button>
        </div>
      </div>

      {error && <div className="error-banner"><AlertCircle size={16} />{error}</div>}
      {savedPath && (
        <div className="success-banner" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <CheckCircle2 size={15} />
            Report saved to: <code>{savedPath}</code>
          </span>
          {isTauriRuntime() && (
            <button type="button" className="tiny-btn" onClick={() => void openSavedFilePath(savedPath)}>
              <FolderOpen size={12} /> Open File
            </button>
          )}
        </div>
      )}

      <section className="section-card">
        <div className="card-heading" style={{ gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
          <div>
            <span className="muted-label">SAVED RUNS ({visible.length})</span>
            <h2>Past Research Queries</h2>
          </div>
          <div className="inline-search-row" style={{ minWidth: 280 }}>
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter history by query..."
            />
            <span className="pill"><Search size={12} /> {visible.length}</span>
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="empty-state">No research history matches yet. Start a query from the Research tab!</p>
        ) : (
          <div className="catalog-list">
            {visible.map((item) => (
              <article className="catalog-card" key={item.id}>
                <div className="catalog-top">
                  <div className="catalog-title">
                    <FileSearch size={14} style={{ flexShrink: 0, marginTop: 2, color: "#5f784b" }} />
                    <b>{item.query}</b>
                  </div>
                  <span className={`run-status ${item.status}`}>
                    {item.status === "completed" ? <CheckCircle2 size={12} /> :
                     item.status === "failed" ? <AlertCircle size={12} /> :
                     <Clock size={12} />} {item.status}
                  </span>
                </div>

                <small className="catalog-meta">
                  ID: {item.id.slice(0, 8)} · Created: {item.created_at} · Stage: {item.stage || "Done"} ({item.progress}%)
                </small>
                {item.error && <small className="doc-error" style={{ display: "block", marginTop: 4 }}>{item.error}</small>}

                <div className="catalog-footer">
                  <div className="catalog-actions">
                    <button
                      className="primary-btn"
                      disabled={openingId === item.id}
                      onClick={() => void handleOpen(item.id)}
                    >
                      {openingId === item.id ? <LoaderCircle className="spin" size={13} /> : <ArrowUpRight size={13} />} Open Result
                    </button>
                  </div>

                  {item.status === "completed" && (
                    <div className="catalog-actions">
                      {(["pdf", "docx", "json"] as const).map((fmt) => {
                        const key = `${item.id}-${fmt}`;
                        return (
                          <button
                            key={fmt}
                            className="secondary-btn"
                            disabled={!!exportingKey}
                            onClick={() => void handleExport(item.id, fmt)}
                          >
                            {exportingKey === key ? <LoaderCircle className="spin" size={12} /> : <Download size={12} />} {fmt.toUpperCase()}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
