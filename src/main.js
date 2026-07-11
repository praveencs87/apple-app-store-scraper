import { Actor, log } from 'apify';
import { BasicCrawler } from 'crawlee';
import { gotScraping } from 'got-scraping';

await Actor.init();

const input = (await Actor.getInput()) || {};
const { startUrls = [], searchQueries = [], maxItems = 100, proxyConfig } = input;

const proxyConfiguration = await Actor.createProxyConfiguration(proxyConfig);

let itemCount = 0;

const crawler = new BasicCrawler({
    maxConcurrency: 10,
    requestHandler: async ({ request, log }) => {
        log.info(`Processing ${request.url}...`);

        let response;
        try {
            response = await gotScraping({
                url: request.url,
                proxyUrl: await proxyConfiguration?.newUrl(),
                responseType: 'json'
            });
        } catch (e) {
            log.error('Request failed: ' + e.message);
            throw e;
        }

        const json = response.body;

        if (!json || !json.results) {
            log.warning('No JSON data found or missing results array.');
            return;
        }

        const appsToExtract = [];
        for (const app of json.results) {
            if (itemCount >= maxItems) break;
            appsToExtract.push(app);
            itemCount++;
        }

        if (appsToExtract.length > 0) {
            await Actor.pushData(appsToExtract);
            log.info(`Pushed ${appsToExtract.length} apps to dataset.`);
        }
    },
    failedRequestHandler: ({ request, log }) => {
        log.error(`Request ${request.url} failed too many times.`);
    },
});

const initialRequests = [];

if (searchQueries && searchQueries.length > 0) {
    for (const query of searchQueries) {
        // limit=200 is the max allowed by the iTunes API
        const limit = Math.min(200, maxItems);
        initialRequests.push({ url: `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=software&limit=${limit}` });
    }
} else {
    log.warning('No searchQueries or startUrls provided.');
}

if (initialRequests.length > 0) {
    await crawler.run(initialRequests);
}

await Actor.exit();
