import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle, CheckCircle2, Cpu, LoaderCircle, RefreshCw, Save, ShieldCheck,
} from "lucide-react";
import {
  getSettings, patchSettings,
  type HealthResponse, type SourceConfig, listSources,
} from "../services/api";

type SettingsViewProps = {
  health: HealthResponse | null;
  onRefreshHealth: () => Promise<void>;
};

const ALL_SOURCES = ["openalex", "crossref", "semantic_scholar", "scopus", "web"];

export default function SettingsView({ health, onRefreshHealth }: SettingsViewProps) {
  const [topK, setTopK] = useState(8);
  const [defaultSources, setDefaultSources] = useState<string[]>(["openalex", "crossref", "semantic_scholar"]);
  const [privacyCloudEnabled, setPrivacyCloudEnabled] = useState(false);
  const [exportFormat, setExportFormat] = useState<"pdf" | "docx" | "json">("pdf");
  const [sourceConfigs, setSourceConfigs] = useState<SourceConfig[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [error, setError] = useState("");

  const loadSettings = useCallback(async () => {
    try {
      const [sRes, srcRes] = await Promise.all([getSettings(), listSources()]);
      setSourceConfigs(srcRes.sources);
      for (const row of sRes.settings) {
        try {
          const val = JSON.parse(row.value);
          if (row.key === "default_top_k" && typeof val === "number") setTopK(val);
          if (row.key === "default_sources" && Array.isArray(val)) setDefaultSources(val);
          if (row.key === "privacy_cloud_enabled") setPrivacyCloudEnabled(Boolean(val));
          if (row.key === "last_export_format" && (val === "pdf" || val === "docx" || val === "json")) setExportFormat(val);
        } catch {
          // ignore malformed setting
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load workspace settings");
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  async function handleSave() {
    setSaving(true);
    setSavedMsg("");
    setError("");
    try {
      await patchSettings({
        default_top_k: Math.max(2, Math.min(20, Number(topK) || 8)),
        default_sources: defaultSources,
        privacy_cloud_enabled: privacyCloudEnabled,
        last_export_format: exportFormat,
      });
      setSavedMsg("Settings saved to local SQLite database.");
      await loadSettings();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  function toggleSource(id: string) {
    setDefaultSources((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  const caps = health?.capabilities;

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <span className="muted-label">MILESTONE 6 · WORKSPACE PREFERENCES</span>
          <h1>Settings & Capabilities</h1>
          <p>
            Configure allowlisted local preferences stored in SQLite. API keys stay strictly inside <code>backend/.env</code> and are never exposed via HTTP settings.
          </p>
        </div>
        <div className="page-actions">
          <button className="secondary-btn" onClick={() => { void onRefreshHealth(); void loadSettings(); }}>
            <RefreshCw size={14} /> Refresh Diagnostics
          </button>
        </div>
      </div>

      {error && <div className="error-banner"><AlertCircle size={16} />{error}</div>}
      {savedMsg && <div className="success-banner"><CheckCircle2 size={15} />{savedMsg}</div>}

      <div className="view-grid-two">
        <section className="section-card">
          <div className="card-heading">
            <div>
              <span className="muted-label">SQLITE APP_SETTINGS</span>
              <h2>Research & Export Preferences</h2>
            </div>
            <ShieldCheck size={18} color="#5f784b" />
          </div>

          <div className="settings-form">
            <label className="field-group">
              <b>Default Retrieval Top-K Evidence Chunks (2–20)</b>
              <input
                type="number"
                min={2}
                max={20}
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
              />
              <small>Controls how many top `[S1..Sk]` passages are selected per query.</small>
            </label>

            <div className="field-group">
              <b>Preferred Discovery Sources</b>
              <div className="provider-chips" style={{ marginTop: 6 }}>
                {ALL_SOURCES.map((src) => {
                  const active = defaultSources.includes(src);
                  return (
                    <button
                      type="button"
                      key={src}
                      className={`chip ${active ? "chip-selected" : ""}`}
                      onClick={() => toggleSource(src)}
                    >
                      {src.replace("_", " ")}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="field-group">
              <b>Default Report Export Format</b>
              <select value={exportFormat} onChange={(e) => setExportFormat(e.target.value as "pdf" | "docx" | "json")}>
                <option value="pdf">PDF Report (ReportLab)</option>
                <option value="docx">Microsoft Word (.docx)</option>
                <option value="json">Structured JSON</option>
              </select>
            </label>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={privacyCloudEnabled}
                onChange={(e) => setPrivacyCloudEnabled(e.target.checked)}
              />
              <span>
                <b>Allow optional cloud LLM/embedding calls when API keys are set</b>
                <small style={{ display: "block", color: "#738078" }}>
                  When unchecked or without keys, the system remains in local Extractive Fallback mode.
                </small>
              </span>
            </label>

            <button className="primary-btn" onClick={() => void handleSave()} disabled={saving}>
              {saving ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />} Save Preferences
            </button>
          </div>
        </section>

        <section className="section-card">
          <div className="card-heading">
            <div>
              <span className="muted-label">RUNTIME DIAGNOSTICS</span>
              <h2>Engine & Credential Status</h2>
            </div>
            <Cpu size={18} color="#5f784b" />
          </div>
          <p>Live status reported by the local FastAPI service on <code>127.0.0.1:8765</code>.</p>

          <ul className="capability-list">
            <li><span className={caps?.local_embeddings_configured ? "cap-on" : "cap-off"} /><div><b>FastEmbed Local CPU Embeddings</b><small>all-MiniLM-L6-v2 (384-dim ONNX) — {caps?.local_embeddings_configured ? "Active" : "Unavailable"}</small></div></li>
            <li><span className={caps?.faiss_available ? "cap-on" : "cap-off"} /><div><b>FAISS Vector Engine</b><small>{caps?.faiss_available ? "Installed (IndexFlatIP)" : "NumPy fallback active"}</small></div></li>
            <li><span className={caps?.fts5_available ? "cap-on" : "cap-off"} /><div><b>SQLite FTS5 BM25 Keyword Index</b><small>{caps?.fts5_available ? "Enabled with auto-sync triggers" : "Unavailable"}</small></div></li>
            <li><span className={caps?.cloud_llm_configured ? "cap-on" : "cap-off"} /><div><b>LLM Prose Synthesis (OPENAI_API_KEY)</b><small>{caps?.cloud_llm_configured ? "Configured" : "Not set — Extractive Fallback active (100% free & offline)"}</small></div></li>
            <li><span className={caps?.ocr_configured ? "cap-on" : "cap-off"} /><div><b>Tesseract OCR (TESSERACT_CMD)</b><small>{caps?.ocr_configured ? "Configured for scanned PDFs" : "Optional — install Tesseract-OCR Windows .exe for scanned scans"}</small></div></li>
            <li><span className={caps?.zotero_web_configured ? "cap-on" : "cap-off"} /><div><b>Zotero Web API (ZOTERO_API_KEY)</b><small>{caps?.zotero_web_configured ? "Configured" : "Not set — use Zotero Desktop Local API (:23119) or add key"}</small></div></li>
            <li><span className={caps?.scopus_configured ? "cap-on" : "cap-off"} /><div><b>Elsevier Scopus (SCOPUS_API_KEY)</b><small>{caps?.scopus_configured ? "Configured" : "Entitlement/API key required in backend/.env"}</small></div></li>
            <li><span className={caps?.web_search_configured ? "cap-on" : "cap-off"} /><div><b>Commercial Web Search (WEB_SEARCH_API_KEY)</b><small>{caps?.web_search_configured ? "Configured" : "Optional — set endpoint & key in backend/.env"}</small></div></li>
          </ul>

          {sourceConfigs.length > 0 && (
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid #edf0eb" }}>
              <small style={{ color: "#738078" }}>
                Active providers: {sourceConfigs.filter((s) => s.configured).map((s) => s.id).join(", ")}
              </small>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
