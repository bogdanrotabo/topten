# TopTen.one

GitHub Pages serves the root of main. The homepage detects the visitor's language. The 38 language directories have static HTML, including /en/ and /ro/. Older links with ?lang=ro still open the Romanian page. Use /#bid for the guest bid form.

After editing a root HTML template, a translation or a versioned asset URL, run `node scripts/build-seo.cjs` from the project root with Playwright and Chrome installed. The offline build regenerates the language directories and sitemap.xml. Commit the generated files with the template changes. The automatic homepage is the default for unmatched languages. Country and business parameters select a view within each language.

For TopTen.one, preserve the approved globe and Matterhorn artwork, lime ring, coral bid button and illustrated sample offers at the top of the homepage. Keep the Swiss flag and “Swiss made · Available worldwide” below the logo. Check both orientations on phones and tablets. The Alpen Studio and Velo Atelier examples run locally and never contribute to paid rankings or issue real vouchers.

Use /#business to submit an offer, /#wallet to see claimed vouchers and /#scan to check or redeem one. A confirmed account on the website domain can submit an offer for manual review. Only an administrator can record the review through tt_review_offer with a private evidence reference and checks for the company, representative and mandate. Keep tt_private out of exposed schemas. Sign-in uses email links only and returns to https://topten.one/. The administrator also signs in by email link. Google sign-in is removed from the site. Customers can use iCloud email. Issuers need an email on their website domain. For sign-in links, the signed Supabase Send Email hook uses the restricted Cloudflare sender login@topten.one. The signing key is a Worker secret. Keep keys out of the repository.

The public Supabase function topten-bid validates one global or 100 country boards, builds Stripe-hosted checkout for USD 1.00 through 9,999.00 and returns the top ten. Set TOPTEN_CHECKOUT_KEY in the project secrets to a restricted live Stripe Checkout Sessions write key. No Stripe secret belongs in a static file. A missing key leaves Checkout unavailable.

Stripe's signed stripe-webhook handler validates payment completion before writing to topten_bid_payments. Leave the completed and async payment success events enabled. Browser return URLs never grant credit. The service role is the only role granted access to the aggregate function or payments. Run the local validation tests with Node 24 via `node --test supabase/functions/topten-bid/core.test.mjs`.

The closed clip competition and the old ranking boards have no public pages. The previous ranking data is separate from new bids.
