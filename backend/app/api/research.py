import json
import uuid
from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel, Field, field_validator
from app.database.connection import get_connection
from app.services.research import run_research

router = APIRouter(tags=["research"])

class ResearchRequest(BaseModel):
    query: str = Field(min_length=3, max_length=1000)
    providers: list[str] | None = None

    @field_validator("query")
    @classmethod
    def normalize_query(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 3:
            raise ValueError("Research query must contain at least 3 non-space characters")
        return value

@router.post("/research", status_code=202)
async def create_research(payload: ResearchRequest, background_tasks: BackgroundTasks):
    research_id = str(uuid.uuid4())
    with get_connection() as db:
        db.execute("INSERT INTO research_sessions(id, query, status, stage) VALUES (?, ?, 'queued', 'Queued')",
                   (research_id, payload.query.strip()))
    if payload.providers:
        background_tasks.add_task(run_research, research_id, payload.query.strip(), payload.providers)
    else:
        background_tasks.add_task(run_research, research_id, payload.query.strip())
    return {"research_id": research_id, "status": "queued", "query": payload.query.strip()}

@router.get("/research/{research_id}")
def get_research(research_id: str):
    with get_connection() as db:
        row = db.execute("SELECT * FROM research_sessions WHERE id=?", (research_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Research session not found")
    result = json.loads(row["result_json"]) if row["result_json"] else None
    return {"research_id": row["id"], "query": row["query"], "status": row["status"],
            "progress": row["progress"], "stage": row["stage"], "error": row["error"],
            "result": result, "created_at": row["created_at"]}
