import { invoke } from "@tauri-apps/api/core";

const DEFAULT_API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8765/api/v1";

type BackendConfig = { baseUrl: string; token: string };
let cachedConfigPromise: Promise<BackendConfig> | null = null;

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function getApiConfig(): Promise<BackendConfig> {
  if (!cachedConfigPromise) {
    if (isTauriRuntime()) {
      cachedConfigPromise = invoke<BackendConfig>("get_backend_config").catch(() => ({
        baseUrl: DEFAULT_API_BASE,
        token: "",
      }));
    } else {
      cachedConfigPromise = Promise.resolve({ baseUrl: DEFAULT_API_BASE, token: "" });
    }
  }
  return cachedConfigPromise;
}

export type HealthResponse = {
  status: string;
  service: string;
  capabilities?: {
    openalex: boolean;
    local_embeddings_configured: boolean;
    cloud_embeddings_configured: boolean;
    cloud_llm_configured: boolean;
    faiss_available: boolean;
    ocr_configured: boolean;
    zotero_web_configured?: boolean;
    scopus_configured?: boolean;
    semantic_scholar_key_configured?: boolean;
    web_search_configured?: boolean;
    fts5_available?: boolean;
  };
  library?: { papers: number; documents: number; chunks: number; vectors: number };
};

export type ResearchSource = {
  label: string;
  title: string;
  source?: string;
  content: string;
  page_number?: number | null;
  doi?: string | null;
  url?: string | null;
  score?: number | null;
  paper_id?: number | null;
  document_id?: string | null;
  verification_type?: "verified_doi" | "verified_local_pdf" | "verified_url" | "indexed_record" | string;
};

export type CitationDetail = {
  label: string;
  exists_in_evidence: boolean;
  provenance_verified: boolean;
  provenance_type: string;
  lexical_support_ratio: number;
};

export type ResearchResult = {
  query: string;
  answer: string;
  synthesis_mode: string;
  providers_used?: string[];
  papers_found: number;
  papers_added: number;
  evidence_count: number;
  sources: ResearchSource[];
  warnings: string[];
  citation_validation?: {
    has_citations: boolean;
    references_used: string[];
    unknown_references: string[];
    all_references_valid: boolean;
    verified_count?: number;
    total_cited?: number;
    citation_details?: CitationDetail[];
    validation_scope: string;
  };
};

export type ResearchStatus = {
  research_id: string;
  query: string;
  status: "queued" | "running" | "completed" | "failed";
  progress: number;
  stage: string;
  error?: string | null;
  result?: ResearchResult | null;
  created_at?: string;
};

export type DocumentItem = {
  id: string; filename: string; page_count: number; extraction_method?: string | null;
  status: string; error?: string | null; created_at: string;
};

export type PaperItem = {
  id: number;
  title: string;
  abstract?: string | null;
  doi?: string | null;
  publication_year?: number | null;
  authors?: string | null;
  venue?: string | null;
  landing_page_url?: string | null;
  open_access_url?: string | null;
  source_name?: string | null;
  chunk_count?: number;
  created_at?: string;
};

export type HistoryItem = {
  id: string;
  query: string;
  status: "queued" | "running" | "completed" | "failed" | string;
  progress: number;
  stage?: string | null;
  error?: string | null;
  created_at: string;
  updated_at?: string;
};

export type ZoteroStatusResponse = {
  local: { configured: boolean; connected: boolean; message: string };
  web: { configured: boolean; connected: boolean; message: string };
};

export type ZoteroPaper = {
  id: number;
  title: string;
  abstract?: string | null;
  doi?: string | null;
  publication_year?: number | null;
  authors?: string | null;
  venue?: string | null;
  landing_page_url?: string | null;
  library_type: string;
  item_key: string;
  item_type: string;
};

export type SourceConfig = { id: string; configured: boolean };

export type KeywordHit = {
  chunk_id: string;
  content: string;
  source_label: string;
  rank: number;
  paper_id?: number | null;
  document_id?: string | null;
  page_number?: number | null;
  title?: string | null;
  doi?: string | null;
};

export type SettingRow = { key: string; value: string; updated_at: string };

export type CredentialItem = {
  key: string;
  label: string;
  description: string;
  is_secret: boolean;
  placeholder: string;
  configured: boolean;
  source: "ui" | "env" | "none";
  preview: string;
  updated_at?: string | null;
};

