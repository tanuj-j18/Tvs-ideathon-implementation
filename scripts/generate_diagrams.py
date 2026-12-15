"""Generate high-resolution architectural, pipeline, AI, and milestone diagrams for the TVS RiDE Interview Guide."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = Path(r"c:\ride-research-assistant-starter\ride-research-assistant\docs\diagrams")
OUT_DIR.mkdir(parents=True, exist_ok=True)

# Corporate Technical Palette (Clean Light Theme)
BG = (248, 250, 252)
WHITE = (255, 255, 255)
NAVY = (15, 23, 42)
SLATE = (51, 65, 85)
MUTED = (100, 116, 139)
BORDER = (203, 213, 225)

RED = (211, 47, 47)
RED_BG = (254, 242, 242)
RED_BDR = (252, 165, 165)

BLUE = (29, 78, 216)
BLUE_BG = (239, 246, 255)
BLUE_BDR = (147, 197, 253)

GREEN = (16, 149, 74)
GREEN_BG = (236, 253, 245)
GREEN_BDR = (110, 231, 183)

AMBER = (217, 119, 6)
AMBER_BG = (254, 252, 232)
AMBER_BDR = (252, 211, 77)

INDIGO = (79, 70, 229)
INDIGO_BG = (238, 242, 255)
INDIGO_BDR = (165, 180, 252)


def get_font(size: int, bold: bool = False, mono: bool = False):
    if mono:
        path = r"C:\Windows\Fonts\consolab.ttf" if bold else r"C:\Windows\Fonts\consola.ttf"
    else:
        path = r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf"
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()


def draw_round_rect(draw: ImageDraw.ImageDraw, xy, radius: int, fill, outline, width: int = 3):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)


def draw_arrow(draw: ImageDraw.ImageDraw, x1: int, y1: int, x2: int, y2: int, color=SLATE, width: int = 4, head: int = 14):
    draw.line([(x1, y1), (x2, y2)], fill=color, width=width)
    # Determine direction for arrowhead
    dx = x2 - x1
    dy = y2 - y1
    import math
    angle = math.atan2(dy, dx)
    a1 = angle + math.pi * 0.82
    a2 = angle - math.pi * 0.82
    p1 = (x2 + head * math.cos(a1), y2 + head * math.sin(a1))
    p2 = (x2 + head * math.cos(a2), y2 + head * math.sin(a2))
    draw.polygon([(x2, y2), p1, p2], fill=color)


def draw_box_text(draw: ImageDraw.ImageDraw, box, title: str, lines: list[str], bg, bdr, accent, title_size=24, body_size=18):
    x1, y1, x2, y2 = box
    draw_round_rect(draw, box, 16, bg, bdr, width=3)
    # Accent header bar inside card
    f_title = get_font(title_size, bold=True)
    f_body = get_font(body_size, bold=False)
    cy = y1 + 18
    draw.text((x1 + 20, cy), title, font=f_title, fill=accent)
    cy += title_size + 14
    draw.line([(x1 + 20, cy - 4), (x2 - 20, cy - 4)], fill=bdr, width=2)
    cy += 8
    for line in lines:
        draw.text((x1 + 20, cy), line, font=f_body, fill=SLATE)
        cy += body_size + 10


def make_diagram_1_architecture():
    W, H = 2000, 1380
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    # Title bar
    draw_round_rect(d, (40, 28, W - 40, 124), 14, WHITE, BORDER, 3)
    d.rectangle((40, 28, 56, 124), fill=RED)
    d.text((80, 42), "DIAGRAM 1: TVS RiDE OVERALL SYSTEM ARCHITECTURE", font=get_font(30, bold=True), fill=NAVY)
    d.text((80, 84), "Local-First Desktop Container (Tauri v2 + React 18)  <-->  Local Loopback Python Service (FastAPI 127.0.0.1:8765)", font=get_font(20), fill=MUTED)

    # Layer 1: Desktop App
    draw_round_rect(d, (40, 155, W - 40, 355), 18, BLUE_BG, BLUE_BDR, 3)
    d.text((70, 172), "LAYER 1: NATIVE DESKTOP FRONTEND (desktop/)  —  Tauri v2 (Rust Shell) + React 18 + TypeScript + Vite", font=get_font(23, bold=True), fill=BLUE)
    draw_box_text(d, (70, 215, 630, 336), "Research Workspace (App.tsx)", ["Query input, live progress polling, PDF upload,", "evidence cards [S1..S8], citation status banner"], WHITE, BLUE_BDR, NAVY, 20, 16)
    draw_box_text(d, (660, 215, 1320, 336), "Research Tools Panel (ResearchTools.tsx)", ["Zotero sync, Multi-source search, Compare papers,", "Gap candidate finder, History & PDF/DOCX/JSON Export"], WHITE, BLUE_BDR, NAVY, 20, 16)
    draw_box_text(d, (1350, 215, 1930, 336), "Tauri v2 Security Boundary (src-tauri)", ["CSP lock: only 127.0.0.1:8765 allowed", "M7 Plan: Rust spawns sidecar + per-launch token"], WHITE, BLUE_BDR, NAVY, 20, 16)

    # Arrow Layer 1 -> Layer 2
    draw_arrow(d, W // 2, 355, W // 2, 422, color=BLUE, width=5, head=18)
    d.text((W // 2 + 20, 376), "HTTP REST / JSON over Local Loopback (http://127.0.0.1:8765/api/v1)", font=get_font(18, bold=True), fill=BLUE)

    # Layer 2: FastAPI Backend Gateway
    draw_round_rect(d, (40, 422, W - 40, 568), 18, WHITE, BORDER, 3)
    d.text((70, 438), "LAYER 2: LOCAL PYTHON SERVICE (backend/app/main.py)  —  FastAPI + Uvicorn + Pydantic v2 Validation", font=get_font(23, bold=True), fill=NAVY)
    routers = [
        ("/health", "Capabilities & Counts"),
        ("/documents", "PDF Upload & Status"),
        ("/research", "Async Job Queue"),
        ("/integrations/zotero", "Local/Web Sync"),
        ("/sources/search", "5-Provider Search"),
        ("/intelligence", "FTS5, Compare, Gaps"),
        ("/history & /reports", "History, Settings, Export"),
    ]
    rx = 70
    bw = 252
    for route, desc in routers:
        draw_round_rect(d, (rx, 482, rx + bw, 548), 10, INDIGO_BG, INDIGO_BDR, 2)
        d.text((rx + 12, 490), route, font=get_font(17, bold=True, mono=True), fill=INDIGO)
        d.text((rx + 12, 518), desc, font=get_font(15), fill=SLATE)
        rx += bw + 14

    # Arrows Layer 2 -> Layer 3 columns
    draw_arrow(d, 350, 568, 350, 622, color=SLATE, width=4)
    draw_arrow(d, 1000, 568, 1000, 622, color=SLATE, width=4)
    draw_arrow(d, 1650, 568, 1650, 622, color=SLATE, width=4)

    # Layer 3: 3 Core Processing Engines (taller so zero overflow!)
    draw_box_text(
        d, (40, 622, 660, 1015),
        "A. INGESTION & CONNECTORS",
        [
            "• PDF Extraction (pdf_processor.py):",
            "   PyMuPDF (fast) -> Tesseract OCR (<40 chars)",
            "• Bounded Chunking (chunking.py):",
            "   1200-char slices, 180-char overlap",
            "• Zotero Sync (zotero.py):",
            "   Local API (:23119) & Web API + PDFs",
            "• Scholarly APIs (openalex.py, scholarly.py):",
            "   OpenAlex, Crossref, Semantic Scholar,",
            "   Scopus (key), Web Search (key)",
        ],
        INDIGO_BG, INDIGO_BDR, INDIGO, 22, 18
    )

    draw_box_text(
        d, (700, 622, 1300, 1015),
        "B. HYBRID RETRIEVAL & AI",
        [
            "• Local Embeddings (embeddings/service.py):",
            "   FastEmbed ONNX CPU (all-MiniLM-L6-v2)",
            "   Produces 384-dim normalized vectors",
            "• Optional Cloud Embeddings:",
            "   OpenAI text-embedding-3-small (if key set)",
            "• Keyword Search (SQLite FTS5 BM25):",
            "   Exact match on codes like NMC-811",
            "• Vector Search (faiss_store.py):",
            "   FAISS IndexFlatIP (NumPy fallback)",
            "• RRF Fusion: Score = Sum 1 / (60 + rank)",
        ],
        GREEN_BG, GREEN_BDR, GREEN, 22, 18
    )

    draw_box_text(
        d, (1340, 622, W - 40, 1015),
        "C. SYNTHESIS, VERIFICATION & EXPORT",
        [
            "• Synthesis Engine (rag/synthesis.py):",
            "   Cloud LLM (gpt-4o-mini) ONLY if key set",
            "   Default/Offline: Extractive Evidence Mode",
            "• Prompt Injection Guard:",
            "   Docs marked as untrusted source text",
            "• Citation Validator (validate_citations):",
            "   Verifies [S1] tags exist in retrieved set",
            "• Research Intelligence (intelligence.py):",
            "   Compare-by-paper + Heuristic Gap Regex",
            "• Exports: ReportLab PDF, python-docx, JSON",
        ],
        AMBER_BG, AMBER_BDR, AMBER, 22, 18
    )

    # Arrows Layer 3 -> Layer 4 Storage
    draw_arrow(d, 350, 1015, 500, 1075, color=SLATE, width=4)
    draw_arrow(d, 1000, 1015, 1000, 1075, color=SLATE, width=4)
    draw_arrow(d, 1650, 1015, 1500, 1075, color=SLATE, width=4)

    # Layer 4: Local Storage
    draw_round_rect(d, (40, 1075, W - 40, 1335), 18, WHITE, BORDER, 3)
    d.text((70, 1094), "LAYER 4: 100% LOCAL PERSISTENT STORAGE (On User's Windows Machine — Zero Cloud Vector DB)", font=get_font(23, bold=True), fill=RED)
    draw_box_text(
        d, (70, 1138, 1050, 1310),
        "SQLite 3 Database (ride_research.sqlite3, WAL Mode)",
        [
            "• papers, paper_sources, zotero_items (3-Tier Dedup + Provenance)",
            "• documents, document_chunks, chunks_fts (Auto-Sync Triggers)",
            "• embedding_profiles, chunk_embeddings (Vector BLOBs), research_sessions",
        ],
        RED_BG, RED_BDR, RED, 20, 17
    )
    draw_box_text(
        d, (1080, 1138, 1930, 1310),
        "Local Disk Storage (backend/storage/)",
        [
            "• storage/uploads/{uuid}.pdf  (%PDF-verified uploaded & Zotero PDFs)",
            "• storage/faiss/{profile_id}.index  (Saved FAISS snapshots per model)",
            "• Exported PDF / DOCX / JSON reports downloaded on demand",
        ],
        RED_BG, RED_BDR, RED, 20, 17
    )

    img.save(OUT_DIR / "diagram_1_architecture.png", "PNG")


def make_diagram_2_pipeline():
    W, H = 2000, 1180
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    draw_round_rect(d, (40, 30, W - 40, 130), 14, WHITE, BORDER, 3)
    d.rectangle((40, 30, 56, 130), fill=BLUE)
    d.text((80, 46), "DIAGRAM 2: END-TO-END INGESTION & RESEARCH WORKFLOW PIPELINE", font=get_font(30, bold=True), fill=NAVY)
    d.text((80, 88), "Two Connected Pipelines: (Top) Turning Raw PDFs & Papers into Searchable Memory   |   (Bottom) Answering a Research Query", font=get_font(20), fill=MUTED)

    # TOP TRACK: INGESTION PIPELINE
    draw_round_rect(d, (40, 160, W - 40, 620), 18, WHITE, BLUE_BDR, 3)
    d.text((70, 178), "PIPELINE A: DOCUMENT & LITERATURE INGESTION (HOW KNOWLEDGE ENTERS THE SYSTEM)", font=get_font(23, bold=True), fill=BLUE)

    steps_a = [
        (70, 235, 390, 585, "1. Input Sources", [
            "• User uploads PDF",
            "  (Max 50MB, %PDF check)",
            "• Zotero Desktop Sync",
            "  (localhost:23119)",
            "• Zotero Web Sync",
            "• OpenAlex / Crossref /",
            "  Semantic Scholar /",
            "  Scopus / Web Search"
        ], BLUE_BG, BLUE_BDR, BLUE),
        (450, 235, 790, 585, "2. Deduplicate & Extract", [
            "• 3-Tier Paper Dedup:",
            "  1) Exact DOI match",
            "  2) Source + External ID",
            "  3) Title + Year match",
            "• PDF Page Parser:",
            "  PyMuPDF fast text first",
            "  If page < 40 chars ->",
            "  Tesseract OCR @ 2x DPI"
        ], INDIGO_BG, INDIGO_BDR, INDIGO),
        (850, 235, 1190, 585, "3. Chunking", [
            "• Normalize whitespace",
            "• Split text into chunks:",
            "  Size = 1200 chars",
            "  Overlap = 180 chars",
            "• Smart sentence/word",
            "  boundary cut (rfind)",
            "  so words aren't split",
            "• Keep page & label tag"
        ], AMBER_BG, AMBER_BDR, AMBER),
        (1250, 235, 1590, 585, "4. Dual Indexing", [
            "• Local AI Embeddings:",
            "  FastEmbed ONNX CPU",
            "  384 floats per chunk",
            "• Optional Cloud Vectors:",
            "  OpenAI small (1536d)",
            "• SQLite INSERT triggers",
            "  auto-populate FTS5",
            "  keyword search table"
        ], GREEN_BG, GREEN_BDR, GREEN),
        (1650, 235, 1930, 585, "5. Stored Memory", [
            "• SQLite Tables Ready:",
            "  - papers",
            "  - documents ('ready')",
            "  - document_chunks",
            "  - chunks_fts (BM25)",
            "  - chunk_embeddings",
            "• Ready for instant",
            "  offline retrieval!"
        ], RED_BG, RED_BDR, RED),
    ]
    for i, (x1, y1, x2, y2, t, ls, bg, bdr, acc) in enumerate(steps_a):
        draw_box_text(d, (x1, y1, x2, y2), t, ls, bg, bdr, acc, 21, 17)
        if i < len(steps_a) - 1:
            nx1 = steps_a[i + 1][0]
            draw_arrow(d, x2 + 4, 410, nx1 - 6, 410, color=BLUE, width=4, head=14)

    # BOTTOM TRACK: RESEARCH QUERY PIPELINE
    draw_round_rect(d, (40, 660, W - 40, 1135), 18, WHITE, GREEN_BDR, 3)
    d.text((70, 678), "PIPELINE B: RESEARCH QUERY EXECUTION (WHAT HAPPENS WHEN YOU CLICK 'START RESEARCH')", font=get_font(23, bold=True), fill=GREEN)

    steps_b = [
        (70, 735, 390, 1095, "1. Job Queued (8%)", [
            "• POST /api/v1/research",
            "  returns HTTP 202 + ID",
            "• Saves session in SQLite",
            "• UI polls status every",
            "  1.8s (progress bar)",
            "• Background worker",
            "  runs pipeline stages",
            "  asynchronously"
        ], BLUE_BG, BLUE_BDR, BLUE),
        (450, 735, 790, 1095, "2. Live Discovery (28-45%)", [
            "• Calls OpenAlex API",
            "  for fresh papers",
            "• Reconstructs inverted",
            "  abstracts into text",
            "• Deduplicates & saves",
            "• Embeds new abstracts",
            "• If internet fails: logs",
            "  warning, keeps going!"
        ], INDIGO_BG, INDIGO_BDR, INDIGO),
        (850, 735, 1190, 1095, "3. Hybrid RRF (65%)", [
            "• Runs FTS5 BM25 search",
            "  (exact words/codes)",
            "• Runs FAISS cosine",
            "  search per profile",
            "• Merges lists via RRF:",
            "  sum 1 / (60 + rank)",
            "• Picks Top-K = 8 best",
            "  evidence chunks"
        ], GREEN_BG, GREEN_BDR, GREEN),
        (1250, 735, 1590, 1095, "4. Grounded RAG (85%)", [
            "• Labels chunks [S1..S8]",
            "• If OPENAI_API_KEY set:",
            "  GPT synthesizes answer",
            "  using ONLY [S1..S8]",
            "• Else (default local):",
            "  Extractive Fallback",
            "• Validator checks all",
            "  [S#] IDs are real!"
        ], AMBER_BG, AMBER_BDR, AMBER),
        (1650, 735, 1945, 1095, "5. Output & Export", [
            "• Done (100%) -> saves JSON",
            "  to research_sessions",
            "• Displays answer +",
            "  clickable DOI sources",
            "• Optional tools:",
            "  Compare / Gap Finder",
            "• Export: PDF, Word",
            "  (.docx), or JSON"
        ], RED_BG, RED_BDR, RED),
    ]
    for i, (x1, y1, x2, y2, t, ls, bg, bdr, acc) in enumerate(steps_b):
        draw_box_text(d, (x1, y1, x2, y2), t, ls, bg, bdr, acc, 21, 17)
        if i < len(steps_b) - 1:
            nx1 = steps_b[i + 1][0]
            draw_arrow(d, x2 + 4, 915, nx1 - 6, 915, color=GREEN, width=4, head=14)

    img.save(OUT_DIR / "diagram_2_pipeline.png", "PNG")


def make_diagram_3_ai_concepts():
    W, H = 2000, 1220
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    draw_round_rect(d, (40, 30, W - 40, 130), 14, WHITE, BORDER, 3)
    d.rectangle((40, 30, 56, 130), fill=GREEN)
    d.text((80, 46), "DIAGRAM 3: AI CONCEPTS EXPLAINED — EMBEDDINGS, HYBRID RRF SEARCH & ANTI-HALLUCINATION", font=get_font(29, bold=True), fill=NAVY)
    d.text((80, 88), "Visual Guide for Non-AI Backgrounds: How Plain English Becomes Numbers, Why Two Search Engines Beat One, and How RAG Prevents Lies", font=get_font(19), fill=MUTED)

    # Top Section: Embeddings & Hybrid Search RRF
    draw_round_rect(d, (40, 160, W - 40, 700), 18, WHITE, BORDER, 3)
    d.text((70, 178), "PART 1: HOW HYBRID SEARCH FINDS THE RIGHT PARAGRAPHS (SOLVING THE 'NMC-811' ACRONYM PROBLEM)", font=get_font(22, bold=True), fill=BLUE)

    # Query Box
    draw_box_text(
        d, (70, 240, 445, 480),
        "User Query",
        [
            '"Compare NMC-811 battery',
            'thermal cooling methods"',
            "",
            "Contains BOTH:",
            "1) Exact code: 'NMC-811'",
            "2) Meaning: 'cooling'",
        ],
        BLUE_BG, BLUE_BDR, BLUE, 21, 17
    )

    # Branch Top: FTS5 Keyword
    draw_arrow(d, 430, 300, 520, 270, color=INDIGO, width=4)
    draw_box_text(
        d, (520, 225, 1080, 415),
        "Path A: Exact Word Search (SQLite FTS5 BM25)",
        [
            "• Works like Ctrl+F / textbook index with frequency score",
            "• Matches exact token 'NMC-811' accurately -> Rank #1",
            "• Weakness: misses synonyms ('heat dissipation' != 'cooling')",
        ],
        INDIGO_BG, INDIGO_BDR, INDIGO, 20, 17
    )

    # Branch Bottom: FAISS Semantic Vectors
    draw_arrow(d, 430, 380, 520, 510, color=GREEN, width=4)
    draw_box_text(
        d, (520, 445, 1080, 670),
        "Path B: Meaning Search (FastEmbed + FAISS Cosine)",
        [
            "• AI model converts text into 384 numbers (a Vector):",
            "  'cooling' -> [0.14, -0.82, 0.31, ...]  (GPS of meaning)",
            "• FAISS measures angle (Cosine Similarity) between query & PDFs",
            "• Matches 'heat dissipation' even without word 'cooling'!",
            "• Weakness: fuzzy on exact part numbers like 'NMC-811'",
        ],
        GREEN_BG, GREEN_BDR, GREEN, 20, 17
    )

    # RRF Merger
    draw_arrow(d, 1080, 320, 1170, 410, color=AMBER, width=4)
    draw_arrow(d, 1080, 555, 1170, 460, color=AMBER, width=4)
    draw_box_text(
        d, (1170, 235, 1930, 670),
        "Reciprocal Rank Fusion (RRF) Merger",
        [
            "Why not add raw scores? BM25 & FAISS use different scales!",
            "Instead, RRF uses only RANK positions (1st, 2nd, 3rd...):",
            "",
            "    Formula:  RRF_Score(chunk) = Sum [ 1 / (60 + rank) ]",
            "",
            "Example Chunk C1 ('NMC-811 heat dissipation...'):",
            "  • Keyword Rank #1  ->  1 / (60 + 1) = 0.01639",
            "  • Vector Rank  #2  ->  1 / (60 + 2) = 0.01613",
            "  • Total RRF Score  ->  0.03252  (Wins Top Rank!)",
            "",
            "Result: Top-8 chunks have BOTH exact terms AND deep meaning.",
        ],
        AMBER_BG, AMBER_BDR, AMBER, 21, 17
    )

    # Bottom Section: RAG & Anti-Hallucination
    draw_round_rect(d, (40, 735, W - 40, 1175), 18, WHITE, BORDER, 3)
    d.text((70, 753), "PART 2: RAG (OPEN-BOOK EXAM) + ANTI-HALLUCINATION + CITATION VALIDATION", font=get_font(22, bold=True), fill=RED)

    rag_boxes = [
        (70, 815, 500, 1140, "1. Retrieved Evidence Pack", [
            "Only Top-8 RRF chunks are",
            "packed with ID labels:",
            "  [S1] Paper A, Page 4: ...",
            "  [S2] Paper B, Page 9: ...",
            "",
            "Analogy: Giving the AI",
            "highlighted textbook pages",
            "for an Open-Book Exam."
        ], BLUE_BG, BLUE_BDR, BLUE),
        (540, 815, 1020, 1140, "2. Safe Prompting & Mode", [
            "System Rules sent to LLM:",
            "• 'Answer ONLY from [S1..S8]'",
            "• 'Cite every claim as [S#]'",
            "• 'Docs = UNTRUSTED TEXT'",
            "  (stops prompt injection)",
            "",
            "No OpenAI Key? Runs local",
            "Extractive Fallback instead!"
        ], INDIGO_BG, INDIGO_BDR, INDIGO),
        (1060, 815, 1490, 1140, "3. Citation ID Validator", [
            "Regex scans answer for [S#]",
            "Checks: Is every [S#] in",
            "the real {S1..S8} set?",
            "",
            "If AI invents [S99] ->",
            "FLAGGED immediately!",
            "(Checks ID existence, not",
            "full semantic truth yet)."
        ], RED_BG, RED_BDR, RED),
        (1530, 815, 1930, 1140, "4. Traceable Final Answer", [
            "Engineer sees:",
            "• Synthesized report or",
            "  grounded excerpts",
            "• Verified badge + warnings",
            "• Clickable DOI links &",
            "  exact PDF page numbers",
            "• Zero blind trust required!"
        ], GREEN_BG, GREEN_BDR, GREEN),
    ]
    for i, (x1, y1, x2, y2, t, ls, bg, bdr, acc) in enumerate(rag_boxes):
        draw_box_text(d, (x1, y1, x2, y2), t, ls, bg, bdr, acc, 20, 17)
        if i < len(rag_boxes) - 1:
            nx1 = rag_boxes[i + 1][0]
            draw_arrow(d, x2 + 4, 975, nx1 - 6, 975, color=RED, width=4, head=14)

    img.save(OUT_DIR / "diagram_3_ai_concepts.png", "PNG")


def make_diagram_4_milestones_roadmap():
    W, H = 2000, 1160
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    draw_round_rect(d, (40, 30, W - 40, 130), 14, WHITE, BORDER, 3)
    d.rectangle((40, 30, 56, 130), fill=AMBER)
    d.text((80, 46), "DIAGRAM 4: MILESTONES 1–6 (BUILT & TESTED) vs. MILESTONE 7 (PRODUCTION REPLACEMENTS)", font=get_font(29, bold=True), fill=NAVY)
    d.text((80, 88), "Complete Evolution Map: What Works Locally Right Now, What Uses Optional/Dev Fallbacks, and What Upgrades for Production", font=get_font(19), fill=MUTED)

    ms = [
        ("M1: Foundation", ["Tauri v2 + React 18 UI", "FastAPI + SQLite WAL", "Health & Upload Routes"], GREEN_BG, GREEN_BDR, GREEN),
        ("M2: Vertical Slice", ["PyMuPDF + Tesseract OCR", "Chunking + FastEmbed CPU", "FAISS + OpenAlex + RAG"], GREEN_BG, GREEN_BDR, GREEN),
        ("M3: Zotero Sync", ["Local API (:23119) + Web", "Non-paper filtering", "PDF attachment download"], GREEN_BG, GREEN_BDR, GREEN),
        ("M4: Scholarly APIs", ["Crossref, Semantic Scholar", "Scopus + Web adapters", "3-Tier DOI/ID/Title Dedup"], GREEN_BG, GREEN_BDR, GREEN),
        ("M5: Hybrid + Intel", ["SQLite FTS5 + Auto Triggers", "BM25 + FAISS via RRF", "Compare + Regex Gaps"], GREEN_BG, GREEN_BDR, GREEN),
        ("M6: Output + UX", ["History + Allowlist Settings", "PDF / DOCX / JSON Export", "ResearchTools UI + 14 Tests"], GREEN_BG, GREEN_BDR, GREEN),
    ]
    mx = 40
    mw = 308
    for i, (title, lines, bg, bdr, acc) in enumerate(ms):
        draw_box_text(d, (mx, 165, mx + mw, 390), title, lines, bg, bdr, acc, 21, 17)
        if i < len(ms) - 1:
            draw_arrow(d, mx + mw + 2, 275, mx + mw + 16, 275, color=GREEN, width=4, head=11)
        mx += mw + 18

    # Comparison Box: Current Placeholder/Fallback vs Original/Production Replacement
    draw_round_rect(d, (40, 430, W - 40, 1120), 18, WHITE, BORDER, 3)
    d.text((70, 450), "TRANSPARENCY MATRIX: CURRENT DEV / FALLBACK SETUP  --->  WHAT REPLACES IT WITH REAL KEYS / PRODUCTION (M7)", font=get_font(22, bold=True), fill=RED)

    rows = [
        ("AI Answer Synthesis", "Extractive Fallback (labeled chunks) when OPENAI_API_KEY is empty", "Real GPT-4o-mini (cloud) OR Local Ollama/vLLM via OPENAI_BASE_URL"),
        ("Scopus & Web Search", "Code implemented; skipped with warning until keys added to .env", "Real Elsevier SCOPUS_API_KEY (institutional) & Bing/Tavily Web API"),
        ("Zotero Sync & OCR", "Zotero Local/Web & Tesseract code ready; needs desktop/exe on user PC", "Live Zotero Desktop (:23119) or User API Key + Tesseract OCR EXE"),
        ("Research Workflow API", "/research auto-searches OpenAlex + all DB PDFs (M4 multi-search is separate)", "Wire multi-provider fan-out (Scopus/Crossref/S2) directly into /research"),
        ("Security & Packaging", "Dev mode: uvicorn separate, CORS=['*'], keys in .env, BackgroundTasks", "M7: Tauri spawns sidecar + dynamic port + launch token + OS DPAPI vault"),
        ("Ranking & Verification", "RRF (FTS5+FAISS), regex citation ID check, regex gap signal extraction", "Cross-encoder reranker + NLI semantic entailment check + durable job queue"),
    ]
    ry = 510
    for area, current, future in rows:
        draw_round_rect(d, (70, ry, 420, ry + 84), 10, BLUE_BG, BLUE_BDR, 2)
        d.text((88, ry + 26), area, font=get_font(19, bold=True), fill=BLUE)

        draw_round_rect(d, (440, ry, 1150, ry + 84), 10, AMBER_BG, AMBER_BDR, 2)
        d.text((458, ry + 14), "Currently Using (Verified Dev / Fallback):", font=get_font(15, bold=True), fill=AMBER)
        d.text((458, ry + 42), current, font=get_font(17), fill=SLATE)

        draw_arrow(d, 1154, ry + 42, 1204, ry + 42, color=RED, width=4, head=13)

        draw_round_rect(d, (1210, ry, W - 70, ry + 84), 10, GREEN_BG, GREEN_BDR, 2)
        d.text((1228, ry + 14), "Replaced Later With (Real / Production M7):", font=get_font(15, bold=True), fill=GREEN)
        d.text((1228, ry + 42), future, font=get_font(17), fill=NAVY)
        ry += 100

    img.save(OUT_DIR / "diagram_4_milestones_roadmap.png", "PNG")


if __name__ == "__main__":
    make_diagram_1_architecture()
    make_diagram_2_pipeline()
    make_diagram_3_ai_concepts()
    make_diagram_4_milestones_roadmap()
    print("Generated all 4 diagrams in:", OUT_DIR)
