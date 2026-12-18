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
        source_ids = [s['id'] for s in client.get('/api/v1/sources').json()['sources']]
        assert source_ids == ['openalex', 'crossref', 'semantic_scholar', 'scopus']
        assert client.get('/api/v1/history').status_code == 200
        assert client.get('/api/v1/settings').status_code == 200
        assert client.patch('/api/v1/settings', json={'default_top_k': 12}).status_code == 200
        assert client.get('/api/v1/credentials').status_code == 200
        assert client.get('/api/v1/intelligence/keyword-search', params={'q':'leukemia'}).status_code == 200
        assert client.post('/api/v1/intelligence/compare', params={'query':'blood cancer detection'}).status_code == 200
        assert client.post('/api/v1/intelligence/gaps', params={'query':'blood cancer detection'}).status_code == 200
        bench = client.post('/api/v1/intelligence/benchmark', params={'query':'blood cancer detection'})
        assert bench.status_code == 200 and len(bench.json()['comparison_rows']) >= 4
    with get_connection() as db:
        tables={r['name'] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        assert {'zotero_items','chunks_fts','research_reports','source_sync_runs','paper_sources','app_credentials'} <= tables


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


def test_ui_credentials_roundtrip_and_masking(tmp_path, monkeypatch):
    from app.core.config import settings
    from app.core.credentials import apply_runtime_credentials
    monkeypatch.setattr(settings, "database_path", str(tmp_path / "creds.sqlite3"))
    monkeypatch.setattr(settings, "storage_path", str(tmp_path / "storage"))
    secret_val = "sk-test-secret-1234567890"
    try:
        with TestClient(app) as client:
            put_res = client.put('/api/v1/credentials', json={'credentials': {'openai_api_key': secret_val, 'scopus_api_key': 'els-987654321'}})
            assert put_res.status_code == 200
            assert set(put_res.json()['updated']) == {'openai_api_key', 'scopus_api_key'}
            assert settings.openai_api_key == secret_val
            assert settings.scopus_api_key == 'els-987654321'

            get_res = client.get('/api/v1/credentials')
            assert get_res.status_code == 200
            by_key = {item['key']: item for item in get_res.json()['credentials']}
            assert by_key['openai_api_key']['configured'] is True
            assert by_key['openai_api_key']['source'] == 'ui'
            assert secret_val not in by_key['openai_api_key']['preview']
            assert '••••' in by_key['openai_api_key']['preview']

            del_res = client.delete('/api/v1/credentials/openai_api_key')
            assert del_res.status_code == 200
            assert not settings.openai_api_key
    finally:
        monkeypatch.undo()
        apply_runtime_credentials()


def test_sidecar_bearer_token_enforcement(monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "api_token", "unit-test-secret-token")
    with TestClient(app) as client:
        no_auth = client.get('/api/v1/health')
        assert no_auth.status_code == 401
        bad_auth = client.get('/api/v1/health', headers={'Authorization': 'Bearer wrong'})
        assert bad_auth.status_code == 401
        good_auth = client.get('/api/v1/health', headers={'Authorization': 'Bearer unit-test-secret-token'})
        assert good_auth.status_code == 200
