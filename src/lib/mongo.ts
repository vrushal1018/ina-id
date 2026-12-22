import { GridFSBucket, MongoClient, type Db } from "mongodb";
import bcrypt from "bcryptjs";
import { env } from "@/lib/env";

declare global {
  var __inaMongoClientPromise: Promise<MongoClient> | undefined;
  var __inaMongoUri: string | undefined;
  var __inaMongoInitialized: boolean | undefined;
}

async function getClient(): Promise<MongoClient> {
  const uri = env.MONGODB_URI;
  if (globalThis.__inaMongoUri !== uri) {
    globalThis.__inaMongoClientPromise = undefined;
    globalThis.__inaMongoInitialized = undefined;
    globalThis.__inaMongoUri = uri;
  }
  if (!globalThis.__inaMongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
    });
    globalThis.__inaMongoClientPromise = client.connect().catch((err) => {
      globalThis.__inaMongoClientPromise = undefined;
      throw err;
    });
  }
  return globalThis.__inaMongoClientPromise;
}

export async function getMongoDb(): Promise<Db> {
  const client = await getClient();
  const db = client.db(env.MONGODB_DB_NAME);

  if (!globalThis.__inaMongoInitialized) {
    globalThis.__inaMongoInitialized = true;
    const users = db.collection("users");
    await users.createIndex({ email: 1 }, { unique: true });
    await db.collection("batches").createIndex({ created_at: -1 });
    await db.collection("employees").createIndex({ batch_id: 1, row_number: 1 });
    await db.collection("ina_files.files").createIndex({ filename: 1 });

    const existingCount = await users.countDocuments();
    if (existingCount === 0) {
      const hash = bcrypt.hashSync(env.DEFAULT_ADMIN_PASSWORD, 10);
      await users.insertOne({
        id: "admin-default",
        name: "Ina TechFM Admin",
        email: env.DEFAULT_ADMIN_EMAIL.toLowerCase(),
        password_hash: hash,
        role: "admin",
        created_at: new Date().toISOString(),
      });
    }
  }

  return db;
}

export async function getGridFsBucket(): Promise<GridFSBucket> {
  const db = await getMongoDb();
  return new GridFSBucket(db, { bucketName: "ina_files" });
}
