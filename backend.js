/**
 * Instagram Video Downloader — Backend
 * GET /health, GET /api/instagram?url=<instagram_url>
 * Uses Apify Instagram scraper. APIFY_TOKEN must be set in environment.
 */

const express = require("express");
const cors = require("cors");
const app = express();
const PORT = process.env.PORT || 3000;

const APIFY_TOKEN = process.env.APIFY_TOKEN;
if (!APIFY_TOKEN) {
  console.error("ERROR: APIFY_TOKEN environment variable is required.");
  process.exit(1);
}

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

const INSTAGRAM_URL_REGEX = /^https?:\/\/(www\.)?instagram\.com\/(p|reel|reels)\/[a-zA-Z0-9_-]+\/?/i;

app.get("/api/instagram", async (req, res) => {
  const url = req.query.url;
  if (!url) {
    return res.status(400).json({ error: "No URL provided" });
  }
  if (!INSTAGRAM_URL_REGEX.test(url)) {
    return res.status(400).json({ error: "Invalid Instagram URL" });
  }

  try {
    const actorId = "shu8hvrXbJbY3Eb9W";
    const apifyUrl = `https://api.apify.com/v2/acts/${actorId}/run-sync-get-dataset-items?token=${encodeURIComponent(APIFY_TOKEN)}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 280000);

    const apifyRes = await fetch(apifyUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        directUrls: [url],
        resultsLimit: 1,
        resultsType: "posts",
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!apifyRes.ok) {
      const errText = await apifyRes.text();
      let errJson;
      try {
        errJson = JSON.parse(errText);
      } catch (e) {
        errJson = { error: errText };
      }
      if (apifyRes.status === 401 || apifyRes.status === 403) {
        return res.status(502).json({ error: "API authentication failed" });
      }
      if (apifyRes.status === 408) {
        return res.status(504).json({ error: "Request timeout" });
      }
      return res.status(502).json({ error: errJson.error || "Scraper failed" });
    }

    const data = await apifyRes.json();
    if (!Array.isArray(data) || data.length === 0) {
      return res.status(404).json({ error: "Video not found or private" });
    }

    const item = data[0];
    let downloadUrl = item.videoUrl
      || (typeof item.video === "string" ? item.video : item.video?.url)
      || (item.videos?.[0]?.url || item.videos?.[0])
      || (item.type === "GraphVideo" || item.type === "VideoSidecar" ? item.displayUrl : null);

    if (!downloadUrl) {
      return res.status(404).json({ error: "Video URL not found" });
    }
    if (!downloadUrl.startsWith("http")) {
      downloadUrl = "https://" + downloadUrl;
    }

    res.json({ downloadUrl });
  } catch (err) {
    if (err.name === "AbortError") {
      return res.status(504).json({ error: "Request timeout" });
    }
    console.error(err);
    res.status(500).json({ error: err.message || "Internal server error" });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("Server running on port " + PORT);
});
