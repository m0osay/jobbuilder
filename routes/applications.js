const express = require("express");
const Application = require("../models/Application");
const { STATUSES, PRIORITIES } = require("../models/Application");

const router = express.Router();

/* ---------- helpers ---------- */

const toDate = (value) => (value ? new Date(`${value}T12:00:00`) : undefined);

// Pull the editable fields out of a submitted form
function fieldsFromForm(body) {
  return {
    company: (body.company || "").trim(),
    role: (body.role || "").trim(),
    location: (body.location || "").trim(),
    url: (body.url || "").trim(),
    status: STATUSES.includes(body.status) ? body.status : "Saved",
    priority: PRIORITIES.includes(body.priority) ? body.priority : "Medium",
    dateApplied: toDate(body.dateApplied),
    deadline: toDate(body.deadline),
    notes: (body.notes || "").trim(),
  };
}

function renderForm(res, { application, errors = [], isEdit = false, status = 200 }) {
  res.status(status).render("applications/form", {
    title: isEdit ? "Edit application" : "Add application",
    application,
    errors,
    isEdit,
    STATUSES,
    PRIORITIES,
  });
}

function validationMessages(err) {
  if (err.name === "ValidationError") {
    return Object.values(err.errors).map((e) =>
      e.kind === "required" ? `${e.path[0].toUpperCase() + e.path.slice(1)} is required.` : e.message
    );
  }
  throw err;
}

async function findOr404(id) {
  const app = await Application.findById(id).catch(() => null);
  if (!app) {
    const err = new Error("Application not found.");
    err.status = 404;
    throw err;
  }
  return app;
}

/* ---------- routes ---------- */

// GET /applications – list, with status filter, search and sort
router.get("/", async (req, res) => {
  const filter = {};
  const status = STATUSES.includes(req.query.status) ? req.query.status : "";
  const q = (req.query.q || "").trim();
  if (status) filter.status = status;
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { company: { $regex: escaped, $options: "i" } },
      { role: { $regex: escaped, $options: "i" } },
    ];
  }

  const sorts = {
    updated: { updatedAt: -1 },
    company: { company: 1 },
    deadline: { deadline: 1 },
    priority: { priorityRank: -1, updatedAt: -1 },
  };
  const sort = sorts[req.query.sort] ? req.query.sort : "updated";

  let applications;
  if (sort === "priority") {
    applications = await Application.aggregate([
      { $match: filter },
      {
        $addFields: {
          priorityRank: {
            $indexOfArray: [PRIORITIES, "$priority"],
          },
        },
      },
      { $sort: sorts.priority },
    ]);
  } else {
    applications = await Application.find(filter).sort(sorts[sort]);
  }

  res.render("applications/index", {
    title: "My tracker",
    applications,
    STATUSES,
    filters: { status, q, sort },
  });
});

// GET /applications/new – blank form
router.get("/new", (req, res) => {
  renderForm(res, { application: { status: "Saved", priority: "Medium" } });
});

// POST /applications – create from the form
router.post("/", async (req, res) => {
  const fields = fieldsFromForm(req.body);
  try {
    const created = await Application.create({ ...fields, source: "Manual" });
    res.redirect(`/applications/${created._id}?msg=Application added`);
  } catch (err) {
    renderForm(res, { application: fields, errors: validationMessages(err), status: 400 });
  }
});

// POST /applications/save – save a job found through the API
router.post("/save", async (req, res) => {
  const { source, externalId, title, company, location, url } = req.body;
  if (!["Remotive", "Arbeitnow"].includes(source) || !externalId) {
    return res.redirect("/jobs?msg=Could not save that job");
  }

  const existing = await Application.findOne({ source, externalId });
  if (existing) {
    return res.redirect(`/applications/${existing._id}?msg=Already in your tracker`);
  }

  const created = await Application.create({
    source,
    externalId,
    company: (company || "Unknown company").slice(0, 120),
    role: (title || "Untitled role").slice(0, 200),
    location: location || "",
    url: url || "",
    status: "Saved",
  });
  res.redirect(`/applications/${created._id}?msg=Saved to your tracker`);
});

// GET /applications/:id – detail page with timeline
router.get("/:id", async (req, res) => {
  const application = await findOr404(req.params.id);
  res.render("applications/show", { title: application.role, application, STATUSES });
});

// GET /applications/:id/edit – edit form
router.get("/:id/edit", async (req, res) => {
  const application = await findOr404(req.params.id);
  renderForm(res, { application, isEdit: true });
});

// POST /applications/:id – update from the edit form
router.post("/:id", async (req, res) => {
  const application = await findOr404(req.params.id);
  const fields = fieldsFromForm(req.body);
  application.set(fields);
  try {
    await application.save();
    res.redirect(`/applications/${application._id}?msg=Changes saved`);
  } catch (err) {
    renderForm(res, {
      application: { ...fields, _id: application._id },
      errors: validationMessages(err),
      isEdit: true,
      status: 400,
    });
  }
});

// POST /applications/:id/status – quick status change
router.post("/:id/status", async (req, res) => {
  const application = await findOr404(req.params.id);
  if (STATUSES.includes(req.body.status)) {
    application.status = req.body.status;
    await application.save();
  }
  const back = req.body.returnTo === "list" ? "/applications" : `/applications/${application._id}`;
  res.redirect(`${back}?msg=Status updated to ${encodeURIComponent(application.status)}`);
});

// POST /applications/:id/delete – remove
router.post("/:id/delete", async (req, res) => {
  await Application.findByIdAndDelete(req.params.id);
  res.redirect("/applications?msg=Application deleted");
});

module.exports = router;
