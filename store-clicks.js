const site = "https://rationalegoism.github.io/idle-goblin-guild-public/";
const captureUrl = "https://eu.i.posthog.com/i/v0/e/";
const projectToken = "phc_pjxiAtrpGGJ4shBpYDjkC4o5DaBet2oGkqhAEKoaxFjK";

function trackStoreClick(event) {
  if (!event.isTrusted || event.defaultPrevented || !(event.target instanceof Element)) return;
  if (event.button !== (event.type === "auxclick" ? 1 : 0)) return;

  const link = event.target.closest("a[data-store]");
  const store = link?.dataset.store;
  const locale = document.documentElement.lang;
  if ((store !== "app_store" && store !== "google_play") || (locale !== "ru" && locale !== "en")) return;

  const body = JSON.stringify({
    token: projectToken,
    event: "website_store_click",
    properties: {
      distinct_id: "igg-website",
      store,
      locale,
      environment: "production",
      $process_person_profile: false,
      $geoip_disable: true,
    },
  });
  // A string body is sent as text/plain, so the click can be sent without a preflight.
  fetch(captureUrl, {
    method: "POST",
    body,
    keepalive: true,
    credentials: "omit",
    referrerPolicy: "no-referrer",
  }).catch(() => {});
}

if (location.href.startsWith(site)) {
  document.addEventListener("click", trackStoreClick);
  document.addEventListener("auxclick", trackStoreClick);
}
