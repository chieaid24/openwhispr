const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");
const Sqlite = require("better-sqlite3");

let userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "openwhispr-db-"));
const originalLoad = Module._load;

Module._load = function patchedLoad(request, parent, isMain) {
  if (request === "electron") return { app: { getPath: () => userDataDir } };
  return originalLoad.call(this, request, parent, isMain);
};

process.env.NODE_ENV = "test";
const DatabaseManager = require("../../src/helpers/database.js");

function createDb(t) {
  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "openwhispr-db-"));
  const db = new DatabaseManager();
  t.after(() => {
    db.db.close();
    fs.rmSync(userDataDir, { force: true, recursive: true });
  });
  return db;
}

test("fresh databases contain only local application tables", (t) => {
  const db = createDb(t);
  const tables = db.db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map(({ name }) => name)
    .sort();

  assert.deepEqual(tables, ["custom_dictionary", "snippets", "transcriptions"]);
});

test("dictionary values are trimmed, deduplicated, and replaced", (t) => {
  const db = createDb(t);
  db.setDictionary(["  OpenWhispr ", "openwhispr", "Whisper", ""]);
  assert.deepEqual(db.getDictionary(), ["OpenWhispr", "Whisper"]);

  db.setDictionary(["Local only"]);
  assert.deepEqual(db.getDictionary(), ["Local only"]);
});

test("snippets are trimmed, deduplicated, updated, and removed", (t) => {
  const db = createDb(t);
  db.setSnippets([
    { trigger: "  signoff  ", replacement: "  Regards  " },
    { trigger: "SIGNOFF", replacement: "Ignored duplicate" },
  ]);
  assert.deepEqual(db.getSnippets(), [{ trigger: "signoff", replacement: "Regards" }]);

  db.setSnippets([{ trigger: "signoff", replacement: "Best regards" }]);
  assert.deepEqual(db.getSnippets(), [{ trigger: "signoff", replacement: "Best regards" }]);

  db.setSnippets([]);
  assert.deepEqual(db.getSnippets(), []);
});

test("legacy local rows survive schema cleanup while tombstones are removed", (t) => {
  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "openwhispr-db-"));
  const legacy = new Sqlite(path.join(userDataDir, "transcriptions.db"));
  legacy.exec(`
    CREATE TABLE transcriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at TEXT
    );
    INSERT INTO transcriptions (text) VALUES ('kept transcript');
    INSERT INTO transcriptions (text, deleted_at) VALUES ('deleted transcript', datetime('now'));

    CREATE TABLE custom_dictionary (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      word TEXT NOT NULL UNIQUE,
      source TEXT NOT NULL DEFAULT 'manual',
      deleted_at TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO custom_dictionary (word) VALUES ('KeptWord');
    INSERT INTO custom_dictionary (word, deleted_at) VALUES ('DeletedWord', datetime('now'));

    CREATE TABLE snippets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trigger TEXT NOT NULL,
      replacement TEXT NOT NULL,
      sync_status TEXT DEFAULT 'pending',
      deleted_at TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO snippets (trigger, replacement) VALUES ('kept', 'Kept replacement');
    INSERT INTO snippets (trigger, replacement, deleted_at)
      VALUES ('deleted', 'Deleted replacement', datetime('now'));
  `);
  legacy.close();

  const db = new DatabaseManager();
  t.after(() => {
    db.db.close();
    fs.rmSync(userDataDir, { force: true, recursive: true });
  });

  assert.deepEqual(
    db.getTranscriptions().map(({ text }) => text),
    ["kept transcript"]
  );
  assert.deepEqual(db.getDictionary(), ["KeptWord"]);
  assert.deepEqual(db.getSnippets(), [{ trigger: "kept", replacement: "Kept replacement" }]);

  db.setDictionary(["ReplacementWord"]);
  db.setSnippets([{ trigger: "new", replacement: "New replacement" }]);
  assert.deepEqual(db.getDictionary(), ["ReplacementWord"]);
  assert.deepEqual(db.getSnippets(), [{ trigger: "new", replacement: "New replacement" }]);
});
