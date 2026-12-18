import type { ReactNode } from "react";
import type { ResearchSource } from "../services/api";

type MarkdownAnswerProps = {
  content: string;
  sources?: ResearchSource[];
  onCiteClick?: (label: string) => void;
};

export default function MarkdownAnswer({ content, sources = [], onCiteClick }: MarkdownAnswerProps) {
  const byLabel = new Map(sources.map((s) => [s.label, s]));

  function renderInline(text: string): ReactNode[] {
    const tokens = text.split(/(\*\*[^*]+\*\*|\[S\d+\])/g);
    return tokens.map((part, idx) => {
      if (!part) return null;
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return <strong key={idx}>{part.slice(2, -2)}</strong>;
      }
      if (/^\[S\d+\]$/.test(part)) {
        const label = part.slice(1, -1);
        const matched = byLabel.get(label);
        const tip = matched
          ? `${matched.title}${matched.doi ? ` (DOI: ${matched.doi})` : matched.page_number ? ` (Page ${matched.page_number})` : ""}`
          : "Jump to cited source";
        return (
          <button
            type="button"
            className="cite-pill cite-btn"
            key={idx}
            title={tip}
            onClick={() => onCiteClick?.(label)}
          >
            {part}
          </button>
        );
      }
      return part;
    });
  }

  const blocks = content.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="answer-content">
      {blocks.map((block, idx) => {
        if (block.startsWith("## ")) {
          return <h4 className="ans-h2" key={idx}>{renderInline(block.slice(3))}</h4>;
        }
        if (block.startsWith("### ")) {
          return <h5 className="ans-h3" key={idx}>{renderInline(block.slice(4))}</h5>;
        }
        const lines = block.split("\n");
        if (lines.every((l) => /^[-*•]\s+/.test(l.trim()))) {
          return (
            <ul className="ans-list" key={idx}>
              {lines.map((l, li) => (
                <li key={li}>{renderInline(l.trim().replace(/^[-*•]\s+/, ""))}</li>
              ))}
            </ul>
          );
        }
        return (
          <p className="ans-p" key={idx}>
            {lines.map((line, li) => (
              <span key={li}>
                {renderInline(line)}
                {li < lines.length - 1 && <br />}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
