// A small job board: a JSON API and one page. Run with `npm start`.
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { findJob, loadJobs, searchJobs } from "./lib/jobs.js";

const PORT = Number(process.env.PORT ?? 3000);
const SAVED_JOBS_PATH = new URL("./saved-jobs.json", import.meta.url);
const MAX_BODY_SIZE = 1024 * 1024;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function loadSavedIds(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_SIZE) throw new HttpError(413, "Request body is too large");
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new HttpError(400, "Request body must be a JSON object");
    }
    return body;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, "Request body must contain valid JSON");
  }
}

export function createApp({ savedJobsPath = SAVED_JOBS_PATH } = {}) {
  let mutationQueue = Promise.resolve();

  function mutateSavedIds(mutator) {
    const result = mutationQueue.then(async () => {
      const ids = await loadSavedIds(savedJobsPath);
      const nextIds = mutator(ids);
      await writeFile(savedJobsPath, `${JSON.stringify(nextIds, null, 2)}\n`, "utf8");
      return nextIds;
    });
    mutationQueue = result.catch(() => {});
    return result;
  }

  async function getSavedJobs(jobs) {
    const ids = await loadSavedIds(savedJobsPath);
    return ids.map((id) => findJob(jobs, id)).filter(Boolean);
  }

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs();
        return sendJson(res, 200, searchJobs(jobs, url.searchParams.get("q")));
      }
      if (req.method === "GET" && url.pathname === "/api/saved") {
        return sendJson(res, 200, await getSavedJobs(await loadJobs()));
      }
      if (req.method === "POST" && url.pathname === "/api/saved") {
        const { jobId } = await readJsonBody(req);
        if (typeof jobId !== "string" || !jobId.trim()) {
          throw new HttpError(400, "jobId is required");
        }
        const jobs = await loadJobs();
        if (!findJob(jobs, jobId)) throw new HttpError(404, "Job not found");
        const ids = await mutateSavedIds((savedIds) =>
          savedIds.includes(jobId) ? savedIds : [...savedIds, jobId],
        );
        return sendJson(res, 200, {
          saved: ids.map((id) => findJob(jobs, id)).filter(Boolean),
        });
      }
      const deleteMatch =
        req.method === "DELETE" && url.pathname.match(/^\/api\/saved\/([^/]+)$/);
      if (deleteMatch) {
        let jobId;
        try {
          jobId = decodeURIComponent(deleteMatch[1]);
        } catch {
          throw new HttpError(400, "Invalid jobId");
        }
        const jobs = await loadJobs();
        if (!findJob(jobs, jobId)) throw new HttpError(404, "Job not found");
        const ids = await mutateSavedIds((savedIds) => {
          if (!savedIds.includes(jobId)) throw new HttpError(404, "Job is not saved");
          return savedIds.filter((id) => id !== jobId);
        });
        return sendJson(res, 200, {
          saved: ids.map((id) => findJob(jobs, id)).filter(Boolean),
        });
      }
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/app.js")) {
        const file = url.pathname === "/" ? "index.html" : "app.js";
        const type = file.endsWith(".html") ? "text/html" : "text/javascript";
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }
      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      if (err instanceof HttpError) {
        return sendJson(res, err.status, { error: err.message });
      }
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong" });
    }
  });
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(PORT, () => console.log(`Job board on http://localhost:${PORT}`));
}
