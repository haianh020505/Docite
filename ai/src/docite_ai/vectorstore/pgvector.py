"""Deprecated pgvector module.

Docite Project III uses ChromaDB PersistentClient. This compatibility module
exists only to produce a clear error for stale imports; new code must import
`ChromaVectorStore` from `docite_ai.vectorstore`.
"""

from docite_ai.vectorstore import ChromaVectorStore

PgVectorStore = ChromaVectorStore
