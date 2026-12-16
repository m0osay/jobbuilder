const mongoose = require("mongoose");

// Caches API responses in MongoDB for one hour, so repeated searches
// are fast and we stay well inside each API's rate limits.
const apiCacheSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  data: { type: mongoose.Schema.Types.Mixed, required: true },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 }, // TTL index
});

module.exports = mongoose.model("ApiCache", apiCacheSchema);
