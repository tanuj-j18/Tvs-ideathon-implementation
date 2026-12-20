import uuid
from pathlib import Path
from app.core.config import settings
from app.database.connection import get_connection
from app.ingestion.pdf_processor import extract_pdf
from app.ingestion.chunking import split_text
from app.embeddings.service import index_chunks


def process_document(document_id: str) -> None:
    with get_connection() as db:
        row = db.execute("SELECT * FROM documents WHERE id=?", (document_id,)).fetchone()
    if not row:
        return
    try:
        pages, page_count, method = extract_pdf(row["stored_path"])
        chunk_ids, chunk_texts = [], []
        with get_connection() as db:
            db.execute("DELETE FROM document_chunks WHERE document_id=?", (document_id,))
            paper_id = row["paper_id"] if "paper_id" in row.keys() else None
            for page in pages:
                for part_index, content in enumerate(split_text(page["text"])):
                    chunk_id = str(uuid.uuid4())
                    db.execute("""INSERT INTO document_chunks(id, paper_id, document_id, chunk_index,
                                  page_number, section, content, source_label)
                                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                               (chunk_id, paper_id, document_id, len(chunk_ids), page["page_number"],
                                None, content, f"{row['filename']} · page {page['page_number']}"))
                    chunk_ids.append(chunk_id)
                    chunk_texts.append(content)
        indexing = index_chunks(chunk_ids, chunk_texts) if chunk_ids else {"indexed": 0}
        status = "ready" if chunk_ids else "no_text"
        with get_connection() as db:
            db.execute("UPDATE documents SET page_count=?, extraction_method=?, status=?, error=NULL WHERE id=?",
                       (page_count, method, status, document_id))
        if indexing.get("warnings"):
            with get_connection() as db:
                db.execute("UPDATE documents SET error=? WHERE id=?", (indexing["warnings"], document_id))
    except Exception as exc:
        with get_connection() as db:
            db.execute("UPDATE documents SET status='failed', error=? WHERE id=?", (str(exc), document_id))
