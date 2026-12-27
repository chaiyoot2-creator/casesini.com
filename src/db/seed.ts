import { ensureDbReady, closeDb, getDbDriver } from "./index";
import { seedDemoCatalog } from "./seed-data";

async function main() {
  const driver = getDbDriver();
  console.log(`[db:seed] Initializing database (driver=${driver})...`);
  const db = await ensureDbReady();
  const result = await seedDemoCatalog(db);
  console.log(
    `[db:seed] Done. Ensured ${result.productsSeeded} products and ${result.variantsSeeded} variants.`
  );
  await closeDb();
}

main().catch((err) => {
  console.error("[db:seed] Failed:", err);
  process.exit(1);
});
