"""Repository boundary rules.

Every public repository function that touches tenant data must take
`tenant_id: uuid.UUID` as a required parameter with no default. The value must
come from the authenticated session dependency.
"""
