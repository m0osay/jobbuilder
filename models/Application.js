const mongoose = require("mongoose");

const STATUSES = ["Saved", "Applied", "OA", "Interviewing", "Offer", "Rejected"];
const PRIORITIES = ["Low", "Medium", "High"];

const statusChangeSchema = new mongoose.Schema(
  {
    status: { type: String, enum: STATUSES, required: true },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const applicationSchema = new mongoose.Schema(
  {
    company: { type: String, required: true, trim: true, maxlength: 120 },
    role: { type: String, required: true, trim: true, maxlength: 200 },
    location: { type: String, trim: true, default: "" },
    url: { type: String, trim: true, default: "" },
    status: { type: String, enum: STATUSES, default: "Saved" },
    priority: { type: String, enum: PRIORITIES, default: "Medium" },
    dateApplied: { type: Date },
    deadline: { type: Date },
    notes: { type: String, default: "", maxlength: 5000 },

    // Where the job came from: typed in by hand, or saved from an API result
    source: {
      type: String,
      enum: ["Manual", "Remotive", "Arbeitnow", "The Muse"],
      default: "Manual",
    },
    externalId: { type: String, default: null },

    statusHistory: { type: [statusChangeSchema], default: [] },
  },
  { timestamps: true }
);

// Don't let the same API job be saved twice
applicationSchema.index(
  { source: 1, externalId: 1 },
  { unique: true, partialFilterExpression: { externalId: { $type: "string" } } }
);

// Record every status change so each application has a timeline
applicationSchema.pre("save", function () {
  if (this.isNew || this.isModified("status")) {
    this.statusHistory.push({ status: this.status, changedAt: new Date() });
    if (this.status === "Applied" && !this.dateApplied) {
      this.dateApplied = new Date();
    }
  }
});

module.exports = mongoose.model("Application", applicationSchema);
module.exports.STATUSES = STATUSES;
module.exports.PRIORITIES = PRIORITIES;
