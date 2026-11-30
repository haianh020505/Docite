from fastembed import TextEmbedding

from docite_ai.embeddings import register_e5_small


def test_register_e5_small_is_idempotent() -> None:
    register_e5_small()
    register_e5_small()

    models = [m["model"] for m in TextEmbedding.list_supported_models()]
    assert "intfloat/multilingual-e5-small" in models
