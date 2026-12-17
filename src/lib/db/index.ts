import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import bcrypt from "bcryptjs";
import { env, isMongoConfigured } from "@/lib/env";
import { getMongoDb } from "@/lib/mongo";

export type BatchStatus =
  | "uploaded"
  | "validating"
  | "ready"
  | "processing"
  | "completed"
  | "failed";

export type GenerationStatus =
  | "pending"
  | "valid"
  | "invalid"
  | "processing"
  | "completed"
  | "failed";

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: string;
  created_at: string;
}

export interface BatchRecord {
  id: string;
  batch_name: string;
  uploaded_by: string;
  uploaded_by_name?: string;
  source_file_name: string;
  total_records: number;
  valid_records: number;
  failed_records: number;
  generated_records: number;
  office_id: string;
  upload_id?: string;
  file_hash?: string;
  is_active?: boolean | number;
  pipeline_version?: number;
  status: BatchStatus;
  created_at: string;
  completed_at: string | null;
}

export interface ValidationErrorItem {
  field: string;
  message: string;
}

export interface EmployeeRecord {
  id: string;
  batch_id: string;
  row_number: number;
  employee_id: string;
  name: string;
  dob: string;
  gender: string;
  doj: string;
  designation: string;
  uid: string;
  emergency_contact: string;
  blood_group: string;
  photo_filename: string;
  photo_storage_key: string | null;
  photo_zoom: number;
  photo_offset_x: number;
  photo_offset_y: number;
  photo_rotation: number;
  office_id: string;
  pdf_storage_key: string | null;
  generation_status: GenerationStatus;
  generation_error: string | null;
  validation_errors: ValidationErrorItem[];
  created_at: string;
  updated_at: string;
}

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(env.DATA_DIR, { recursive: true });
  const dbPath = path.join(env.DATA_DIR, "ina-id.db");
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS batches (
      id TEXT PRIMARY KEY,
      batch_name TEXT NOT NULL,
      uploaded_by TEXT NOT NULL,
      source_file_name TEXT NOT NULL,
      total_records INTEGER NOT NULL DEFAULT 0,
      valid_records INTEGER NOT NULL DEFAULT 0,
      failed_records INTEGER NOT NULL DEFAULT 0,
      generated_records INTEGER NOT NULL DEFAULT 0,
      office_id TEXT NOT NULL DEFAULT 'mumbai-hq',
      upload_id TEXT NOT NULL DEFAULT '',
      file_hash TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'uploaded',
      created_at TEXT NOT NULL,
      completed_at TEXT,
      FOREIGN KEY (uploaded_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      batch_id TEXT NOT NULL,
      row_number INTEGER NOT NULL,
      employee_id TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL DEFAULT '',
      dob TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT '',
      doj TEXT NOT NULL DEFAULT '',
      designation TEXT NOT NULL DEFAULT '',
      uid TEXT NOT NULL DEFAULT '',
      emergency_contact TEXT NOT NULL DEFAULT '',
      blood_group TEXT NOT NULL DEFAULT '',
      photo_filename TEXT NOT NULL DEFAULT '',
      photo_storage_key TEXT,
      photo_zoom REAL NOT NULL DEFAULT 1,
      photo_offset_x REAL NOT NULL DEFAULT 0,
      photo_offset_y REAL NOT NULL DEFAULT 0,
      photo_rotation REAL NOT NULL DEFAULT 0,
      office_id TEXT NOT NULL DEFAULT 'mumbai-hq',
      pdf_storage_key TEXT,
      generation_status TEXT NOT NULL DEFAULT 'pending',
      generation_error TEXT,
      validation_errors TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_employees_batch ON employees(batch_id);
    CREATE INDEX IF NOT EXISTS idx_employees_batch_empid ON employees(batch_id, employee_id);
  `);

  const empCols = db
    .prepare("PRAGMA table_info(employees)")
    .all() as Array<{ name: string }>;
  const colNames = new Set(empCols.map((c) => c.name));
  if (!colNames.has("photo_zoom")) {
    db.exec("ALTER TABLE employees ADD COLUMN photo_zoom REAL NOT NULL DEFAULT 1.05;");
  }
  if (!colNames.has("photo_offset_x")) {
    db.exec("ALTER TABLE employees ADD COLUMN photo_offset_x REAL NOT NULL DEFAULT 0;");
  }
  if (!colNames.has("photo_offset_y")) {
    db.exec("ALTER TABLE employees ADD COLUMN photo_offset_y REAL NOT NULL DEFAULT 0;");
  }
  if (!colNames.has("photo_rotation")) {
    db.exec("ALTER TABLE employees ADD COLUMN photo_rotation REAL NOT NULL DEFAULT 0;");
  }
  if (!colNames.has("office_id")) {
    db.exec("ALTER TABLE employees ADD COLUMN office_id TEXT NOT NULL DEFAULT 'mumbai-hq';");
  }
  const batchCols = db
    .prepare("PRAGMA table_info(batches)")
    .all() as Array<{ name: string }>;
  if (!batchCols.some((c) => c.name === "office_id")) {
    db.exec("ALTER TABLE batches ADD COLUMN office_id TEXT NOT NULL DEFAULT 'mumbai-hq';");
  }
  if (!batchCols.some((c) => c.name === "upload_id")) {
    db.exec("ALTER TABLE batches ADD COLUMN upload_id TEXT NOT NULL DEFAULT '';");
  }
  if (!batchCols.some((c) => c.name === "file_hash")) {
    db.exec("ALTER TABLE batches ADD COLUMN file_hash TEXT NOT NULL DEFAULT '';");
  }
  if (!batchCols.some((c) => c.name === "is_active")) {
    db.exec("ALTER TABLE batches ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;");
  }

  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM users").get() as {
    cnt: number;
  };
  if (countRow.cnt === 0) {
    const hash = bcrypt.hashSync(env.DEFAULT_ADMIN_PASSWORD, 10);
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      "admin-default",
      "Ina TechFM Admin",
      env.DEFAULT_ADMIN_EMAIL.toLowerCase(),
      hash,
      "admin",
      new Date().toISOString()
    );
  }

  dbInstance = db;
  return db;
}

function toPlainRow<T>(row: unknown): T | undefined {
  if (!row || typeof row !== "object") return undefined;
  const copy = { ...(row as Record<string, unknown>) };
  if ("_id" in copy) delete copy._id;
  return copy as T;
}

export async function findUserByEmail(
  email: string
): Promise<UserRecord | undefined> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const doc = await db
      .collection("users")
      .findOne({ email: email.trim().toLowerCase() });
    return toPlainRow<UserRecord>(doc);
  }
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM users WHERE LOWER(email) = LOWER(?)")
    .get(email.trim());
  return toPlainRow<UserRecord>(row);
}

export async function findUserById(
  id: string
): Promise<UserRecord | undefined> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const doc = await db.collection("users").findOne({ id });
    return toPlainRow<UserRecord>(doc);
  }
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
  return toPlainRow<UserRecord>(row);
}

export async function createBatch(params: {
  id: string;
  batchName: string;
  uploadedBy: string;
  sourceFileName: string;
  totalRecords: number;
  validRecords: number;
  failedRecords: number;
  officeId?: string;
  uploadId?: string;
  fileHash?: string;
  isActive?: boolean;
  pipelineVersion?: number;
  status: BatchStatus;
}): Promise<BatchRecord> {
  const now = new Date().toISOString();
  const officeId = params.officeId || "mumbai-hq";
  const uploadId = params.uploadId || "";
  const fileHash = params.fileHash || "";
  const isActive = params.isActive !== false;

  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const user = await findUserById(params.uploadedBy);
    const doc: BatchRecord = {
      id: params.id,
      batch_name: params.batchName,
      uploaded_by: params.uploadedBy,
      uploaded_by_name: user?.name || "Ina TechFM Admin",
      source_file_name: params.sourceFileName,
      total_records: params.totalRecords,
      valid_records: params.validRecords,
      failed_records: params.failedRecords,
      generated_records: 0,
      office_id: officeId,
      upload_id: uploadId,
      file_hash: fileHash,
      is_active: isActive,
      pipeline_version: params.pipelineVersion ?? 2,
      status: params.status,
      created_at: now,
      completed_at: null,
    };
    await db.collection("batches").insertOne({ ...doc });
    return doc;
  }

  const db = getDb();
  db.prepare(
    `INSERT INTO batches (id, batch_name, uploaded_by, source_file_name, total_records, valid_records, failed_records, generated_records, office_id, upload_id, file_hash, is_active, status, created_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, NULL)`
  ).run(
    params.id,
    params.batchName,
    params.uploadedBy,
    params.sourceFileName,
    params.totalRecords,
    params.validRecords,
    params.failedRecords,
    officeId,
    uploadId,
    fileHash,
    isActive ? 1 : 0,
    params.status,
    now
  );
  return (await getBatchById(params.id))!;
}

export async function findBatchesByFileHash(
  fileHash: string
): Promise<BatchRecord[]> {
  if (!fileHash) return [];
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const docs = await db
      .collection("batches")
      .find({ file_hash: fileHash })
      .sort({ created_at: -1 })
      .toArray();
    return docs.map((d) => toPlainRow<BatchRecord>(d)!);
  }
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT b.*, u.name as uploaded_by_name
       FROM batches b
       LEFT JOIN users u ON u.id = b.uploaded_by
       WHERE b.file_hash = ?
       ORDER BY b.created_at DESC`
    )
    .all(fileHash);
  return rows.map((row) => toPlainRow<BatchRecord>(row)!);
}

