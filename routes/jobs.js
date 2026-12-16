const express = require("express");
const Application = require("../models/Application");
const { searchJobs, REMOTIVE_CATEGORIES } = require("../services/jobApis");

const router = express.Router();

// GET /jobs – search form, plus results when the form has been submitted
router.get("/", async (req, res) => {
  const query = {
    source: req.query.source === "arbeitnow" ? "arbeitnow" : "remotive",
    keyword: (req.query.keyword || "").trim(),
    remoteOnly: req.query.remoteOnly === "1",
    remotiveCategory: req.query.remotiveCategory ?? "software-dev",
    page: Math.max(1, parseInt(req.query.page, 10) || 1),
  };
  const searched = req.query.searched === "1";

  let results = null;
  let error = null;
  let savedIds = new Set();

  if (searched) {
    try {
      results = await searchJobs(query);
      // Flag jobs that are already in the tracker
      const saved = await Application.find(
        { externalId: { $in: results.jobs.map((j) => j.externalId) } },
        { source: 1, externalId: 1 }
      );
      savedIds = new Set(saved.map((a) => `${a.source}:${a.externalId}`));
    } catch (err) {
      console.error("Job API error:", err.message);
      error =
        "We couldn't reach the jobs API just now. Try again in a minute, or switch to the other source.";
    }
  }

  res.render("jobs", {
    title: "Find jobs",
    query,
    searched,
    results,
    error,
    savedIds,
    options: { REMOTIVE_CATEGORIES },
  });
});

module.exports = router;
