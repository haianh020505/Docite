"""Schema metadata checks that run without a database server."""

import re

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, UniqueConstraint

from app.db.base import Base, import_models

import_models()


def test_week_two_schema_contains_all_required_tables() -> None:
    assert set(Base.metadata.tables) == {
        "tenants",
        "users",
        "refresh_tokens",
        "invites",
        "documents",
        "chunks",
        "chat_sessions",
        "messages",
        "password_reset_tokens",
    }


def test_users_keep_global_email_identity_and_active_flag() -> None:
    users = Base.metadata.tables["users"]

    assert "is_active" in users.c
    assert "display_name" in users.c
    assert users.c.display_name.nullable
    assert users.c.display_name.type.length == 100
    assert any(
        isinstance(index, Index)
        and index.unique
        and any("lower(email)" in str(expression) for expression in index.expressions)
        for index in users.indexes
    )
    assert any(
        isinstance(constraint, CheckConstraint) and "role IN" in str(constraint.sqltext)
        for constraint in users.constraints
    )


def test_tenant_owned_child_tables_have_composite_tenant_foreign_keys() -> None:
    expected = {
        "documents": "fk_documents_uploader_tenant",
        "chunks": "fk_chunks_document_tenant",
        "chat_sessions": "fk_chat_sessions_user_tenant",
        "messages": "fk_messages_session_tenant",
        "invites": "fk_invites_creator_tenant",
    }

    for table_name, constraint_name in expected.items():
        table = Base.metadata.tables[table_name]
        foreign_keys = {
            constraint.name
            for constraint in table.constraints
            if isinstance(constraint, ForeignKeyConstraint)
        }
        assert constraint_name in foreign_keys


def test_required_status_and_role_constraints_are_database_constraints() -> None:
    checks = {
        table_name: {
            str(constraint.sqltext)
            for constraint in Base.metadata.tables[table_name].constraints
            if isinstance(constraint, CheckConstraint)
        }
        for table_name in ("documents", "invites", "messages")
    }

    assert any("status IN" in expression for expression in checks["documents"])
    assert any("status IN" in expression for expression in checks["invites"])
    assert any("role IN" in expression for expression in checks["invites"])
    assert any("role IN" in expression for expression in checks["messages"])


def test_document_type_columns_accept_only_known_types() -> None:
    documents = Base.metadata.tables["documents"]
    checks = {
        constraint.name: str(constraint.sqltext)
        for constraint in documents.constraints
        if isinstance(constraint, CheckConstraint)
    }

    for column in ("doc_type", "chunk_method"):
        assert documents.c[column].nullable
        assert documents.c[column].type.length == 16
        # Only these literals pass, so any other value such as "topic" is rejected.
        assert re.findall(r"'(\w+)'", checks[f"ck_documents_{column}"]) == [
            "legal",
            "report",
            "slides",
            "general",
        ]
    assert Base.metadata.tables["chunks"].c.section_path.nullable


def test_chat_sessions_support_manual_titles() -> None:
    chat_sessions = Base.metadata.tables["chat_sessions"]
    column = chat_sessions.c.title_manually_set

    assert not column.nullable
    assert column.default is not None
    assert column.server_default is not None

    refresh_tokens = Base.metadata.tables["refresh_tokens"]
    invites = Base.metadata.tables["invites"]
    documents = Base.metadata.tables["documents"]
    chunks = Base.metadata.tables["chunks"]
    chat_sessions = Base.metadata.tables["chat_sessions"]

    assert any(
        isinstance(constraint, UniqueConstraint) and "token_hash" in str(constraint.columns)
        for constraint in refresh_tokens.constraints
    )
    assert any(
        "user_id" in str(index.columns) and "expires_at" in str(index.columns)
        for index in refresh_tokens.indexes
    )
    assert any("tenant_id" in str(index.columns) for index in invites.indexes)
    assert any(
        "tenant_id" in str(index.columns) and "created_at" in str(index.columns)
        for index in documents.indexes
    )
    assert any(
        "tenant_id" in str(index.columns) and "document_id" in str(index.columns)
        for index in chunks.indexes
    )
    assert any(
        "tenant_id" in str(index.columns) and "user_id" in str(index.columns)
        for index in chat_sessions.indexes
    )
