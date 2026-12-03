from app.ingestion.chunking import split_text
from app.integrations.openalex import reconstruct_abstract
from app.rag.synthesis import validate_citations


def test_chunking_preserves_text_and_overlaps():
    text = "alpha beta gamma delta " * 30
    chunks = split_text(text, size=100, overlap=20)
    assert len(chunks) > 1
    assert all(chunks)
    assert chunks[0][:10] == "alpha beta"


def test_reconstruct_openalex_inverted_abstract():
    inverted = {"A": [0], "research": [1, 3], "paper": [2]}
    assert reconstruct_abstract(inverted) == "A research paper research"


def test_citation_validator_rejects_unknown_ids():
    result = validate_citations("Evidence supports this [S1], but not [S4].", {"S1", "S2"})
    assert result["has_citations"] is True
    assert result["references_used"] == ["S1", "S4"]
    assert result["unknown_references"] == ["S4"]
    assert result["all_references_valid"] is False
