import { type Db, MongoClient } from "mongodb";

/** A throwaway database on MONGODB_TEST_URI, for tests. */
export async function openTestDb(): Promise<{
  db: Db;
  drop: () => Promise<void>;
}> {
  const uri = process.env.MONGODB_TEST_URI;
  if (!uri) throw new Error("MONGODB_TEST_URI is not set");
  const client = await new MongoClient(uri).connect();
  const db = client.db(`chuvasp_test_${crypto.randomUUID().slice(0, 8)}`);
  return {
    db,
    drop: async () => {
      await db.dropDatabase();
      await client.close();
    },
  };
}
