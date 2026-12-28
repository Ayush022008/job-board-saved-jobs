import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server.js";

async function createSavedJobsServer(t, savedJobsPath) {
  const server = createApp({ savedJobsPath });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  };
  t.after(close);
  return { baseUrl: `http://127.0.0.1:${server.address().port}`, close };
}

async function createStorage(t) {
  const directory = await mkdtemp(join(tmpdir(), "job-board-saved-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return join(directory, "saved-jobs.json");
}

async function readJson(response) {
  return { status: response.status, body: await response.json() };
}

test("saves a job and lists saved jobs", async (t) => {
  const storage = await createStorage(t);
  const { baseUrl } = await createSavedJobsServer(t, storage);

  const saved = await readJson(
    await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j1" }),
    }),
  );
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.saved.map((job) => job.id), ["j1"]);

  const listed = await readJson(await fetch(`${baseUrl}/api/saved`));
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.map((job) => job.id), ["j1"]);
});

test("saving the same job twice does not create duplicates", async (t) => {
  const storage = await createStorage(t);
  const { baseUrl } = await createSavedJobsServer(t, storage);
  const options = {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "j3" }),
  };

  await fetch(`${baseUrl}/api/saved`, options);
  await fetch(`${baseUrl}/api/saved`, options);
  const listed = await readJson(await fetch(`${baseUrl}/api/saved`));
  assert.deepEqual(listed.body.map((job) => job.id), ["j3"]);
});

test("rejects missing and unknown job IDs with JSON errors", async (t) => {
  const storage = await createStorage(t);
  const { baseUrl } = await createSavedJobsServer(t, storage);
  const options = (body) => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  const missing = await readJson(
    await fetch(`${baseUrl}/api/saved`, options({})),
  );
  assert.equal(missing.status, 400);
  assert.match(missing.body.error, /jobId is required/);

  const unknown = await readJson(await fetch(
    `${baseUrl}/api/saved`,
    options({ jobId: "unknown" }),
  ));
  assert.equal(unknown.status, 404);
  assert.match(unknown.body.error, /Job not found/);
});

test("deletes a saved job and returns 404 when it is not saved", async (t) => {
  const storage = await createStorage(t);
  const { baseUrl } = await createSavedJobsServer(t, storage);
  await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "j4" }),
  });

  const deleted = await readJson(
    await fetch(`${baseUrl}/api/saved/j4`, { method: "DELETE" }),
  );
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body.saved, []);

  const missing = await readJson(
    await fetch(`${baseUrl}/api/saved/j4`, { method: "DELETE" }),
  );
  assert.equal(missing.status, 404);
  assert.match(missing.body.error, /not saved/);
});

test("saved jobs persist across reads and server restarts", async (t) => {
  const storage = await createStorage(t);
  const first = await createSavedJobsServer(t, storage);
  await fetch(`${first.baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "j8" }),
  });
  await first.close();

  const second = await createSavedJobsServer(t, storage);
  const listed = await readJson(await fetch(`${second.baseUrl}/api/saved`));
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.map((job) => job.id), ["j8"]);
});
