const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8765/api/v1";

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
  };
  library?: { papers: number; documents: number; chunks: number; vectors: number };
};
export type ResearchSource = {
  label: string; title: string; source?: string; content: string;
  page_number?: number | null; doi?: string | null; url?: string | null;
  score?: number | null; paper_id?: number | null; document_id?: string | null;
};
export type ResearchResult = {
  query: string; answer: string; synthesis_mode: string; papers_found: number;
  papers_added: number; evidence_count: number; sources: ResearchSource[]; warnings: string[];
  citation_validation?: { has_citations: boolean; references_used: string[]; unknown_references: string[]; all_references_valid: boolean; validation_scope: string };
};
export type ResearchStatus = {
  research_id: string; query: string; status: "queued" | "running" | "completed" | "failed";
  progress: number; stage: string; error?: string | null; result?: ResearchResult | null;
};
export type DocumentItem = {
  id: string; filename: string; page_count: number; extraction_method?: string | null;
  status: string; error?: string | null; created_at: string;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { Accept: "application/json", ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try { const body = await response.json(); detail = body.detail ?? detail; } catch { /* keep default */ }
    throw new Error(detail);
  }
  return response.json() as Promise<T>;
}

export const checkBackendHealth = () => request<HealthResponse>("/health");
export const createResearch = (query: string) => request<{ research_id: string; status: string }>("/research", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query }),
});
export const getResearch = (id: string) => request<ResearchStatus>(`/research/${id}`);
export const listDocuments = () => request<{ documents: DocumentItem[] }>("/documents");
export const uploadPdf = async (file: File) => {
  const body = new FormData(); body.append("file", file);
  return request<{ document_id: string; filename: string; status: string }>("/documents/upload", { method: "POST", body });
};
