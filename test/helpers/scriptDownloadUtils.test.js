const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const https = require("node:https");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");

function makeRequest() {
  const request = new EventEmitter();
  request.destroyed = false;
  request.setTimeout = () => request;
  request.destroy = () => {
    request.destroyed = true;
  };
  return request;
}

test("script download closes redirected HTTPS requests after writing the file", async () => {
  const originalGet = https.get;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "openwhispr-script-download-"));
  const destination = path.join(tmpDir, "model.bin");
  const requests = [];
  let redirectDrained = false;

  https.get = (url, callback) => {
    const request = makeRequest();
    requests.push(request);

    process.nextTick(() => {
      const response = new PassThrough();
      if (url === "https://example.test/start") {
        response.statusCode = 302;
        response.headers = { location: "https://example.test/model.bin" };
        const originalResume = response.resume.bind(response);
        response.resume = () => {
          redirectDrained = true;
          return originalResume();
        };
        callback(response);
        response.end();
        return;
      }

      response.statusCode = 200;
      response.headers = { "content-length": "5" };
      callback(response);
      response.end("model");
    });

    return request;
  };

  try {
    delete require.cache[require.resolve("../../scripts/lib/download-utils.js")];
    const { downloadFile } = require("../../scripts/lib/download-utils.js");
    await downloadFile("https://example.test/start", destination);

    assert.equal(fs.readFileSync(destination, "utf8"), "model");
    assert.equal(redirectDrained, true);
    assert.equal(requests.length, 2);
    assert.equal(requests[1].destroyed, true);
  } finally {
    https.get = originalGet;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
