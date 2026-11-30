# apps/api/app/repositories — Database Access Layer

All SQL queries live here. Every public function touching tenant data takes
`tenant_id: uuid.UUID` as a required parameter with no default. The value comes
from the authenticated session dependency, never from client input.

**Belongs here:** SQLAlchemy async query functions, one file per entity.
**Must not go here:** business logic, FastAPI imports, AI calls.
