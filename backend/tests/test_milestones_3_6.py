import json
from fastapi.testclient import TestClient
from app.main import app
from app.database.connection import get_connection


def test_new_milestone_routes_and_migrations():
    with TestClient(app) as client:
        assert client.get('/api/v1/documents').status_code == 200
        assert client.get('/api/v1/papers').status_code == 200
        assert client.get('/api/v1/integrations/zotero/status').status_code == 200
        assert client.get('/api/v1/integrations/zotero/papers').status_code == 200
        assert client.get('/api/v1/sources').status_code == 200
        assert client.get('/api/v1/history').status_code == 200
        assert client.get('/api/v1/settings').status_code == 200
        assert client.patch('/api/v1/settings', json={'default_top_k': 12}).status_code == 200
        assert client.get('/api/v1/intelligence/keyword-search', params={'q':'leukemia'}).status_code == 200
        assert client.post('/api/v1/intelligence/compare', params={'query':'blood cancer detection'}).status_code == 200
        assert client.post('/api/v1/intelligence/gaps', params={'query':'blood cancer detection'}).status_code == 200
    with get_connection() as db:
        tables={r['name'] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        assert {'zotero_items','chunks_fts','research_reports','source_sync_runs','paper_sources'} <= tables


def test_report_export_json():
    with TestClient(app) as client:
        with get_connection() as db:
            db.execute("INSERT OR REPLACE INTO research_sessions(id,query,status,progress,stage,result_json) VALUES('test-export-id','sample question','completed',100,'done',?)", (json.dumps({'answer':'Evidence [S1]','sources':[]}),))
        response=client.post('/api/v1/reports/test-export-id/export?format=json')
        assert response.status_code == 200
        assert response.json()['result']['answer'] == 'Evidence [S1]'

def test_report_export_pdf_and_docx():
    with TestClient(app) as client:
        with get_connection() as db:
            db.execute("INSERT OR REPLACE INTO research_sessions(id,query,status,progress,stage,result_json) VALUES('test-export-formats','export formats','completed',100,'done',?)", (json.dumps({'answer':'Evidence summary','sources':[{'label':'S1','title':'Example paper','content':'Supporting passage'}]}),))
        pdf=client.post('/api/v1/reports/test-export-formats/export?format=pdf')
        assert pdf.status_code == 200 and pdf.content.startswith(b'%PDF')
        docx=client.post('/api/v1/reports/test-export-formats/export?format=docx')
        assert docx.status_code == 200 and docx.content[:2] == b'PK'

def test_fts_trigger_and_hybrid_keyword_path():
    import uuid
    chunk_id = str(uuid.uuid4())
    with TestClient(app) as client:
        with get_connection() as db:
            db.execute("INSERT INTO document_chunks(id,chunk_index,content,source_label) VALUES(?,0,?,?)", (chunk_id, "Leukemia classification using deep learning models", "FTS test source"))
        response = client.get('/api/v1/intelligence/keyword-search', params={'q':'leukemia classification'})
        assert response.status_code == 200
        assert any(item['chunk_id'] == chunk_id for item in response.json()['results'])