export async function deactivateAllBatches(): Promise<void> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    await db.collection("batches").updateMany({}, { $set: { is_active: false } });
    return;
  }
  const db = getDb();
  db.prepare("UPDATE batches SET is_active = 0").run();
}

export async function activateUploadByFileHash(
  fileHash: string
): Promise<BatchRecord[]> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    await db.collection("batches").updateMany({}, { $set: { is_active: false } });
    await db
      .collection("batches")
      .updateMany({ file_hash: fileHash }, { $set: { is_active: true } });
    return findBatchesByFileHash(fileHash);
  }
  const db = getDb();
  db.prepare("UPDATE batches SET is_active = 0").run();
  db.prepare("UPDATE batches SET is_active = 1 WHERE file_hash = ?").run(fileHash);
  return findBatchesByFileHash(fileHash);
}

export async function getBatchById(
  batchId: string
): Promise<BatchRecord | undefined> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const doc = await db.collection("batches").findOne({ id: batchId });
    return toPlainRow<BatchRecord>(doc);
  }
  const db = getDb();
  const row = db
    .prepare(
      `SELECT b.*, u.name as uploaded_by_name
       FROM batches b
       LEFT JOIN users u ON u.id = b.uploaded_by
       WHERE b.id = ?`
    )
    .get(batchId);
  return toPlainRow<BatchRecord>(row);
}

