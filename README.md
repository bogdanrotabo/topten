# TopTen.one

Bilingual business rankings. GitHub Pages serves the root of main. The landing page defaults to English and supports Romanian with ?lang=ro. Use /#bid for the guest bid form.

The public Supabase function topten-bid validates one global or 100 country boards, builds Stripe-hosted checkout for USD 1.00 through 9,999.00 and returns the top ten. Set TOPTEN_CHECKOUT_KEY in the project secrets to a restricted live Stripe Checkout Sessions write key. No Stripe secret belongs in a static file. A missing key leaves Checkout unavailable.

Stripe's signed stripe-webhook handler validates payment completion before writing to topten_bid_payments. Leave the completed and async payment success events enabled. Browser return URLs never grant credit. The service role is the only role granted access to the aggregate function or payments. Run the local validation tests with Node 24 via `node --test supabase/functions/topten-bid/core.test.mjs`.

The closed clip competition and the old ranking boards have no public pages. The previous ranking data is separate from new bids.
