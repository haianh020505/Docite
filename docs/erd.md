# Docite — ERD

```mermaid
erDiagram
    TENANTS ||--o{ USERS : contains
    USERS ||--o{ REFRESH_TOKENS : owns
    USERS ||--o{ PASSWORD_RESET_TOKENS : owns
    USERS ||--o{ INVITES : creates
    TENANTS ||--o{ INVITES : scopes
    TENANTS ||--o{ DOCUMENTS : owns
    USERS ||--o{ DOCUMENTS : uploads
    DOCUMENTS ||--o{ CHUNKS : contains
    TENANTS ||--o{ CHUNKS : scopes
    USERS ||--o{ CHAT_SESSIONS : owns
    TENANTS ||--o{ CHAT_SESSIONS : scopes
    CHAT_SESSIONS ||--o{ MESSAGES : contains
    TENANTS ||--o{ MESSAGES : scopes
    REFRESH_TOKENS ||--o| REFRESH_TOKENS : replaces

    TENANTS {
        uuid id PK
        string name
        bigint storage_quota_bytes
        bigint storage_used_bytes
        int max_documents
        int document_count
    }
    USERS {
        uuid id PK
        uuid tenant_id FK
        string email UK
        string hashed_password
        string role
        boolean is_active
    }
    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        string token_hash UK
        datetime expires_at
        datetime used_at
        datetime revoked_at
        uuid replaced_by_id FK
    }
    PASSWORD_RESET_TOKENS {
        uuid id PK
        uuid user_id FK
        string otp_hash UK
        datetime expires_at
        int failed_attempts
        datetime used_at
        string recovery_proof_hash UK
        datetime recovery_proof_expires_at
        datetime recovery_proof_used_at
        datetime created_at
    }
    INVITES {
        uuid id PK
        uuid tenant_id FK
        uuid created_by FK
        string code_hash UK
        string role
        string status
        datetime expires_at
    }
    DOCUMENTS {
        uuid id PK
        uuid tenant_id FK
        uuid uploaded_by FK
        string filename
        bigint size_bytes
        string status
        int page_count
        int chunk_count
    }
    CHUNKS {
        uuid id PK
        uuid tenant_id FK
        uuid document_id FK
        int chunk_index
        int page_number
        text content
    }
    CHAT_SESSIONS {
        uuid id PK
        uuid tenant_id FK
        uuid user_id FK
        string title
    }
    MESSAGES {
        uuid id PK
        uuid tenant_id FK
        uuid session_id FK
        string role
        text content
        json sources
    }
```

## Isolation notes

- Every tenant-owned table carries a non-null `tenant_id` referencing `tenants.id`.
- Document uploader, chunk document, invite creator, chat-session owner and message session use composite foreign keys containing `tenant_id`.
- Those composite keys reject parent-child links that cross tenant boundaries at the database layer.
- `refresh_tokens` is user-owned and follows the user foreign key; access remains controlled by the authenticated user/session boundary.
- `password_reset_tokens` is user-owned (cascades on user deletion) and scoped by user identity for OTP verification and rate limiting.
