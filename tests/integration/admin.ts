import postgres from "postgres";
import { adminUrl, TEST_APP_LOGIN, TEST_APP_PASSWORD } from "./db-urls";

export async function recreateDatabase(name: string): Promise<void> {
  const sql = postgres(adminUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql.unsafe(`drop database if exists ${name} with (force)`);
    await sql.unsafe(`create database ${name}`);
  } finally {
    await sql.end();
  }
}

/** Creates the test LOGIN user as a member of the migration-created loopleads_app role. */
export async function ensureAppLogin(): Promise<void> {
  const sql = postgres(adminUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql.unsafe(`
      do $$ begin
        if not exists (select 1 from pg_roles where rolname = '${TEST_APP_LOGIN}') then
          create role ${TEST_APP_LOGIN} login password '${TEST_APP_PASSWORD}';
        end if;
      end $$;`);
    await sql.unsafe(`grant loopleads_app to ${TEST_APP_LOGIN}`);
  } finally {
    await sql.end();
  }
}
