const { listLinks, getStorageMode } = require('../lib/db');
const { sendJson, setCorsHeaders, getBaseUrl } = require('../lib/http');

module.exports = async function handler(req, res) {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed. Use GET.' });
    return;
  }

  try {
    const links = await listLinks();
    const baseUrl = getBaseUrl(req);

    let totalClicks = 0;
    const enrichedLinks = links.map((item) => {
      const clicks = Number(item.clicks) || 0;
      totalClicks += clicks;
      return {
        ...item,
        clicks,
        shortUrl: `${baseUrl}/${item.code}`,
      };
    });

    sendJson(res, 200, {
      ...getStorageMode(),
      summary: {
        totalLinks: enrichedLinks.length,
        totalClicks,
      },
      links: enrichedLinks,
    });
  } catch (err) {
    console.error('[api/stats] Error:', err);
    sendJson(res, 500, {
      error: 'Failed to load click analytics.',
    });
  }
};
