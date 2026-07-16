const Database = require("better-sqlite3");
const path = require("path");
const { app } = require("electron");
const debugLogger = require("./debugLogger");

const TRANSCRIPTION_COLUMNS = [
  "raw_text TEXT",
  "has_audio INTEGER NOT NULL DEFAULT 0",
  "audio_duration_ms INTEGER",
  "provider TEXT",
  "model TEXT",
  "status TEXT NOT NULL DEFAULT 'completed'",
  "error_message TEXT",
  "error_code TEXT",
];

function normalizeStrings(values) {
  const unique = new Map();
  for (const value of Array.isArray(values) ? values : []) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!unique.has(key)) unique.set(key, trimmed);
  }
  return [...unique.values()];
}

function normalizeSnippets(values) {
  const unique = new Map();
  for (const value of Array.isArray(values) ? values : []) {
    if (!value || typeof value !== "object") continue;
    const trigger = typeof value.trigger === "string" ? value.trigger.trim() : "";
    const replacement = typeof value.replacement === "string" ? value.replacement.trim() : "";
    if (!trigger || !replacement) continue;
    const key = trigger.toLowerCase();
    if (!unique.has(key)) unique.set(key, { trigger, replacement });
  }
  return [...unique.values()];
}

class DatabaseManager {
  constructor() {
    this.db = null;
    this.initDatabase();
  }

