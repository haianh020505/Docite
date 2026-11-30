"""docite_ai/embeddings — embedding model registration for FastEmbed."""

from fastembed import TextEmbedding
from fastembed.common.model_description import ModelSource, PoolingType

E5_SMALL = "intfloat/multilingual-e5-small"


def register_e5_small() -> None:
    """Register the ONNX export of multilingual-e5-small with FastEmbed.

    FastEmbed raises ValueError on a second registration, so this returns early when
    the model is already listed.
    """
    if any(m["model"] == E5_SMALL for m in TextEmbedding.list_supported_models()):
        return
    TextEmbedding.add_custom_model(
        model=E5_SMALL,
        pooling=PoolingType.MEAN,
        normalization=True,
        sources=ModelSource(hf=E5_SMALL),
        dim=384,
        model_file="onnx/model.onnx",
    )
