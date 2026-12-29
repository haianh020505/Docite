-- After `alembic downgrade 20261102_0007`: the seeded rows are kept in a form the old code accepts.
DO $$
BEGIN
  ASSERT (SELECT status FROM invites WHERE code_hash = 'claimed') = 'used', 'claimed code is active again';
  ASSERT (SELECT count(*) FROM documents) = 1, 'document was lost';
END $$;
