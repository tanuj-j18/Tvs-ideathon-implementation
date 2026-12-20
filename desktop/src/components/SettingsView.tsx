import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle, CheckCircle2, Cpu, Eye, EyeOff, KeyRound,
  LoaderCircle, Moon, RefreshCw, Save, ShieldCheck, Sun, Trash2, Zap,
} from "lucide-react";
import {
  deleteCredential, getCredentials, getSettings, listSources,
  patchSettings, saveCredentials, verifyCredential,
  type CredentialItem, type HealthResponse, type SourceConfig,
} from "../services/api";

type SettingsViewProps = {
  health: HealthResponse | null;
  theme: "light" | "dark";
  onChangeTheme: (next: "light" | "dark") => void;
  onRefreshHealth: () => Promise<void>;
};

const ALL_SOURCES = ["openalex", "crossref", "semantic_scholar", "scopus"];

export default function SettingsView({ health, theme, onChangeTheme, onRefreshHealth }: SettingsViewProps) {
  const [topK, setTopK] = useState(8);
  const [defaultSources, setDefaultSources] = useState<string[]>(["openalex", "crossref", "semantic_scholar"]);
  const [privacyCloudEnabled, setPrivacyCloudEnabled] = useState(false);
  const [exportFormat, setExportFormat] = useState<"pdf" | "docx" | "json">("pdf");
  const [sourceConfigs, setSourceConfigs] = useState<SourceConfig[]>([]);
  const [credentials, setCredentials] = useState<CredentialItem[]>([]);
  const [draftKeys, setDraftKeys] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [verifyStatus, setVerifyStatus] = useState<Record<string, { ok: boolean; message: string }>>({});
  const [verifying, setVerifying] = useState("");
  const [savingKeys, setSavingKeys] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [sRes, srcRes, credRes] = await Promise.all([getSettings(), listSources(), getCredentials()]);
      setSourceConfigs(srcRes.sources);
      setCredentials(credRes.credentials);
      for (const row of sRes.settings) {
        try {
          const val = JSON.parse(row.value);
          if (row.key === "default_top_k" && typeof val === "number") setTopK(val);
          if (row.key === "default_sources" && Array.isArray(val)) {
            setDefaultSources(val.filter((item) => ALL_SOURCES.includes(item)));
          }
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
    void loadAll();
  }, [loadAll]);

  async function handleSavePreferences() {
    setSaving(true);
    setSavedMsg("");
    setError("");
    try {
      await patchSettings({
        default_top_k: Math.max(2, Math.min(20, Number(topK) || 8)),
        default_sources: defaultSources.length > 0 ? defaultSources : ["openalex"],
        privacy_cloud_enabled: privacyCloudEnabled,
        last_export_format: exportFormat,
      });
      setSavedMsg("Workspace preferences saved.");
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save preferences");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveApiKeys() {
    const nonEmpty: Record<string, string> = {};
    for (const [k, v] of Object.entries(draftKeys)) {
      if (v.trim()) nonEmpty[k] = v.trim();
    }
    if (Object.keys(nonEmpty).length === 0) {
      setError("Type at least one API key or setting value before clicking Save API Keys.");
      return;
    }
    setSavingKeys(true);
    setSavedMsg("");
    setError("");
    try {
      const res = await saveCredentials(nonEmpty);
      setCredentials(res.credentials);
      setDraftKeys({});
      await onRefreshHealth();
      await loadAll();
      setSavedMsg(`Saved ${res.updated.length} key(s) locally. Active immediately — no restart needed.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save API keys");
    } finally {
      setSavingKeys(false);
    }
  }

  async function handleRemoveKey(key: string) {
    setError("");
    setSavedMsg("");
    try {
      const res = await deleteCredential(key);
      setCredentials(res.credentials);
      await onRefreshHealth();
      await loadAll();
      setSavedMsg(`Removed custom value for ${key}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to remove key");
    }
  }

  async function handleVerify(provider: "openai" | "scopus" | "zotero_web") {
    setVerifying(provider);
    setError("");
    try {
      const res = await verifyCredential(provider);
      setVerifyStatus((prev) => ({ ...prev, [provider]: { ok: res.ok, message: res.message } }));
    } catch (e) {
      setVerifyStatus((prev) => ({
        ...prev,
        [provider]: { ok: false, message: e instanceof Error ? e.message : "Check failed" },
      }));
    } finally {
      setVerifying("");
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
          <span className="muted-label">IN-APP CREDENTIALS & PREFERENCES</span>
          <h1>Settings & API Keys</h1>
          <p>
            Configure your own OpenAI, Scopus, Zotero, or Ollama keys directly inside the app — zero manual backend file editing required. Keys are stored locally on your PC and masked in the UI.
          </p>
        </div>
        <div className="page-actions">
          <button className="secondary-btn" onClick={() => { void onRefreshHealth(); void loadAll(); }}>
            <RefreshCw size={14} /> Refresh Status
          </button>
        </div>
      </div>

      {error && <div className="error-banner"><AlertCircle size={16} />{error}</div>}
      {savedMsg && <div className="success-banner"><CheckCircle2 size={15} />{savedMsg}</div>}

      <section className="section-card" style={{ marginBottom: 18 }}>
        <div className="theme-toggle-card">
          <div>
            <span className="muted-label">APPEARANCE</span>
            <h2>Theme Mode</h2>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
              Switch cleanly between warm Daylight and Dark workspace themes. Saved automatically.
            </p>
          </div>
          <div className="theme-segmented" role="group" aria-label="Theme mode">
            <button
              type="button"
              className={`theme-seg-btn ${theme === "light" ? "active" : ""}`}
              onClick={() => onChangeTheme("light")}
            >
              <Sun size={14} /> Light Mode
            </button>
            <button
              type="button"
              className={`theme-seg-btn ${theme === "dark" ? "active" : ""}`}
              onClick={() => onChangeTheme("dark")}
            >
              <Moon size={14} /> Dark Mode
            </button>
          </div>
        </div>
      </section>

      <section className="section-card" style={{ marginBottom: 18 }}>
        <div className="card-heading" style={{ flexWrap: "wrap", gap: 12 }}>
          <div>
            <span className="muted-label">USER API KEYS (STORED LOCALLY IN SQLITE)</span>
            <h2><KeyRound size={17} style={{ verticalAlign: "-3px", marginRight: 7, color: "#5f784b" }} />API Keys & Connections</h2>
          </div>
          <button className="primary-btn" onClick={() => void handleSaveApiKeys()} disabled={savingKeys}>
            {savingKeys ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />} Save API Keys
          </button>
        </div>
        <p>
          Paste any key below and click <b>Save API Keys</b>. They take effect immediately for synthesis, Scopus discovery, and Zotero sync without restarting the app.
        </p>

        <div className="verify-strip">
          {(["openai", "scopus", "zotero_web"] as const).map((prov) => (
            <div className="verify-chip-wrap" key={prov}>
              <button
                type="button"
                className="secondary-btn"
                disabled={!!verifying}
                onClick={() => void handleVerify(prov)}
              >
                {verifying === prov ? <LoaderCircle className="spin" size={12} /> : <Zap size={12} />}
                Test {prov === "openai" ? "OpenAI / LLM" : prov === "scopus" ? "Scopus" : "Zotero Web"}
              </button>
              {verifyStatus[prov] && (
                <small className={verifyStatus[prov].ok ? "verify-ok" : "verify-fail"}>
                  {verifyStatus[prov].message}
                </small>
              )}
            </div>
          ))}
        </div>

        <div className="cred-grid">
          {credentials.map((cred) => {
            const isShown = !!revealed[cred.key];
            return (
              <div className="cred-card" key={cred.key}>
                <div className="cred-top">
                  <b>{cred.label}</b>
                  <span className={cred.configured ? "badge-on" : "badge-off"}>
                    {cred.configured ? (cred.source === "ui" ? "Saved in App" : "From .env") : "Not Set"}
                  </span>
                </div>
                <small className="cred-desc">{cred.description}</small>
                {cred.configured && (
                  <div className="cred-current">
                    <span>Active: <code>{cred.preview}</code></span>
                    {cred.source === "ui" && (
                      <button
                        type="button"
                        className="icon-del-btn"
                        title="Remove saved key"
                        onClick={() => void handleRemoveKey(cred.key)}
                      >
                        <Trash2 size={12} /> Clear
                      </button>
                    )}
                  </div>
                )}
                <div className="cred-input-row">
                  <input
                    type={cred.is_secret && !isShown ? "password" : "text"}
                    value={draftKeys[cred.key] ?? ""}
                    onChange={(e) => setDraftKeys((prev) => ({ ...prev, [cred.key]: e.target.value }))}
                    placeholder={cred.configured ? "Enter new value to update..." : cred.placeholder}
                    autoComplete="off"
                  />
                  {cred.is_secret && (
                    <button
                      type="button"
                      className="secondary-btn"
                      title={isShown ? "Hide value" : "Show value"}
                      onClick={() => setRevealed((prev) => ({ ...prev, [cred.key]: !prev[cred.key] }))}
                    >
                      {isShown ? <EyeOff size={13} /> : <Eye size={13} />}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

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
              <small>Controls how many top `[S1..Sk]` passages are selected per research run.</small>
            </label>

            <div className="field-group">
              <b>Preferred Academic Discovery Sources</b>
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
                <b>Allow cloud LLM synthesis when OpenAI API key is set</b>
                <small style={{ display: "block", color: "var(--text-muted)" }}>
                  Without an OpenAI/Ollama key, the assistant stays in 100% local Extractive Fallback mode.
                </small>
              </span>
            </label>

            <button className="primary-btn" onClick={() => void handleSavePreferences()} disabled={saving}>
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
            <li><span className={caps?.cloud_llm_configured ? "cap-on" : "cap-off"} /><div><b>LLM Prose Synthesis (OpenAI / Ollama)</b><small>{caps?.cloud_llm_configured ? "Configured & Ready" : "Not set — Extractive Fallback active (free & offline)"}</small></div></li>
            <li><span className={caps?.scopus_configured ? "cap-on" : "cap-off"} /><div><b>Elsevier Scopus (Scopus Key)</b><small>{caps?.scopus_configured ? "Configured & Ready" : "Add key above when institutional license available"}</small></div></li>
            <li><span className={caps?.zotero_web_configured ? "cap-on" : "cap-off"} /><div><b>Zotero Web API</b><small>{caps?.zotero_web_configured ? "Configured" : "Optional — Zotero Desktop Local API (:23119) needs no key"}</small></div></li>
            <li><span className={caps?.ocr_configured ? "cap-on" : "cap-off"} /><div><b>Tesseract OCR</b><small>{caps?.ocr_configured ? "Executable path configured" : "Optional — set path above only for scanned image PDFs"}</small></div></li>
          </ul>

          {sourceConfigs.length > 0 && (
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border-soft)" }}>
              <small style={{ color: "var(--text-muted)" }}>
                Ready scholarly providers: {sourceConfigs.filter((s) => s.configured).map((s) => s.id.replace("_", " ")).join(", ")}
              </small>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
