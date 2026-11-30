// Application-level defaults. The backend remains the source of truth for quotas.
// These values mirror the locked Project III PRD defaults.
export const LIMITS = {
  maxFileSizeMb: 20,
  maxFilesPerUpload: 1,
  maxDocumentsPerOrg: 20,
  maxMembersPerOrg: 20,
  maxTotalStorageMb: 200,
  chatMessageMaxLength: 2000,
  minPasswordLength: 8,
} as const;
