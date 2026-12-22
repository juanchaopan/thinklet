import { z } from 'zod';
import { commandDatabaseShape, withCommandDatabaseUrl } from './command-environment.js';

/**
 * The environment variables the content records command (records.ts) reads,
 * and only those: the database, as MIGRATION_DATABASE_URL else DATABASE_URL.
 * No S3, Redis, OIDC or encryption variables are required.
 */
export const recordsEnvironmentSchema = z
  .object(commandDatabaseShape)
  .transform(withCommandDatabaseUrl);

export type RecordsEnvironment = z.output<typeof recordsEnvironmentSchema>;
