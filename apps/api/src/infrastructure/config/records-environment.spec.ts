import { recordsEnvironmentSchema } from './records-environment.js';

const migrationUrl = 'postgresql://owner:secret@direct.example:5432/app';
const pooledUrl = 'postgresql://user:secret@pooled.example:5432/app';

function failingVariables(input: Record<string, unknown>): string[] {
  const result = recordsEnvironmentSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => String(issue.path[0]));
}

describe('recordsEnvironmentSchema', () => {
  it('needs only the database URL', () => {
    expect(recordsEnvironmentSchema.parse({ DATABASE_URL: pooledUrl })).toEqual({
      DATABASE_URL: pooledUrl,
    });
  });

  it('prefers MIGRATION_DATABASE_URL over DATABASE_URL', () => {
    expect(
      recordsEnvironmentSchema.parse({
        MIGRATION_DATABASE_URL: migrationUrl,
        DATABASE_URL: pooledUrl,
      }),
    ).toEqual({ DATABASE_URL: migrationUrl });
  });

  it('counts an empty MIGRATION_DATABASE_URL as unset', () => {
    expect(
      recordsEnvironmentSchema.parse({
        MIGRATION_DATABASE_URL: '',
        DATABASE_URL: pooledUrl,
      }),
    ).toEqual({ DATABASE_URL: pooledUrl });
  });

  it('refuses an environment with neither database URL', () => {
    expect(failingVariables({})).toEqual(['MIGRATION_DATABASE_URL']);
  });
});
