# TVS RiDE Research Assistant — Live Interview Demo Runbook

Use this exact checklist if the interviewers ask you: **"Show us the application running live on your laptop"** or **"What do we need to install to run it on another PC?"**

---

## 1. What Is Already Installed on This Laptop? (Verified Status)

| Prerequisite | Status on This PC | Notes |
|---|---|---|
| **Python 3.11.9 + `.venv`** | ✅ Installed (`backend\.venv`) | All backend packages (`fastapi`, `PyMuPDF`, `fastembed`, `faiss-cpu`, `reportlab`, `python-docx`) are installed. |
| **Node.js `v20.18.0` & npm `10.8.2`** | ✅ Installed | `desktop\node_modules` and `desktop\dist` (`npm run build`) verified working. |
| **Rust `1.99.1` & Cargo `1.99.1`** | ✅ Installed | `C:\Users\jayta\.cargo\bin\cargo.exe` is on PATH; `ride-research-assistant.exe` debug build exists. |
| **Pre-indexed Local Database** | ✅ Ready (`ride_research.sqlite3`) | Already contains **30 papers, 3 PDFs (89 pages total), 356 chunks, 352 local vectors, and 5 history runs**. |
| **Tesseract OCR (Optional)** | ⚠️ Not installed | Only needed for **scanned image PDFs** (<40 text chars/page). Regular digital PDFs work without it. |
| **Zotero Desktop (Optional)** | ⚠️ Not installed on this PC | Needed **only** if demonstrating live local Zotero sync (`127.0.0.1:23119`). |
| **Optional Paid Keys (`.env`)** | ⚠️ Empty in `backend\.env` | `OPENAI_API_KEY` empty ➔ runs in **Extractive Fallback Mode** (100% free & offline-safe). |

---

## 2. How to Run It Live in the Interview (2-Terminal Setup)

Always start **Terminal 1 (Backend)** first, wait ~3 seconds until it prints `Uvicorn running on http://127.0.0.1:8765`, then start **Terminal 2 (Desktop App or Web UI)**.

### Terminal 1 — Start Python FastAPI Backend
Open **PowerShell #1**:
```powershell
cd c:\ride-research-assistant-starter\ride-research-assistant\backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --host 127.0.0.1 --port 8765
```
✅ **Verify it is alive:** Open `http://127.0.0.1:8765/docs` in any browser to show evaluators the interactive Swagger API docs!

---

### Terminal 2 — Launch the Desktop App (`Tauri v2`)
Open **PowerShell #2**:
```powershell
cd c:\ride-research-assistant-starter\ride-research-assistant\desktop
npm run tauri dev
```
This opens the native **TVS RiDE Research Assistant** Windows desktop window automatically.

#### Fast Backup Option (If Tauri/Rust takes too long or fails on a fresh projector PC)
You can launch just the React UI in your browser in 2 seconds while keeping the exact same FastAPI backend running in Terminal 1:
```powershell
cd c:\ride-research-assistant-starter\ride-research-assistant\desktop
npm run dev
```
Then open `http://127.0.0.1:1420` in Chrome/Edge. Look at the top-right status pill—it will turn green: **`Local service connected`**.

---

## 3. 3-Minute Live Demo Script for the Interview

1. **Point to Engine Status (Bottom-Right Card):**  
   Show **`OpenAlex search` (On)**, **`Local embeddings · FastEmbed` (On)**, **`FAISS vector search` (On)**, and **`Local PDF library: 3 uploaded documents · 356 chunks · 352 vectors`**.
2. **Explain Why `Cloud LLM` Shows Optional:**  
   *"Right now `OPENAI_API_KEY` is intentionally kept empty so you can see our zero-cost local Extractive Fallback Mode—zero API keys, zero hallucinations, 100% private. If we add a key (or point `OPENAI_BASE_URL` to local Ollama), it switches seamlessly to full LLM synthesis."*
3. **Run a Live Research Query (Using Indexed Papers + OpenAlex):**  
   In the query box, type:  
   `Compare different approaches to blood cancer detection` *(or upload any battery/engineering PDF via **Add PDF**)*  
   Click **Start research**. Point out:
   - Real-time progress bar (`Searching OpenAlex` ➔ `Hybrid retrieval` ➔ `Completed`).
   - Verified **`[S1]...[S8]`** traceable evidence cards with page numbers & clickable links.
   - Green **`Citation reference IDs verified`** banner.
4. **Show Milestone 3–6 Research Tools Panel (Scroll Down):**
   - **Multi-source discovery:** Search across `OpenAlex + Crossref + Semantic Scholar` in one click.
   - **Compare evidence:** Enter `leukemia` (matches your indexed PDFs!) and click **Group evidence by paper** ➔ **Find gap candidates** (shows extracted limitation/future-work signals!).
   - **Research history & export:** Select any completed run from the dropdown and click **PDF**, **DOCX**, or **JSON** to download an instant report!
5. **Run Automated Tests If Asked For Proof:**
   ```powershell
   cd c:\ride-research-assistant-starter\ride-research-assistant\backend
   $env:PYTHONPATH="."
   .\.venv\Scripts\pytest tests -v
   ```
   Shows **14 passed** in ~20 seconds.

---

## 4. What to Install If Setting Up on a Brand-New Windows Laptop

If evaluators ask *"What would someone need to install from scratch to run this project?"*:
1. **Python 3.11+**: `cd backend` ➔ `python -m venv .venv` ➔ `.\.venv\Scripts\Activate.ps1` ➔ `pip install -r requirements.txt` ➔ `Copy-Item .env.example .env`
2. **Node.js 20 LTS**: `cd desktop` ➔ `npm install`
3. **Rust + Cargo + Visual Studio C++ Build Tools + WebView2** *(only required for compiling the Tauri desktop wrapper; Windows 10/11 already includes WebView2)*.
4. **Optional Add-ons (for optional features only):**
   - **Tesseract-OCR Windows Installer** + set `TESSERACT_CMD` in `backend\.env` *(only for scanned image PDFs)*.
   - **Zotero Desktop** *(enable local API in Zotero settings for `localhost:23119` sync)* OR set `ZOTERO_USER_ID` + `ZOTERO_API_KEY`.
   - **API Keys in `backend\.env`** *(optional)*: `OPENAI_API_KEY` (LLM synthesis), `SCOPUS_API_KEY` (Elsevier Scopus), `WEB_SEARCH_API_KEY` + `WEB_SEARCH_ENDPOINT`.
