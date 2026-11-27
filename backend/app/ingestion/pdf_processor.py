from pathlib import Path
import io
import fitz
from PIL import Image
import pytesseract
from app.core.config import settings


def extract_pdf(path: str | Path) -> tuple[list[dict], int, str]:
    if settings.tesseract_cmd:
        pytesseract.pytesseract.tesseract_cmd = settings.tesseract_cmd
    pages: list[dict] = []
    used_ocr = False
    with fitz.open(path) as pdf:
        page_count = len(pdf)
        for page_index, page in enumerate(pdf):
            text = page.get_text("text").strip()
            method = "pymupdf"
            # OCR only pages with little or no selectable text.
            if len(text) < 40:
                try:
                    pix = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
                    image = Image.open(io.BytesIO(pix.tobytes("png")))
                    ocr_text = pytesseract.image_to_string(image).strip()
                    if len(ocr_text) > len(text):
                        text, method, used_ocr = ocr_text, "tesseract_ocr", True
                except pytesseract.pytesseract.TesseractNotFoundError:
                    if not text:
                        method = "no_text_ocr_unavailable"
            if text:
                pages.append({"page_number": page_index + 1, "text": text, "method": method})
    overall = "pymupdf+tesseract" if used_ocr else "pymupdf"
    if not pages:
        overall = "no_extractable_text"
    return pages, page_count, overall