export type ComparePaperGroup = {
  paper: {
    id?: number;
    title: string;
    doi?: string | null;
    publication_year?: number | null;
    venue?: string | null;
    authors?: string | null;
  };
  evidence: Array<{ text: string; page?: number | null; score?: number | null }>;
};

export type BenchmarkResponse = {
  query: string;
  metrics: {
    evidence_chunks: number;
    doi_backed: number;
    local_pdf_backed: number;
    clickable_verified_sources: number;
    verified_citations: number;
    unknown_citations: number;
    library_papers: number;
    library_pdfs: number;
    zotero_items: number;
  };
  comparison_rows: Array<{
    criterion: string;
    ride: string;
    chatgpt: string;
    research_rabbit: string;
    winner: string;
  }>;
  advantages: string[];
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const { baseUrl, token } = await getApiConfig();
  const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { Accept: "application/json", ...authHeaders, ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try { const body = await response.json(); detail = body.detail ?? detail; } catch { /* keep default */ }
    throw new Error(detail);
  }
  return response.json() as Promise<T>;
}

export const checkBackendHealth = () => request<HealthResponse>("/health");
export const createResearch = (query: string, providers?: string[]) =>
  request<{ research_id: string; status: string }>("/research", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(providers && providers.length > 0 ? { query, providers } : { query }),
  });
export const getResearch = (id: string) => request<ResearchStatus>(`/research/${id}`);
export const listDocuments = () => request<{ documents: DocumentItem[] }>("/documents");
export const deleteDocument = (documentId: string) =>
  request<{ deleted: string; filename: string }>(`/documents/${encodeURIComponent(documentId)}`, { method: "DELETE" });
export const uploadPdf = async (file: File) => {
  const body = new FormData(); body.append("file", file);
  return request<{ document_id: string; filename: string; status: string }>("/documents/upload", { method: "POST", body });
};

export const listPapers = (q = "", limit = 100) => {
  const params = new URLSearchParams({ limit: String(limit) });
  if (q.trim()) params.set("q", q.trim());
  return request<{ papers: PaperItem[] }>(`/papers?${params.toString()}`);
};

export const keywordSearch = (q: string, limit = 15) =>
  request<{ query: string; results: KeywordHit[] }>(`/intelligence/keyword-search?q=${encodeURIComponent(q)}&limit=${limit}`);

export const compareEvidence = (query: string, limit = 8) =>
  request<{ query: string; papers: ComparePaperGroup[]; warnings: string[]; interpretation: string }>(
    `/intelligence/compare?query=${encodeURIComponent(query)}&limit=${limit}`,
    { method: "POST" },
  );

export const findGapCandidates = (query: string, limit = 12) =>
  request<{
    query: string;
    candidate_count: number;
    candidates: Array<{ source: string; paper_id?: number | null; page?: number | null; evidence_snippets: string[]; candidate_type: string }>;
    warnings: string[];
  }>(`/intelligence/gaps?query=${encodeURIComponent(query)}&limit=${limit}`, { method: "POST" });

export const benchmarkTools = (params: { researchId?: string; query?: string }) => {
  const qs = new URLSearchParams();
  if (params.researchId) qs.set("research_id", params.researchId);
  if (params.query) qs.set("query", params.query);
  return request<BenchmarkResponse>(`/intelligence/benchmark?${qs.toString()}`, { method: "POST" });
};

export const listHistory = (limit = 100) => request<{ items: HistoryItem[] }>(`/history?limit=${limit}`);
export const getSettings = () => request<{ settings: SettingRow[] }>("/settings");
export const patchSettings = (payload: Record<string, unknown>) =>
  request<{ updated: string[] }>("/settings", {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });

export const getZoteroStatus = () => request<ZoteroStatusResponse>("/integrations/zotero/status");
export const connectZoteroWeb = (api_key: string, user_id?: string) =>
  request<{ ok: boolean; user_id: string; username?: string; message: string }>("/integrations/zotero/connect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key, user_id: user_id?.trim() || null }),
  });
export const disconnectZoteroWeb = () =>
  request<{ ok: boolean; message: string }>("/integrations/zotero/disconnect", { method: "POST" });
export const syncZotero = (library: "local" | "web" = "local", limit = 1000) =>
  request<Record<string, unknown>>(`/integrations/zotero/sync?library=${library}&limit=${limit}`, { method: "POST" });
