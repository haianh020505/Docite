"""ORM model package.

Every tenant-owned table uses a non-nullable tenant_id foreign key. Business
logic and query code belong in services/repositories, not in model modules.
"""