export async function listBatches(): Promise<BatchRecord[]> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const hasActive = await db
      .collection("batches")
      .countDocuments({ is_active: true }, { limit: 1 });
    const filter = hasActive > 0 ? { is_active: true } : { is_active: { $ne: false } };
    const docs = await db
      .collection("batches")
      .find(filter)
      .sort({ created_at: -1 })
      .toArray();
    return docs.map((d) => toPlainRow<BatchRecord>(d)!);
  }
  const db = getDb();
  const hasActive = db
    .prepare("SELECT 1 FROM batches WHERE is_active = 1 LIMIT 1")
    .get();
  const rows = db
    .prepare(
      hasActive
        ? `SELECT b.*, u.name as uploaded_by_name
           FROM batches b
           LEFT JOIN users u ON u.id = b.uploaded_by
           WHERE b.is_active = 1
           ORDER BY b.created_at DESC`
        : `SELECT b.*, u.name as uploaded_by_name
           FROM batches b
           LEFT JOIN users u ON u.id = b.uploaded_by
           ORDER BY b.created_at DESC`
    )
    .all();
  return rows.map((row) => toPlainRow<BatchRecord>(row)!);
}

export async function updateBatchStatus(
  batchId: string,
  updates: Partial<{
    total_records: number;
    valid_records: number;
    failed_records: number;
    generated_records: number;
    status: BatchStatus;
    completed_at: string | null;
  }>
): Promise<void> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const setObj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(updates)) {
      if (v !== undefined) setObj[k] = v;
    }
    if (Object.keys(setObj).length > 0) {
      await db.collection("batches").updateOne({ id: batchId }, { $set: setObj });
    }
    return;
  }

  const db = getDb();
  const fields: string[] = [];
  const values: (string | number | null)[] = [];

  for (const [key, val] of Object.entries(updates)) {
    if (val !== undefined) {
      fields.push(`${key} = ?`);
      values.push(val);
    }
  }
  if (fields.length === 0) return;

  values.push(batchId);
  db.prepare(`UPDATE batches SET ${fields.join(", ")} WHERE id = ?`).run(
    ...values
  );
}

export async function deleteBatchById(batchId: string): Promise<void> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    await db.collection("employees").deleteMany({ batch_id: batchId });
    await db.collection("batches").deleteOne({ id: batchId });
    return;
  }
  const db = getDb();
  db.prepare("DELETE FROM batches WHERE id = ?").run(batchId);
}

