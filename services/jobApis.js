/*
 * Talks to the two job APIs and returns results in one common shape:
 *   { source, externalId, title, company, location, level, url, publishedAt, snippet, tags }
 *
 * Remotive   – https://remotive.com/api/remote-jobs        (free, no key; please link back to Remotive)
 * Arbeitnow  – https://www.arbeitnow.com/api/job-board-api (free, no key; please link back to Arbeitnow)
 */
const ApiCache = require("../models/ApiCache");

const REMOTIVE_URL = "https://remotive.com/api/remote-jobs";
const ARBEITNOW_URL = "https://www.arbeitnow.com/api/job-board-api";

// Options shown in the search form
const REMOTIVE_CATEGORIES = [
  { value: "software-dev", label: "Software Development" },
  { value: "data", label: "Data" },
  { value: "devops", label: "DevOps / Sysadmin" },
  { value: "qa", label: "QA" },
  { value: "product", label: "Product" },
  { value: "design", label: "Design" },
];

/* ---------- helpers ---------- */

function stripHtml(html = "") {
  return html
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/&[a-z]+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function snippetOf(html, length = 220) {
  const text = stripHtml(html);
  return text.length > length ? text.slice(0, length).trimEnd() + "…" : text;
}

function matchesKeyword(job, keyword) {
  if (!keyword) return true;
  const haystack = `${job.title} ${job.company} ${job.tags.join(" ")}`.toLowerCase();
  return keyword
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

// Fetch JSON, using a one-hour MongoDB cache keyed by URL
async function fetchJsonCached(url) {
  const cached = await ApiCache.findOne({ key: url });
  if (cached) return { data: cached.data, fromCache: true };

  const headers = { Accept: "application/json", "User-Agent": "JobTrail/1.0" };
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (!response.ok) {
    throw new Error(`The jobs API responded with status ${response.status}`);
  }
  const data = await response.json();

  await ApiCache.updateOne(
    { key: url },
    { $set: { data, createdAt: new Date() } },
    { upsert: true }
  );
  return { data, fromCache: false };
}

/* ---------- Arbeitnow ---------- */

async function searchArbeitnow({ keyword, remoteOnly, page = 1 }) {
  const params = new URLSearchParams({ page: String(page) });
  const { data, fromCache } = await fetchJsonCached(`${ARBEITNOW_URL}?${params}`);

  const jobs = (data.data || [])
    .map((j) => ({
      source: "Arbeitnow",
      externalId: String(j.slug),
      title: j.title,
      company: j.company_name || "Unknown company",
      location: j.remote ? `Remote · ${j.location || "Anywhere"}` : j.location || "Not listed",
      level: (j.job_types || []).join(", "),
      url: j.url || "",
      publishedAt: j.created_at ? new Date(j.created_at * 1000) : null,
      snippet: snippetOf(j.description),
      tags: (j.tags || []).slice(0, 6),
      remote: Boolean(j.remote),
    }))
    .filter((job) => matchesKeyword(job, keyword))
    .filter((job) => !remoteOnly || job.remote)
    .slice(0, 60);

  return {
    jobs,
    fromCache,
    page: Number(page),
    pageCount: data.links?.next ? Number(page) + 1 : Number(page),
    total: jobs.length,
  };
}

/* ---------- Remotive ---------- */

async function searchRemotive({ keyword, remotiveCategory }) {
  const params = new URLSearchParams({ limit: "40" });
  if (remotiveCategory) params.append("category", remotiveCategory);
  if (keyword) params.append("search", keyword);

  const { data, fromCache } = await fetchJsonCached(`${REMOTIVE_URL}?${params}`);

  const jobs = (data.jobs || []).map((j) => ({
    source: "Remotive",
    externalId: String(j.id),
    title: j.title,
    company: j.company_name || "Unknown company",
    location: j.candidate_required_location
      ? `Remote (${j.candidate_required_location})`
      : "Remote",
    level: [j.job_type?.replace(/_/g, " "), j.salary].filter(Boolean).join(" · "),
    url: j.url || "",
    publishedAt: j.publication_date ? new Date(j.publication_date) : null,
    snippet: snippetOf(j.description),
    tags: (j.tags || []).slice(0, 6),
  }));

  return { jobs, fromCache, page: 1, pageCount: 1, total: jobs.length };
}

async function searchJobs(query) {
  return query.source === "arbeitnow" ? searchArbeitnow(query) : searchRemotive(query);
}

module.exports = { searchJobs, REMOTIVE_CATEGORIES };
