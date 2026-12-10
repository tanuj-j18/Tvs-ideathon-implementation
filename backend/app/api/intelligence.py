import re
from fastapi import APIRouter,HTTPException,Query
from app.database.connection import get_connection
from app.retrieval.hybrid import hybrid_retrieve
router=APIRouter(prefix="/intelligence",tags=["research intelligence"])

@router.get("/keyword-search")
def keyword_search(q:str=Query(min_length=2),limit:int=Query(20,ge=1,le=100)):
    # FTS5 MATCH syntax errors are converted into a useful validation response.
    terms=[t for t in re.findall(r"[\w-]+",q) if len(t)>1]
    if not terms: return {"query":q,"results":[]}
    match=" AND ".join('"'+t.replace('"','')+'"' for t in terms)
    with get_connection() as db:
        try: rows=db.execute("SELECT f.chunk_id,f.content,f.source_label,bm25(chunks_fts) AS rank,c.paper_id,c.document_id,c.page_number,p.title,p.doi FROM chunks_fts f JOIN document_chunks c ON c.id=f.chunk_id LEFT JOIN papers p ON p.id=c.paper_id WHERE chunks_fts MATCH ? ORDER BY rank LIMIT ?",(match,limit)).fetchall()
        except Exception as e: raise HTTPException(400,detail=f"Invalid keyword query: {e}")
    return {"query":q,"results":[dict(x) for x in rows]}

@router.post("/compare")
def compare_papers(query:str=Query(min_length=3),limit:int=Query(ge=2,le=20,default=8)):
    hits,warnings=hybrid_retrieve(query,limit)
    papers={}
    with get_connection() as db:
        for h in hits:
            row=db.execute("SELECT id,title,doi,publication_year,venue,authors FROM papers WHERE id=?",(h.get("paper_id"),)).fetchone() if h.get("paper_id") else None
            key=str(row["id"]) if row else h.get("source_label","unknown")
            papers.setdefault(key,{"paper":dict(row) if row else {"title":h.get("source_label")},"evidence":[]})["evidence"].append({"text":h.get("content"),"page":h.get("page_number"),"score":h.get("rrf_score",h.get("score"))})
    return {"query":query,"papers":list(papers.values()),"warnings":warnings,"interpretation":"Evidence grouped by retrieved paper. Compare study design and outcomes in the cited source; this endpoint does not infer causal or statistical conclusions."}

@router.post("/gaps")
def gap_candidates(query:str=Query(min_length=3),limit:int=Query(ge=4,le=30,default=12)):
    hits,warnings=hybrid_retrieve(query,limit)
    # Heuristic candidate extraction: only surfaces explicit limitation/future-work language from source passages.
    patterns=re.compile(r"\b(limitations?|future work|future research|further research|remain(s)? unclear|not yet|lack of|underexplored|few studies|limited evidence)\b",re.I)
    candidates=[]
    for h in hits:
        text=h.get("content") or ""
        if patterns.search(text):
            snippets=[s.strip() for s in re.split(r"(?<=[.!?])\s+",text) if patterns.search(s)]
            candidates.append({"source":h.get("source_label"),"paper_id":h.get("paper_id"),"page":h.get("page_number"),"evidence_snippets":snippets[:3],"candidate_type":"source-stated limitation or future-work signal"})
    return {"query":query,"candidate_count":len(candidates),"candidates":candidates,"search_scope":{"retrieved_passages":len(hits),"limit":limit},"warnings":warnings+["These are candidate signals extracted from retrieved text, not proof that a topic is unexplored. Validate with broader searches and expert review."]}