function mapEmployeeRow(row: Record<string, unknown>): EmployeeRecord {
  let parsedErrors: ValidationErrorItem[] = [];
  if (Array.isArray(row.validation_errors)) {
    parsedErrors = row.validation_errors as ValidationErrorItem[];
  } else {
    try {
      parsedErrors = JSON.parse((row.validation_errors as string) || "[]");
    } catch {
      parsedErrors = [];
    }
  }
  return {
    id: row.id as string,
    batch_id: row.batch_id as string,
    row_number: row.row_number as number,
    employee_id: row.employee_id as string,
    name: row.name as string,
    dob: row.dob as string,
    gender: row.gender as string,
    doj: row.doj as string,
    designation: row.designation as string,
    uid: row.uid as string,
    emergency_contact: row.emergency_contact as string,
    blood_group: row.blood_group as string,
    photo_filename: row.photo_filename as string,
    photo_storage_key: (row.photo_storage_key as string | null) ?? null,
    photo_zoom: typeof row.photo_zoom === "number" ? row.photo_zoom : 1.05,
    photo_offset_x:
      typeof row.photo_offset_x === "number" ? row.photo_offset_x : 0,
    photo_offset_y:
      typeof row.photo_offset_y === "number" ? row.photo_offset_y : 0,
    photo_rotation:
      typeof row.photo_rotation === "number" ? row.photo_rotation : 0,
    office_id: (row.office_id as string) || "mumbai-hq",
    pdf_storage_key: (row.pdf_storage_key as string | null) ?? null,
    generation_status: row.generation_status as GenerationStatus,
    generation_error: (row.generation_error as string | null) ?? null,
    validation_errors: parsedErrors,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
  };
}

export async function insertEmployees(
  employees: (Omit<
    EmployeeRecord,
    | "created_at"
    | "updated_at"
    | "photo_zoom"
    | "photo_offset_x"
    | "photo_offset_y"
    | "photo_rotation"
    | "office_id"
  > &
    Partial<
      Pick<
        EmployeeRecord,
        "photo_zoom" | "photo_offset_x" | "photo_offset_y" | "photo_rotation" | "office_id"
      >
    >)[]
): Promise<void> {
  if (employees.length === 0) return;
  const now = new Date().toISOString();

  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const docs = employees.map((emp) => ({
      ...emp,
      photo_zoom: emp.photo_zoom ?? 1.05,
      photo_offset_x: emp.photo_offset_x ?? 0,
      photo_offset_y: emp.photo_offset_y ?? 0,
      photo_rotation: emp.photo_rotation ?? 0,
      office_id: emp.office_id ?? "mumbai-hq",
      created_at: now,
      updated_at: now,
    }));
    await db.collection("employees").insertMany(docs);
    return;
  }

  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO employees (
      id, batch_id, row_number, employee_id, name, dob, gender, doj,
      designation, uid, emergency_contact, blood_group, photo_filename,
      photo_storage_key, photo_zoom, photo_offset_x, photo_offset_y, photo_rotation, office_id,
      pdf_storage_key, generation_status, generation_error,
      validation_errors, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec("BEGIN");
  try {
    for (const emp of employees) {
      stmt.run(
        emp.id,
        emp.batch_id,
        emp.row_number,
        emp.employee_id,
        emp.name,
        emp.dob,
        emp.gender,
        emp.doj,
        emp.designation,
        emp.uid,
        emp.emergency_contact,
        emp.blood_group,
        emp.photo_filename,
        emp.photo_storage_key,
        emp.photo_zoom ?? 1.05,
        emp.photo_offset_x ?? 0,
        emp.photo_offset_y ?? 0,
        emp.photo_rotation ?? 0,
        emp.office_id ?? "mumbai-hq",
        emp.pdf_storage_key,
        emp.generation_status,
        emp.generation_error,
        JSON.stringify(emp.validation_errors),
        now,
        now
      );
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export async function listAllEmployees(): Promise<EmployeeRecord[]> {
  const activeBatches = await listBatches();
  const activeBatchIds = activeBatches.map((b) => b.id);
  if (activeBatchIds.length === 0) return [];

  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const docs = await db
      .collection("employees")
      .find({ batch_id: { $in: activeBatchIds } })
      .sort({ created_at: -1, row_number: 1 })
      .toArray();
    return docs.map((d) => mapEmployeeRow(d as unknown as Record<string, unknown>));
  }
  const db = getDb();
  const placeholders = activeBatchIds.map(() => "?").join(", ");
  const rows = db
    .prepare(
      `SELECT * FROM employees WHERE batch_id IN (${placeholders}) ORDER BY created_at DESC, row_number ASC`
    )
    .all(...activeBatchIds) as Record<string, unknown>[];
  return rows.map(mapEmployeeRow);
}

export async function getEmployeesByBatch(
  batchId: string
): Promise<EmployeeRecord[]> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const docs = await db
      .collection("employees")
      .find({ batch_id: batchId })
      .sort({ row_number: 1 })
      .toArray();
    return docs.map((d) => mapEmployeeRow(d as unknown as Record<string, unknown>));
  }
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM employees WHERE batch_id = ? ORDER BY row_number ASC"
    )
    .all(batchId) as Record<string, unknown>[];
  return rows.map(mapEmployeeRow);
}

