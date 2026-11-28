/* TopTen.one — the only file with environment values. Everything here is
   public by design: the anon key is protected by RLS and by column privileges
   that keep the edit token and the Stripe session ids out of its reach, and
   the Payment Link is meant to be opened by anyone. No secrets belong here. */
window.TOPTEN_CONFIG = {
  // Supabase project "topten" (eu-central-1).
  SUPABASE_URL: "https://iezclmijwrtjibgflfqj.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImllemNsbWlqd3J0amliZ2ZsZnFqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc2NDA0ODMsImV4cCI6MjEwMzIxNjQ4M30.BmuhHNFFG28hlI0UkaFMXsEWkbYk0W_9VIlZVI_VKEA",

  // A voluntary contribution towards running the weekly clip challenge. It is
  // a Stripe Payment Link of its own (product "Support TOPTEN.ONE", any amount
  // from $2) and it buys nothing in the competition. Empty hides the button.
  SUPPORT_LINK: "https://donate.stripe.com/eVqfZa3gG2oB3mm6Sg0co0w",

  // Google Analytics 4, property "TopTen.one", stream 15497843288.
  // Empty disables analytics entirely — no script is loaded.
  GA_MEASUREMENT_ID: "G-NYF4ZEZPZ9",

  // Where contact and any complaint about what a king has written goes.
  CONTACT_EMAIL: "hello@topten.one"
};
