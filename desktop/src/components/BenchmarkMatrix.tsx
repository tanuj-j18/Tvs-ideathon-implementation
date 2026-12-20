import { CheckCircle2, ExternalLink, GitCompareArrows, ShieldCheck, Sparkles } from "lucide-react";
import { openExternalUrl, type BenchmarkResponse, type ComparePaperGroup } from "../services/api";

type BenchmarkMatrixProps = {
  benchmark: BenchmarkResponse | null;
  compareGroups?: ComparePaperGroup[] | null;
};

export default function BenchmarkMatrix({ benchmark, compareGroups }: BenchmarkMatrixProps) {
  if (!benchmark && (!compareGroups || compareGroups.length === 0)) return null;

  return (
    <div className="benchmark-wrap">
      {benchmark && (
        <section className="section-card" style={{ marginTop: 18 }}>
          <div className="card-heading" style={{ flexWrap: "wrap", gap: 10 }}>
            <div>
              <span className="muted-label">LIVE QUALITY &amp; TOOL BENCHMARK</span>
              <h2><Sparkles size={16} style={{ verticalAlign: "-2px", marginRight: 6, color: "#5f784b" }} />TVS RiDE vs. ChatGPT vs. ResearchRabbit</h2>
            </div>
            <span className="pill"><ShieldCheck size={12} /> Query: {benchmark.query.slice(0, 48)}{benchmark.query.length > 48 ? "..." : ""}</span>
          </div>

          <div className="stats-strip" style={{ marginTop: 14 }}>
            <div className="stat-tile"><span>Evidence Chunks</span><b>{benchmark.metrics.evidence_chunks}</b></div>
            <div className="stat-tile"><span>Verified Citations</span><b>{benchmark.metrics.verified_citations}</b></div>
            <div className="stat-tile"><span>DOI-Backed Papers</span><b>{benchmark.metrics.doi_backed}</b></div>
            <div className="stat-tile"><span>Local PDFs Matched</span><b>{benchmark.metrics.local_pdf_backed}</b></div>
            <div className="stat-tile"><span>Fake / Unknown IDs</span><b style={{ color: benchmark.metrics.unknown_citations === 0 ? "#2e6d39" : "#b65d53" }}>{benchmark.metrics.unknown_citations}</b></div>
          </div>

          <div className="adv-box">
            <b>Why our result outperformed generic tools on this query:</b>
            <ul>
              {benchmark.advantages.map((adv, idx) => (
                <li key={idx}><CheckCircle2 size={13} /> {adv}</li>
              ))}
            </ul>
          </div>

          <div className="table-scroll">
            <table className="bench-table">
              <thead>
                <tr>
                  <th>Comparison Criterion</th>
                  <th className="col-ride">TVS RiDE (Your Live Result)</th>
                  <th>ChatGPT (Generic Web LLM)</th>
                  <th>ResearchRabbit (Graph Tool)</th>
                </tr>
              </thead>
              <tbody>
                {benchmark.comparison_rows.map((row) => (
                  <tr key={row.criterion}>
                    <td><b>{row.criterion}</b></td>
                    <td className="col-ride-cell">{row.ride}</td>
                    <td>{row.chatgpt}</td>
                    <td>{row.research_rabbit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {compareGroups && compareGroups.length > 0 && (
        <section className="section-card" style={{ marginTop: 18 }}>
          <div className="card-heading">
            <div>
              <span className="muted-label">SIDE-BY-SIDE STUDY COMPARISON</span>
              <h2><GitCompareArrows size={16} style={{ verticalAlign: "-2px", marginRight: 6, color: "#5f784b" }} />Cross-Paper Evidence Matrix ({compareGroups.length} Papers)</h2>
            </div>
          </div>
          <div className="table-scroll" style={{ marginTop: 12 }}>
            <table className="bench-table">
              <thead>
                <tr>
                  <th style={{ width: "30%" }}>Paper &amp; Verified Metadata</th>
                  <th>Retrieved Evidence Passages (RRF Ranked)</th>
                </tr>
              </thead>
              <tbody>
                {compareGroups.map((group, idx) => (
                  <tr key={idx}>
                    <td>
                      <b>{group.paper.title}</b>
                      <div className="muted-tiny" style={{ marginTop: 5 }}>
                        {group.paper.publication_year ? `${group.paper.publication_year} · ` : ""}
                        {group.paper.venue || "Indexed Study"}
                      </div>
                      {group.paper.doi && (
                        <button
                          type="button"
                          className="link-btn"
                          style={{ marginTop: 6 }}
                          onClick={() => void openExternalUrl(`https://doi.org/${group.paper.doi}`)}
                        >
                          <ExternalLink size={11} /> DOI: {group.paper.doi}
                        </button>
                      )}
                    </td>
                    <td>
                      <div style={{ display: "grid", gap: 8 }}>
                        {group.evidence.map((ev, ei) => (
                          <div className="matrix-passage" key={ei}>
                            <small className="pill" style={{ marginBottom: 4 }}>
                              {ev.page ? `Page ${ev.page}` : "Abstract"}{ev.score ? ` · RRF ${ev.score.toFixed(4)}` : ""}
                            </small>
                            <div>{ev.text.slice(0, 340)}{ev.text.length > 340 ? "..." : ""}</div>
                          </div>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
