const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env"), quiet: true });

const express = require("express");
const connectDB = require("./config/db");
const Application = require("./models/Application");
const { STATUSES } = require("./models/Application");

const jobsRouter = require("./routes/jobs");
const applicationsRouter = require("./routes/applications");

const app = express();
const PORT = process.env.PORT || 3000;

/* ---------- View engine + middleware ---------- */
app.set("view engine", "ejs");
app.set("views", path.resolve(__dirname, "views"));
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.resolve(__dirname, "public")));

// Values every template can use
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.flash = req.query.msg || null;
  res.locals.fmtDate = (d) =>
    d
      ? new Date(d).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : "—";
  res.locals.inputDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");
  res.locals.statusClass = (s) => "status-" + String(s || "").toLowerCase();
  next();
});

/* ---------- Dashboard (home) ---------- */
app.get("/", async (req, res) => {
  // Count applications per status with an aggregation pipeline
  const grouped = await Application.aggregate([
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  grouped.forEach((g) => (counts[g._id] = g.count));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  const recent = await Application.find().sort({ updatedAt: -1 }).limit(5);

  const upcoming = await Application.find({
    deadline: { $gte: new Date(new Date().setHours(0, 0, 0, 0)) },
    status: { $in: ["Saved", "Applied", "OA", "Interviewing"] },
  })
    .sort({ deadline: 1 })
    .limit(5);

  res.render("index", { title: "Dashboard", counts, total, recent, upcoming });
});

/* ---------- Routers ---------- */
app.use("/jobs", jobsRouter);
app.use("/applications", applicationsRouter);

/* ---------- 404 + error handling ---------- */
app.use((req, res) => {
  res.status(404).render("error", {
    title: "Not found",
    message: "That page doesn't exist.",
  });
});

app.use((err, req, res, next) => {
  if (!err.status || err.status >= 500) console.error(err);
  res.status(err.status || 500).render("error", {
    title: "Something went wrong",
    message: err.message || "Unexpected error.",
  });
});

/* ---------- Start ---------- */
if (require.main === module) {
  connectDB()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`JobTrail running at http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error("Could not connect to MongoDB:", err.message);
      process.exit(1);
    });
}

module.exports = app;
