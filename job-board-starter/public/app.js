const list = document.getElementById("jobs");
const savedList = document.getElementById("saved-jobs");
const search = document.getElementById("search");
const status = document.getElementById("status");
let savedJobs = [];

function describeJob(job) {
  return `${job.title} at ${job.company}, ${job.location}. Rs ${job.stipend.toLocaleString("en-IN")} a month.`;
}

async function requestJson(url, options) {
  const res = await fetch(url, options);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Request failed");
  return body;
}

function renderJobs(jobs) {
  list.innerHTML = "";
  for (const job of jobs) {
    const li = document.createElement("li");
    li.className = "job-card";
    const details = document.createElement("span");
    details.className = "job-details";
    details.textContent = describeJob(job);
    const button = document.createElement("button");
    const isSaved = savedJobs.some((savedJob) => savedJob.id === job.id);
    button.textContent = isSaved ? "Saved" : "Save";
    button.disabled = isSaved;
    if (!isSaved) {
      button.addEventListener("click", () => saveJob(job.id));
    }
    li.append(details, button);
    list.append(li);
  }
}

function renderSavedJobs() {
  savedList.replaceChildren();
  if (savedJobs.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = "No saved jobs yet";
    savedList.append(empty);
    return;
  }
  for (const job of savedJobs) {
    const li = document.createElement("li");
    li.className = "job-card";
    const details = document.createElement("span");
    details.className = "job-details";
    details.textContent = describeJob(job);
    const button = document.createElement("button");
    button.textContent = "Remove";
    button.addEventListener("click", () => removeJob(job.id));
    li.append(details, button);
    savedList.append(li);
  }
}

function showError(err) {
  status.textContent = err.message;
}

async function show(query = "") {
  try {
    const jobs = await requestJson(`/api/jobs?q=${encodeURIComponent(query)}`);
    renderJobs(jobs);
  } catch (err) {
    showError(err);
  }
}

async function saveJob(jobId) {
  try {
    const body = await requestJson("/api/saved", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId }),
    });
    savedJobs = body.saved;
    status.textContent = "";
    renderSavedJobs();
    show(search.value);
  } catch (err) {
    showError(err);
  }
}

async function removeJob(jobId) {
  try {
    const body = await requestJson(
      `/api/saved/${encodeURIComponent(jobId)}`,
      { method: "DELETE" },
    );
    savedJobs = body.saved;
    status.textContent = "";
    renderSavedJobs();
    show(search.value);
  } catch (err) {
    showError(err);
  }
}

async function loadSavedJobs() {
  try {
    savedJobs = await requestJson("/api/saved");
    renderSavedJobs();
    await show(search.value);
  } catch (err) {
    showError(err);
  }
}

search.addEventListener("input", () => show(search.value));
renderSavedJobs();
loadSavedJobs();
