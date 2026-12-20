import json
from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel
from app.core.credentials import (
    delete_credential,
    get_credentials_summary,
    save_credentials,
    verify_provider_key,
)
from app.database.connection import get_connection
router=APIRouter(tags=["workspace"])

class CredentialsPayload(BaseModel):
    credentials: dict[str, str]

class VerifyPayload(BaseModel):
    provider: str

@router.get("/credentials")
def list_credentials():
    return {"credentials": get_credentials_summary()}

@router.put("/credentials")
def update_credentials(payload: CredentialsPayload):
    try:
        updated = save_credentials(payload.credentials)
    except ValueError as exc:
        raise HTTPException(400, detail=str(exc)) from exc
    return {"updated": updated, "credentials": get_credentials_summary()}

@router.delete("/credentials/{key}")
def remove_credential(key: str):
    try:
        delete_credential(key)
    except ValueError as exc:
        raise HTTPException(400, detail=str(exc)) from exc
    return {"deleted": key, "credentials": get_credentials_summary()}

@router.post("/credentials/verify")
def verify_credentials(payload: VerifyPayload):
    try:
        return verify_provider_key(payload.provider)
    except ValueError as exc:
        raise HTTPException(400, detail=str(exc)) from exc

@router.get("/history")
def history(limit:int=50):
    limit=max(1,min(limit,200))
    with get_connection() as db: rows=db.execute("SELECT id,query,status,progress,stage,error,created_at,updated_at FROM research_sessions ORDER BY created_at DESC LIMIT ?",(limit,)).fetchall()
    return {"items":[dict(r) for r in rows]}

@router.get("/settings")
def get_settings():
    with get_connection() as db: rows=db.execute("SELECT key,value,updated_at FROM app_settings ORDER BY key").fetchall()
    return {"settings":[dict(r) for r in rows]}

@router.patch("/settings")
def patch_settings(payload:dict):
    allowed={"default_top_k","default_sources","privacy_cloud_enabled","last_export_format","theme"}
    unknown=set(payload)-allowed
    if unknown: raise HTTPException(400,detail=f"Unsupported settings: {', '.join(sorted(unknown))}")
    with get_connection() as db:
        for k,v in payload.items(): db.execute("INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP",(k,json.dumps(v)))
    return {"updated":list(payload)}

@router.post("/reports/{research_id}/export")
def export_report(research_id:str,format:str="pdf"):
    with get_connection() as db: row=db.execute("SELECT * FROM research_sessions WHERE id=?",(research_id,)).fetchone()
    if not row: raise HTTPException(404,detail="Research session not found")
    if not row["result_json"]: raise HTTPException(409,detail="Research result is not ready")
    result=json.loads(row["result_json"])
    title=f"RiDE Research Report — {row['query']}"
    if format.lower()=="json":
        content=json.dumps({"query":row["query"],"result":result,"created_at":row["created_at"]},indent=2,ensure_ascii=False).encode()
        return Response(content,media_type="application/json",headers={"Content-Disposition":f'attachment; filename="ride-report-{research_id[:8]}.json"'})
    if format.lower()=="pdf":
        from reportlab.lib.pagesizes import A4
        from reportlab.platypus import SimpleDocTemplate,Paragraph,Spacer,Table,TableStyle
        from reportlab.lib.styles import getSampleStyleSheet,ParagraphStyle
        from reportlab.lib import colors
        from reportlab.lib.units import mm
        import io,html
        buff=io.BytesIO(); doc=SimpleDocTemplate(buff,pagesize=A4,rightMargin=18*mm,leftMargin=18*mm,topMargin=16*mm,bottomMargin=16*mm)
        styles=getSampleStyleSheet(); story=[Paragraph("TVS RiDE Research Report",styles["Title"]),Spacer(1,8),Paragraph(html.escape(row["query"]),styles["Heading2"]),Spacer(1,10)]
        for para in (result.get("answer") or "No answer available").splitlines():
            if para.strip(): story.append(Paragraph(html.escape(para).replace("**",""),styles["BodyText"]))
            story.append(Spacer(1,4))
        story.append(Spacer(1,10)); story.append(Paragraph("Retrieved evidence",styles["Heading2"]))
        for src in result.get("sources",[]):
            story.append(Paragraph(f"[{html.escape(str(src.get('label')))}] {html.escape(str(src.get('title') or 'Untitled'))}",styles["Heading3"]))
            story.append(Paragraph(html.escape(str(src.get("content") or "")[:1800]),styles["BodyText"]))
            story.append(Spacer(1,6))
        doc.build(story); data=buff.getvalue()
        return Response(data,media_type="application/pdf",headers={"Content-Disposition":f'attachment; filename="ride-report-{research_id[:8]}.pdf"'})
    if format.lower()=="docx":
        try: from docx import Document
        except ImportError: raise HTTPException(501,detail="DOCX export dependency is not installed")
        import io
        d=Document(); d.add_heading("TVS RiDE Research Report",0); d.add_heading(row["query"],1); d.add_paragraph(result.get("answer") or "No answer available")
        d.add_heading("Retrieved evidence",1)
        for src in result.get("sources",[]): d.add_heading(f"[{src.get('label')}] {src.get('title') or 'Untitled'}",2); d.add_paragraph(src.get("content") or "")
        b=io.BytesIO(); d.save(b); return Response(b.getvalue(),media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",headers={"Content-Disposition":f'attachment; filename="ride-report-{research_id[:8]}.docx"'})
    raise HTTPException(400,detail="format must be pdf, docx, or json")