export async function getEmployeeById(
  id: string
): Promise<EmployeeRecord | undefined> {
  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const doc = await db.collection("employees").findOne({ id });
    return doc ? mapEmployeeRow(doc as unknown as Record<string, unknown>) : undefined;
  }
  const db = getDb();
  const row = db.prepare("SELECT * FROM employees WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapEmployeeRow(row) : undefined;
}

export async function updateEmployee(
  id: string,
  updates: Partial<{
    photo_storage_key: string | null;
    photo_zoom: number;
    photo_offset_x: number;
    photo_offset_y: number;
    photo_rotation: number;
    office_id: string;
    pdf_storage_key: string | null;
    generation_status: GenerationStatus;
    generation_error: string | null;
    validation_errors: ValidationErrorItem[];
  }>
): Promise<void> {
  const now = new Date().toISOString();

  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const setObj: Record<string, unknown> = { updated_at: now };
    for (const [k, v] of Object.entries(updates)) {
      if (v !== undefined) setObj[k] = v;
    }
    await db.collection("employees").updateOne({ id }, { $set: setObj });
    return;
  }

  const db = getDb();
  const fields: string[] = ["updated_at = ?"];
  const values: (string | number | null)[] = [now];

  if (updates.photo_storage_key !== undefined) {
    fields.push("photo_storage_key = ?");
    values.push(updates.photo_storage_key);
  }
  if (updates.photo_zoom !== undefined) {
    fields.push("photo_zoom = ?");
    values.push(updates.photo_zoom);
  }
  if (updates.photo_offset_x !== undefined) {
    fields.push("photo_offset_x = ?");
    values.push(updates.photo_offset_x);
  }
  if (updates.photo_offset_y !== undefined) {
    fields.push("photo_offset_y = ?");
    values.push(updates.photo_offset_y);
  }
  if (updates.photo_rotation !== undefined) {
    fields.push("photo_rotation = ?");
    values.push(updates.photo_rotation);
  }
  if (updates.office_id !== undefined) {
    fields.push("office_id = ?");
    values.push(updates.office_id);
  }
  if (updates.pdf_storage_key !== undefined) {
    fields.push("pdf_storage_key = ?");
    values.push(updates.pdf_storage_key);
  }
  if (updates.generation_status !== undefined) {
    fields.push("generation_status = ?");
    values.push(updates.generation_status);
  }
  if (updates.generation_error !== undefined) {
    fields.push("generation_error = ?");
    values.push(updates.generation_error);
  }
  if (updates.validation_errors !== undefined) {
    fields.push("validation_errors = ?");
    values.push(JSON.stringify(updates.validation_errors));
  }

  values.push(id);
  db.prepare(`UPDATE employees SET ${fields.join(", ")} WHERE id = ?`).run(
    ...values
  );
}

export async function updateBatchOffice(
  batchId: string,
  officeId: string
): Promise<void> {
  const now = new Date().toISOString();

  if (isMongoConfigured()) {
    const db = await getMongoDb();
    const batch = await getBatchById(batchId);
    if (!batch) return;
    await db.collection("batches").updateOne(
      { id: batchId },
      {
        $set: {
          office_id: officeId,
          generated_records: 0,
          status: batch.valid_records > 0 ? "ready" : batch.status,
        },
      }
    );
    await db.collection("employees").updateMany(
      { batch_id: batchId, generation_status: "completed" },
      {
        $set: {
          office_id: officeId,
          pdf_storage_key: null,
          generation_status: "valid",
          updated_at: now,
        },
      }
    );
    await db.collection("employees").updateMany(
      { batch_id: batchId, generation_status: { $ne: "completed" } },
      { $set: { office_id: officeId, pdf_storage_key: null, updated_at: now } }
    );
    return;
  }

  const db = getDb();
  db.exec("BEGIN");
  try {
    db.prepare(
      "UPDATE batches SET office_id = ?, generated_records = 0, status = CASE WHEN valid_records > 0 THEN 'ready' ELSE status END WHERE id = ?"
    ).run(officeId, batchId);
    db.prepare(
      "UPDATE employees SET office_id = ?, pdf_storage_key = NULL, generation_status = CASE WHEN generation_status = 'completed' THEN 'valid' ELSE generation_status END, updated_at = ? WHERE batch_id = ?"
    ).run(officeId, now, batchId);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
