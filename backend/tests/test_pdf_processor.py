import fitz
from app.ingestion.pdf_processor import extract_pdf


def test_extract_selectable_pdf_text(tmp_path):
    path = tmp_path / "sample.pdf"
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "A test research paper with selectable text for extraction.")
    doc.save(path)
    doc.close()

    pages, page_count, method = extract_pdf(path)
    assert page_count == 1
    assert method == "pymupdf"
    assert pages[0]["page_number"] == 1
    assert "selectable text" in pages[0]["text"]
