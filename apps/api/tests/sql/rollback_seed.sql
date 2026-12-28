-- Rows that the downgrades have to convert, not only drop. Used by the CI rollback step.
INSERT INTO tenants (id, name) VALUES ('00000000-0000-0000-0000-000000000001', 'Rollback');
INSERT INTO users (id, tenant_id, email, hashed_password, role)
VALUES ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001',
        'rollback@example.test', 'x', 'admin');
-- 0008: a claimed reusable code must not come back to life as a single-use code.
INSERT INTO invites (tenant_id, created_by, code_hash, role, status, expires_at, is_reusable, use_count)
VALUES ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002',
        'claimed', 'member', 'active', now() + interval '7 days', true, 3);
-- 0011: the older schema does not know the report type.
INSERT INTO documents (tenant_id, uploaded_by, filename, storage_path, size_bytes, content_hash,
                       status, doc_type, chunk_method)
VALUES ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002',
        'a.pdf', 'a.pdf', 1, 'a', 'ready', 'report', 'report');
