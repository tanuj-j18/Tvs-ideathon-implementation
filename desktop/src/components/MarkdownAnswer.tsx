import type { ReactNode } from "react";

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\[(S\d+)\])/g);
  const nodes: ReactNode[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const part = tokens[i];
    if (!part) continue;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      nodes.push(<strong key={i}>{part.slice(2, -2)}</strong>);
    } else if (/^\[S\d+\]$/.test(part)) {
      nodes.push(<span className="cite-pill" key={i}>{part}</span>);
      i += 1; // skip captured group S\d+
    } else if (/^S\d+$/.test(part) && i > 0 && tokens[i - 1] === `[${part}]`) {
      continue;
    } else {
      nodes.push(part);
    }
  }
  return nodes;
}

export default function MarkdownAnswer({ content }: { content: string }) {
  const blocks = content.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="answer-content">
      {blocks.map((block, idx) => {
        if (block.startsWith("## ")) {
          return <h4 className="ans-h2" key={idx}>{block.slice(3)}</h4>;
        }
        if (block.startsWith("### ")) {
          return <h5 className="ans-h3" key={idx}>{block.slice(4)}</h5>;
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