export const syncZoteroAttachments = (library: "local" | "web" = "local", limit = 1000) =>
  request<Record<string, unknown>>(`/integrations/zotero/sync-attachments?library=${library}&limit=${limit}`, { method: "POST" });
export const listZoteroPapers = (limit = 100) => request<{ papers: ZoteroPaper[] }>(`/integrations/zotero/papers?limit=${limit}`);

export const listSources = () => request<{ sources: SourceConfig[] }>("/sources");
export const searchSources = (query: string, providers: string[], limit = 10) =>
  request<{
    query: string;
    providers: string[];
    results: PaperItem[];
    result_count: number;
    unique_papers_saved: number;
    matched_or_updated: number;
    warnings: string[];
  }>("/sources/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, providers, limit }),
  });

export async function downloadReport(researchId: string, format: "pdf" | "docx" | "json"): Promise<string> {
  const { baseUrl, token } = await getApiConfig();
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${baseUrl}/reports/${researchId}/export?format=${format}`, { method: "POST", headers });
  if (!response.ok) {
    let detail = `Export failed (${response.status})`;
    try { const body = await response.json(); detail = body.detail ?? detail; } catch { /* ignore */ }
    throw new Error(detail);
  }
  const filename = `ride-report-${researchId.slice(0, 8)}.${format}`;
  const buffer = await response.arrayBuffer();
  if (isTauriRuntime()) {
    return invoke<string>("save_export_file", {
      filename,
      bytes: Array.from(new Uint8Array(buffer)),
    });
  }
  const blob = new Blob([buffer]);
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  return filename;
}

export async function openLocalDocumentPdf(documentId: string, filename?: string): Promise<string | null> {
  const { baseUrl, token } = await getApiConfig();
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${baseUrl}/documents/${encodeURIComponent(documentId)}/file`, { headers });
  if (!response.ok) {
    throw new Error(`Could not load source PDF (${response.status})`);
  }
  const buffer = await response.arrayBuffer();
  const safeName = filename || `source-${documentId.slice(0, 8)}.pdf`;
  if (isTauriRuntime()) {
    const saved = await invoke<string>("save_export_file", {
      filename: safeName,
      bytes: Array.from(new Uint8Array(buffer)),
    });
    await invoke("open_saved_file", { path: saved });
    return saved;
  }
  const blob = new Blob([buffer], { type: "application/pdf" });
  const url = window.URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
  return null;
}

export async function openSavedFilePath(path: string): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("open_saved_file", { path });
  }
}

export function resolvePaperUrl(item: {
  url?: string | null;
  landing_page_url?: string | null;
  open_access_url?: string | null;
  doi?: string | null;
}): string | null {
  const cleanDoi = (item.doi ?? "")
    .replace(/^https?:\/\/doi\.org\//i, "")
    .trim();
  const candidates = [item.url, item.landing_page_url, item.open_access_url];
  for (const raw of candidates) {
    const val = (raw ?? "").trim();
    if (!val) continue;
    if (/^https?:\/\/api\.elsevier\.com\//i.test(val)) continue;
    if (/^https?:\/\/api\.openalex\.org\//i.test(val)) {
      return cleanDoi
        ? `https://doi.org/${cleanDoi}`
        : val.replace(/^https?:\/\/api\.openalex\.org\//i, "https://openalex.org/");
    }
    if (/^https?:\/\//i.test(val)) return val;
  }
  return cleanDoi ? `https://doi.org/${cleanDoi}` : null;
}

export async function openExternalUrl(url: string): Promise<void> {
  const clean = url.trim();
  if (!clean) return;
  if (isTauriRuntime()) {
    await invoke("open_external_url", { url: clean });
    return;
  }
  window.open(clean, "_blank", "noopener,noreferrer");
}

export const getCredentials = () => request<{ credentials: CredentialItem[] }>("/credentials");
export const saveCredentials = (credentials: Record<string, string>) =>
  request<{ updated: string[]; credentials: CredentialItem[] }>("/credentials", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credentials }),
  });
export const deleteCredential = (key: string) =>
  request<{ deleted: string; credentials: CredentialItem[] }>(`/credentials/${encodeURIComponent(key)}`, {
    method: "DELETE",
  });
export const verifyCredential = (provider: "openai" | "scopus" | "zotero_web") =>
  request<{ ok: boolean; provider: string; message: string }>("/credentials/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider }),
  });
