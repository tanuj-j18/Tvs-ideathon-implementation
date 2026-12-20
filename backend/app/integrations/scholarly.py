from __future__ import annotations
import httpx
from app.core.config import settings

TIMEOUT=httpx.Timeout(25.0, connect=6.0)

def _clean_doi(value):
    return (value or "").replace("https://doi.org/", "").replace("http://doi.org/", "").strip().lower() or None

def _authors_crossref(items):
    return [" ".join(x for x in [a.get("given"),a.get("family")] if x) for a in items[:12]]

async def search_crossref(query:str, limit:int=10):
    params={"query.bibliographic":query,"rows":min(max(limit,1),50)}
    if settings.crossref_mailto: params["mailto"]=settings.crossref_mailto
    async with httpx.AsyncClient(timeout=TIMEOUT,headers={"User-Agent":"TVS-RiDE/1.0"}) as c:
        r=await c.get("https://api.crossref.org/works",params=params); r.raise_for_status(); items=r.json().get("message",{}).get("items",[])
    out=[]
    for x in items:
        title=(x.get("title") or [None])[0]
        if not title: continue
        date=x.get("published-print") or x.get("published-online") or x.get("created") or {}
        parts=(date.get("date-parts") or [[None]])[0]
        out.append({"source_name":"crossref","external_id":x.get("DOI"),"title":title,"abstract":x.get("abstract"),"doi":_clean_doi(x.get("DOI")),"publication_year":parts[0] if parts else None,"authors":_authors_crossref(x.get("author") or []),"venue":(x.get("container-title") or [None])[0],"landing_page_url":x.get("URL"),"open_access_url":None})
    return out

async def search_semantic_scholar(query:str,limit:int=10):
    import asyncio
    headers={}
    if settings.semantic_scholar_api_key: headers["x-api-key"]=settings.semantic_scholar_api_key
    params={"query":query,"limit":min(max(limit,1),100),"fields":"title,abstract,year,authors,venue,externalIds,url,openAccessPdf,citationCount"}
    async with httpx.AsyncClient(timeout=TIMEOUT,headers=headers) as c:
        r=await c.get("https://api.semanticscholar.org/graph/v1/paper/search",params=params)
        if r.status_code == 429:
            await asyncio.sleep(1.2)
            r=await c.get("https://api.semanticscholar.org/graph/v1/paper/search",params=params)
        r.raise_for_status(); items=r.json().get("data",[])
    out=[]
    for x in items:
        if not x.get("title"): continue
        ids=x.get("externalIds") or {}; oa=x.get("openAccessPdf") or {}
        out.append({"source_name":"semantic_scholar","external_id":x.get("paperId"),"title":x["title"],"abstract":x.get("abstract"),"doi":_clean_doi(ids.get("DOI")),"publication_year":x.get("year"),"authors":[a.get("name") for a in (x.get("authors") or [])[:12]],"venue":x.get("venue"),"landing_page_url":x.get("url"),"open_access_url":oa.get("url")})
    return out

async def search_scopus(query:str,limit:int=10):
    if not settings.scopus_api_key: raise ValueError("Scopus is not configured: set SCOPUS_API_KEY")
    params={"query":f'TITLE-ABS-KEY("{query.replace(chr(34), "")}")',"count":min(max(limit,1),25),"view":"STANDARD"}
    async with httpx.AsyncClient(timeout=TIMEOUT,headers={"X-ELS-APIKey":settings.scopus_api_key,"Accept":"application/json"}) as c:
        r=await c.get("https://api.elsevier.com/content/search/scopus",params=params); r.raise_for_status(); entries=r.json().get("search-results",{}).get("entry",[])
    out=[]
    for x in entries:
        title=x.get("dc:title")
        if not title: continue
        doi = _clean_doi(x.get("prism:doi"))
        scopus_web = next((lnk.get("@href") for lnk in (x.get("link") or []) if lnk.get("@ref") == "scopus" and lnk.get("@href")), None)
        landing = scopus_web or (f"https://doi.org/{doi}" if doi else None)
        out.append({"source_name":"scopus","external_id":x.get("eid"),"title":title,"abstract":x.get("dc:description"),"doi":doi,"publication_year":int(x["prism:coverDate"][:4]) if x.get("prism:coverDate","")[:4].isdigit() else None,"authors":x.get("dc:creator"),"venue":x.get("prism:publicationName"),"landing_page_url":landing,"open_access_url":None})
    return out

async def search_web(query:str,limit:int=8):
    if not settings.web_search_api_key or not settings.web_search_endpoint:
        raise ValueError("Web search is not configured: set WEB_SEARCH_API_KEY and WEB_SEARCH_ENDPOINT")
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r=await c.get(settings.web_search_endpoint,params={"q":query,"count":min(max(limit,1),20)},headers={"Authorization":f"Bearer {settings.web_search_api_key}"}); r.raise_for_status(); data=r.json()
    items=data.get("webPages",{}).get("value",data.get("results",[])); out=[]
    for x in items:
        title=x.get("name") or x.get("title"); url=x.get("url")
        if title and url: out.append({"source_name":"web","external_id":url,"title":title,"abstract":x.get("snippet") or x.get("description"),"doi":None,"publication_year":None,"authors":[],"venue":x.get("displayUrl"),"landing_page_url":url,"open_access_url":None})
    return out
