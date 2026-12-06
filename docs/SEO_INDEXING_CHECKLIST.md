# LLH search indexing and social preview launch checklist

Site: https://legacy-leathers.web.app/

## Already prepared in the repository

- Canonical URL and JSON-LD organization/site data in `apps/web/index.html`.
- Page-level title, description, canonical, Open Graph and Twitter metadata in `apps/web/src/components/Seo.tsx`.
- Crawler rules: `/robots.txt`.
- Public sitemap: `/sitemap.xml`.
- AI discovery profile: `/llms.txt`.
- Public route coverage includes the shop, Men, Women, bespoke, contact, reviews, policy pages and the twelve catalogue product URLs.
- Admin, account, checkout and cart paths are excluded from crawling.
- Brand defaults and public location are Legacy Leather House, Zaryab Colony, Peshawar, Pakistan.

## Google Search Console (account owner action)

1. Open https://search.google.com/search-console/ using the Google account that manages the business.
2. Add a **URL-prefix** property: `https://legacy-leathers.web.app/`.
3. Complete the verification method offered by Google. If Google provides an HTML meta verification token, share only the token value through a secure project channel so it can be added to the site; do not share account passwords.
4. Submit this sitemap: https://legacy-leathers.web.app/sitemap.xml
5. Use URL Inspection for the homepage, `/shop`, `/men`, `/women`, `/bespoke` and the main product pages. Request indexing after the corrected release is live.
6. Check Page indexing and Core Web Vitals after Google has crawled the site. Indexing is controlled by Google and is not guaranteed immediately.

## Bing Webmaster Tools (account owner action)

1. Open https://www.bing.com/webmasters/
2. Import the verified site from Google Search Console, or add the URL-prefix property and complete Bing's verification.
3. Submit https://legacy-leathers.web.app/sitemap.xml
4. Review crawl errors and URL inspection after the production release.

## Social preview checks

After the corrected site is deployed, test a public product URL and the homepage with:
- Facebook Sharing Debugger: https://developers.facebook.com/tools/debug/
- LinkedIn Post Inspector: https://www.linkedin.com/post-inspector/
- WhatsApp: send the public URL to a private test chat and confirm the title, description and image preview.

The Open Graph image URL is currently `/brand/og-legacy-leathers.jpg`. Its visual artwork still needs a final review against the updated LLH wordmark before the social preview is considered fully signed off.

## Release dependency

Do not request indexing against a stale production bundle. First deploy the verified Hosting build and Firestore rules, then run the post-deploy checks in `docs/FIREBASE_HOSTING.md`. Search Console and Bing submissions require the owner's logged-in account; repository access alone cannot complete those account-side steps.