  initDatabase() {
    try {
      const fileName =
        process.env.NODE_ENV === "development" ? "transcriptions-dev.db" : "transcriptions.db";
      this.db = new Database(path.join(app.getPath("userData"), fileName));
      this.db.pragma("journal_mode = WAL");

      this.db.exec(`
        CREATE TABLE IF NOT EXISTS transcriptions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          text TEXT NOT NULL,
          raw_text TEXT,
          timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          has_audio INTEGER NOT NULL DEFAULT 0,
          audio_duration_ms INTEGER,
          provider TEXT,
          model TEXT,
          status TEXT NOT NULL DEFAULT 'completed',
          error_message TEXT,
          error_code TEXT
        );

        CREATE TABLE IF NOT EXISTS custom_dictionary (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          word TEXT NOT NULL UNIQUE,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS snippets (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          trigger TEXT NOT NULL UNIQUE,
          replacement TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);

      this.ensureColumns("transcriptions", TRANSCRIPTION_COLUMNS);
      this.ensureColumns("custom_dictionary", ["updated_at DATETIME"]);
      this.ensureColumns("snippets", ["updated_at DATETIME"]);
      this.removeLegacyTombstones("transcriptions");
      this.removeLegacyTombstones("custom_dictionary");
      this.removeLegacyTombstones("snippets");
      return true;
    } catch (error) {
      debugLogger.error("Database initialization failed", { error: error.message }, "database");
      throw error;
    }
  }

  ensureColumns(table, definitions) {
    const existing = new Set(this.db.pragma(`table_info('${table}')`).map((column) => column.name));
    for (const definition of definitions) {
      const name = definition.split(/\s+/, 1)[0];
      if (!existing.has(name)) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
    }
  }

  removeLegacyTombstones(table) {
    const columns = new Set(this.db.pragma(`table_info('${table}')`).map((column) => column.name));
    if (columns.has("deleted_at")) {
      this.db.prepare(`DELETE FROM ${table} WHERE deleted_at IS NOT NULL`).run();
    }
  }

  requireDatabase() {
    if (!this.db) throw new Error("Database not initialized");
  }

  saveTranscription(
    text,
    rawText = null,
    { status = "completed", errorMessage = null, errorCode = null } = {}
  ) {
    try {
      this.requireDatabase();
      const result = this.db
        .prepare(
          "INSERT INTO transcriptions (text, raw_text, status, error_message, error_code) VALUES (?, ?, ?, ?, ?)"
        )
        .run(text, rawText, status, errorMessage, errorCode);
      const transcription = this.getTranscriptionById(result.lastInsertRowid);
      return { id: result.lastInsertRowid, success: true, transcription };
    } catch (error) {
      debugLogger.error("Error saving transcription", { error: error.message }, "database");
      throw error;
    }
  }

  getTranscriptions(limit = 50, { includeDiscarded = false } = {}) {
    try {
      this.requireDatabase();
      const where = includeDiscarded ? "" : "WHERE status != 'discarded'";
      return this.db
        .prepare(`SELECT * FROM transcriptions ${where} ORDER BY timestamp DESC LIMIT ?`)
        .all(limit);
    } catch (error) {
      debugLogger.error("Error getting transcriptions", { error: error.message }, "database");
      throw error;
    }
  }

  clearTranscriptions() {
    try {
      this.requireDatabase();
      const result = this.db.prepare("DELETE FROM transcriptions").run();
      return { cleared: result.changes, success: true };
    } catch (error) {
      debugLogger.error("Error clearing transcriptions", { error: error.message }, "database");
      throw error;
    }
  }

  deleteTranscription(id) {
    try {
      this.requireDatabase();
      const result = this.db.prepare("DELETE FROM transcriptions WHERE id = ?").run(id);
      return { success: result.changes > 0, id };
    } catch (error) {
      debugLogger.error("Error deleting transcription", { error: error.message }, "database");
      throw error;
    }
  }

  updateTranscriptionAudio(id, { hasAudio, audioDurationMs, provider, model }) {
    try {
      this.requireDatabase();
      this.db
        .prepare(
          "UPDATE transcriptions SET has_audio = ?, audio_duration_ms = ?, provider = ?, model = ? WHERE id = ?"
        )
        .run(hasAudio, audioDurationMs, provider, model, id);
      return { success: true };
    } catch (error) {
      debugLogger.error("Error updating transcription audio", { error: error.message }, "database");
      throw error;
    }
  }

  updateTranscriptionText(id, text, rawText) {
    try {
      this.requireDatabase();
      this.db
        .prepare("UPDATE transcriptions SET text = ?, raw_text = ? WHERE id = ?")
        .run(text, rawText, id);
      return { success: true };
    } catch (error) {
      debugLogger.error("Error updating transcription text", { error: error.message }, "database");
      throw error;
    }
  }

  updateTranscriptionStatus(id, status, errorMessage = null, errorCode = null) {
    try {
      this.requireDatabase();
      this.db
        .prepare(
          "UPDATE transcriptions SET status = ?, error_message = ?, error_code = ? WHERE id = ?"
        )
        .run(status, errorMessage, errorCode, id);
      return { success: true };
    } catch (error) {
      debugLogger.error(
        "Error updating transcription status",
        { error: error.message },
        "database"
      );
      throw error;
    }
  }

  getTranscriptionById(id) {
    try {
      this.requireDatabase();
      return this.db.prepare("SELECT * FROM transcriptions WHERE id = ?").get(id) || null;
    } catch (error) {
      debugLogger.error("Error getting transcription by id", { error: error.message }, "database");
      throw error;
    }
  }

  clearAudioFlags(ids) {
    try {
      this.requireDatabase();
      if (!Array.isArray(ids) || ids.length === 0) return { success: true };
      const update = this.db.prepare("UPDATE transcriptions SET has_audio = 0 WHERE id = ?");
      this.db.transaction((values) => values.forEach((id) => update.run(id)))(ids);
      return { success: true };
    } catch (error) {
      debugLogger.error("Error clearing audio flags", { error: error.message }, "database");
      throw error;
    }
  }

  getDictionary() {
    try {
      this.requireDatabase();
      return this.db
        .prepare("SELECT word FROM custom_dictionary ORDER BY id ASC")
        .all()
        .map((row) => row.word);
    } catch (error) {
      debugLogger.error("Error getting dictionary", { error: error.message }, "database");
      throw error;
    }
  }

  setDictionary(words) {
    try {
      this.requireDatabase();
      const cleaned = normalizeStrings(words);
      const replace = this.db.transaction(() => {
        this.db.prepare("DELETE FROM custom_dictionary").run();
        const insert = this.db.prepare(
          "INSERT INTO custom_dictionary (word, updated_at) VALUES (?, datetime('now'))"
        );
        cleaned.forEach((word) => insert.run(word));
      });
      replace();
      return { success: true };
    } catch (error) {
      debugLogger.error("Error setting dictionary", { error: error.message }, "database");
      throw error;
    }
  }

  getSnippets() {
    try {
      this.requireDatabase();
      return this.db.prepare("SELECT trigger, replacement FROM snippets ORDER BY id ASC").all();
    } catch (error) {
      debugLogger.error("Error getting snippets", { error: error.message }, "database");
      throw error;
    }
  }

  setSnippets(snippets) {
    try {
      this.requireDatabase();
      const cleaned = normalizeSnippets(snippets);
      const replace = this.db.transaction(() => {
        this.db.prepare("DELETE FROM snippets").run();
        const insert = this.db.prepare(
          "INSERT INTO snippets (trigger, replacement, updated_at) VALUES (?, ?, datetime('now'))"
        );
        cleaned.forEach(({ trigger, replacement }) => insert.run(trigger, replacement));
      });
      replace();
      return { success: true };
    } catch (error) {
      debugLogger.error("Error setting snippets", { error: error.message }, "database");
      throw error;
    }
  }
}

module.exports = DatabaseManager;
