// src/storage/jobcard-db.ts
import type { JobCard, AuditResult, FollowUpMessage, SolveResult, Subject } from "@/types/jobcard";

let _dbPromise: Promise<any> | null = null;

async function getDb() {
  if (!_dbPromise) {
    _dbPromise = (async () => {
      const { default: Database } = await import("@tauri-apps/plugin-sql");
      const db = await Database.load("sqlite:jobcard.db");
      await migrate(db);
      return db;
    })();
  }
  return _dbPromise;
}

async function migrate(db: any) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS job_cards (
      id TEXT PRIMARY KEY,
      stage TEXT NOT NULL DEFAULT 'image_uploaded',
      image_path TEXT NOT NULL DEFAULT '',
      image_thumbnail TEXT NOT NULL DEFAULT '',
      ocr_raw TEXT NOT NULL DEFAULT '',
      ocr_corrected TEXT NOT NULL DEFAULT '',
      expert_solution TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS solve_results (
      id TEXT PRIMARY KEY,
      card_id TEXT NOT NULL REFERENCES job_cards(id) ON DELETE CASCADE,
      model TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS audit_results (
      id TEXT PRIMARY KEY,
      card_id TEXT NOT NULL REFERENCES job_cards(id) ON DELETE CASCADE,
      model TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS follow_up_messages (
      id TEXT PRIMARY KEY,
      card_id TEXT NOT NULL REFERENCES job_cards(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      model TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_solve_card ON solve_results(card_id);`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_audit_card ON audit_results(card_id);`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_followup_card ON follow_up_messages(card_id);`);
  // Migration: add subject column
  try { await db.execute(`ALTER TABLE job_cards ADD COLUMN subject TEXT NOT NULL DEFAULT 'math'`); } catch {}
  // Migration: add image_paths (JSON array) and image_thumbnails (JSON array)
  try { await db.execute(`ALTER TABLE job_cards ADD COLUMN image_paths TEXT`); } catch {}
  try { await db.execute(`ALTER TABLE job_cards ADD COLUMN image_thumbnails TEXT`); } catch {}
}

// ── Cards ──────────────────────────────────────────────────────────────────

export async function dbInsertCard(card: JobCard): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO job_cards
       (id, stage, subject, image_path, image_thumbnail, image_paths, image_thumbnails,
        ocr_raw, ocr_corrected, expert_solution, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      card.id, card.stage, card.subject,
      card.imagePaths[0] ?? "",
      card.imageThumbnails[0] ?? "",
      JSON.stringify(card.imagePaths),
      JSON.stringify(card.imageThumbnails),
      card.ocrRaw, card.ocrCorrected, card.expertSolution,
      card.createdAt, card.updatedAt,
    ]
  );
}

export async function dbUpdateCard(
  id: string,
  fields: Partial<Pick<JobCard, "stage" | "subject" | "ocrRaw" | "ocrCorrected" | "expertSolution" | "imagePaths" | "imageThumbnails">>
): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  const sets: string[] = ["updated_at = $1"];
  const vals: any[] = [now];
  let i = 2;
  if (fields.stage !== undefined)         { sets.push(`stage = $${i++}`);             vals.push(fields.stage); }
  if (fields.subject !== undefined)       { sets.push(`subject = $${i++}`);           vals.push(fields.subject); }
  if (fields.ocrRaw !== undefined)        { sets.push(`ocr_raw = $${i++}`);           vals.push(fields.ocrRaw); }
  if (fields.ocrCorrected !== undefined)  { sets.push(`ocr_corrected = $${i++}`);     vals.push(fields.ocrCorrected); }
  if (fields.expertSolution !== undefined){ sets.push(`expert_solution = $${i++}`);   vals.push(fields.expertSolution); }
  if (fields.imagePaths !== undefined) {
    sets.push(`image_paths = $${i++}`);      vals.push(JSON.stringify(fields.imagePaths));
    sets.push(`image_path = $${i++}`);       vals.push(fields.imagePaths[0] ?? "");
  }
  if (fields.imageThumbnails !== undefined) {
    sets.push(`image_thumbnails = $${i++}`); vals.push(JSON.stringify(fields.imageThumbnails));
    sets.push(`image_thumbnail = $${i++}`);  vals.push(fields.imageThumbnails[0] ?? "");
  }
  vals.push(id);
  await db.execute(`UPDATE job_cards SET ${sets.join(", ")} WHERE id = $${i}`, vals);
}

export async function dbDeleteCard(id: string): Promise<void> {
  const db = await getDb();
  // Child rows deleted automatically via ON DELETE CASCADE
  await db.execute(`DELETE FROM job_cards WHERE id = $1`, [id]);
}

export async function dbLoadAllCards(): Promise<JobCard[]> {
  const db = await getDb();
  const rows: any[] = await db.select(`SELECT * FROM job_cards ORDER BY created_at DESC`);
  const solves: any[] = await db.select(`SELECT * FROM solve_results ORDER BY created_at ASC`);
  const audits: any[] = await db.select(`SELECT * FROM audit_results ORDER BY created_at ASC`);
  const msgs: any[] = await db.select(`SELECT * FROM follow_up_messages ORDER BY created_at ASC`);

  return rows.map((r) => {
    // Backward compat: if image_paths JSON exists use it, else wrap single path
    const imagePaths: string[] = r.image_paths
      ? JSON.parse(r.image_paths)
      : [r.image_path].filter(Boolean);
    const imageThumbnails: string[] = r.image_thumbnails
      ? JSON.parse(r.image_thumbnails)
      : [r.image_thumbnail].filter(Boolean);

    return {
      id: r.id,
      stage: r.stage,
      subject: (r.subject ?? "math") as Subject,
      imagePaths,
      imageThumbnails,
      ocrRaw: r.ocr_raw,
      ocrCorrected: r.ocr_corrected,
      expertSolution: r.expert_solution,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      solveResults: solves
        .filter((s) => s.card_id === r.id)
        .map((s) => ({ id: s.id, cardId: s.card_id, model: s.model, content: s.content, createdAt: s.created_at })),
      auditResults: audits
        .filter((a) => a.card_id === r.id)
        .map((a) => ({ id: a.id, cardId: a.card_id, model: a.model, content: a.content, createdAt: a.created_at })),
      followUpMessages: msgs
        .filter((m) => m.card_id === r.id)
        .map((m) => ({ id: m.id, cardId: m.card_id, role: m.role, content: m.content, model: m.model, createdAt: m.created_at })),
    };
  });
}

// ── Solve results ──────────────────────────────────────────────────────────
export async function dbInsertSolveResult(result: SolveResult): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO solve_results (id, card_id, model, content, created_at) VALUES ($1,$2,$3,$4,$5)`,
    [result.id, result.cardId, result.model, result.content, result.createdAt]
  );
}

// ── Audit results ──────────────────────────────────────────────────────────
export async function dbInsertAudit(audit: AuditResult): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO audit_results (id, card_id, model, content, created_at) VALUES ($1,$2,$3,$4,$5)`,
    [audit.id, audit.cardId, audit.model, audit.content, audit.createdAt]
  );
}

// ── Follow-up messages ─────────────────────────────────────────────────────
export async function dbInsertFollowUp(msg: FollowUpMessage): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO follow_up_messages (id, card_id, role, content, model, created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
    [msg.id, msg.cardId, msg.role, msg.content, msg.model, msg.createdAt]
  );
}
