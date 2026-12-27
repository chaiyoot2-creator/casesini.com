const dbUrl = process.env.DATABASE_URL ?? "";
const isPostgres =
  dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://");

const drizzleConfig = {
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql" as const,
  dbCredentials: {
    url: isPostgres
      ? dbUrl
      : "postgresql://postgres:postgres@localhost:5432/casesini",
  },
};

export default drizzleConfig;
