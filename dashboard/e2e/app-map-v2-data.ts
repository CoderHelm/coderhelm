// A made-up map for a made-up online bookstore, big enough to test the App
// map's newer fields (the graph contract's `level`, `evidence`, `inferred`,
// `screens[].nav` and `flows[]`): about 3,500 files over ten repositories, a
// reading app with 120 screens (three of them signed out), cloud resources
// and outside services, links found in the code and links inferred from
// names, env vars and infrastructure code, and four journeys (plus one
// hidden, which never shows). Every name and number is invented.

type Node = Record<string, unknown> & { id: string; label: string; kind: string };
type Ev = { file: string; line: number; how: "code" | "inferred"; confidence: number };
type Link = { a: string; b: string; k: string; w: number; labels?: string[]; evidence?: Ev[]; inferred?: boolean; calls?: [number, number][] };

const REPOS = ["api", "storefront", "reader", "store-cms", "reader-cms", "workers", "reports", "kiosk", "scripts", "infra"];

/** The reading app's screens: [name, group, signed out]. */
const SIGNED_OUT = ["Welcome", "SignIn", "ResetPassword"];
const AREAS: [string, string[]][] = [
  ["Account", ["Account", "EditAccount", "Addresses", "OrderHistory", "OrderDetail", "Wishlist", "Settings", "PasswordChange", "Help", "Notifications", "ExportData"]],
  ["Browsing", ["Home", "Search", "SearchResults", "BookDetail", "AuthorDetail", "Series", "Genres", "NewReleases", "Bestsellers"]],
  ["Cart and checkout", ["Cart", "Checkout", "PaymentMethods", "PromoCode", "OrderPlaced"]],
  ["Reading", ["Library", "Reader", "Bookmarks", "Highlights", "ReadingGoals"]],
  ["Shops", ["Shops", "ShopDetail", "ShopEvents"]],
  ["Getting started", ["Intro", "PickGenres", "Done"]],
];
const SCREENS = 120;

export function v2Map() {
  const nodes: Node[] = [];
  const top = (id: string, label: string, kind: string, summary: string, level: string, repo?: string) =>
    nodes.push({ id, parent: null, label, kind, summary, details: "", tags: [], paths: repo ? [`${repo}/`] : [], packages: [], hosts: [], level, stats: { files: 0, loc: 0, langs: {}, repos: repo ? [repo] : [] } });
  top("web", "Store website", "ui", "The online shop where readers find books, order them and pay.", "system", "storefront");
  top("studio", "Store content editor", "ui", "Where staff write the shop's pages and reading lists.", "system", "store-cms");
  top("mobile", "Reading app", "ui", "The phone app for orders, the reading list and e-books.", "system", "reader");
  top("mobilecms", "Reading app content editor", "ui", "Where staff write the notices and picks the app shows.", "system", "reader-cms");
  top("display", "In-store kiosk", "ui", "A screen in each shop that finds the shelf a book is on.", "system", "kiosk");
  top("api", "Store API", "service", "Takes every order, payment and account request from the shop and the app.", "system", "api");
  top("workers", "Cover and sample workers", "worker", "Small cloud functions that make cover thumbnails and sample chapters.", "system", "workers");
  top("data", "Sales reports", "worker", "Nightly jobs that add up sales and stock.", "system", "reports");
  top("tools", "Developer tools", "library", "Scripts and helpers the team runs by hand.", "part", "scripts");
  top("infra", "Cloud setup", "infra", "The cloud hosting, set up as code.", "part", "infra");
  // Cloud resources, inside the cloud setup, and outside services.
  const res = (id: string, label: string, kind: string, summary: string) =>
    nodes.push({ id, parent: "infra", label, kind, summary, details: "", tags: [], paths: [], packages: [], hosts: [], level: "system", stats: { files: 0, loc: 0, langs: {}, repos: [] } });
  res("cdn-covers", "Cover CDN", "infra", "A content delivery network in front of the thumbnail function's address.");
  res("fn-thumbs", "Cover thumbnail function", "infra", "A cloud function with a public address; its code is deployed by a workflow.");
  res("svc-api", "Store API service", "infra", "The container service that runs the store API.");
  res("db", "Main database", "data", "Books, orders and customer accounts.");
  res("cache", "Cache", "data", "Sessions and the bestseller list, kept close at hand.");
  res("search", "Search index", "data", "Title and author search.");
  res("bucket", "Manuscript bucket", "data", "Where new e-book files land; a new one starts a sample job.");
  const ext = (id: string, label: string, summary: string) =>
    nodes.push({ id, parent: null, label, kind: "external", summary, details: "", tags: [], paths: [], packages: [], hosts: [], level: "system", vendor: label, how: "catalog", evidence: [], stats: { files: 0, loc: 0, langs: {}, repos: [] } });
  ext("identity", "Identity provider", "Checks passwords and issues sign-in tokens.");
  ext("warehouse", "Warehouse system", "Stock, picking and shipping.");
  ext("payments", "Payments provider", "Card payments and refunds.");
  ext("mail", "Email service", "Order emails and receipts.");
  ext("addresscheck", "Address checker", "Checks that a shipping address exists.");
  ext("reviews", "Book reviews service", "Ratings and reviews from readers.");
  ext("push", "Push messages", "Push notifications to the reading app.");

  // ---------- files ----------
  type File = { p: string; n: string; r: string; l: string; loc: number; name: string; d: string; s?: [string, string, number, number, string][] };
  const files: File[] = [];
  const file = (p: string, n: string, name: string, d: string, s?: File["s"]) => { files.push({ p, n, r: p.split("/")[0], l: p.endsWith(".py") ? "python" : p.endsWith(".tf") ? "hcl" : p.endsWith(".yml") ? "yaml" : "typescript", loc: 60, name, d, ...(s ? { s } : {}) }); return p; };
  const bulk = (n: string, repo: string, count: number, label: string, folders = 20) => {
    const out: string[] = [];
    for (let i = 0; i < count; i++) out.push(file(`${repo}/src/${n}/area${i % folders}/file${i}.ts`, n, `${label} file ${i}`, `Part of the ${label.toLowerCase()}: one screen, route or helper.`));
    return out;
  };
  const webFiles = bulk("web", "storefront", 1000, "Store website");
  const coverLoader = file("storefront/cover-url.ts", "web", "Cover address", "Builds the address of a cover thumbnail.", [["coverUrl", "function", 12, 1, "Cover address for a width"]]);
  const webSignInStep = file("storefront/src/checkout/SignInStep.tsx", "web", "Checkout sign-in step", "The sign-in step of checkout.");
  const webCheckout = file("storefront/src/checkout/CheckoutPanel.tsx", "web", "Checkout panel", "Holds the steps of checking out.", [["onSignIn", "function", 64, 0, "Signs the reader in"]]);
  const webSignIn = file("storefront/src/lib/auth.ts", "web", "Shop sign-in", "Sends the email and password to the store API.", [["signIn", "function", 21, 1, "POST /auth/login"]]);
  const webSession = file("storefront/src/lib/session.ts", "web", "Shop session", "Reads the account and sets the session cookie.", [["startSession", "function", 30, 1, ""]]);
  bulk("studio", "store-cms", 150, "Store content editor", 10);
  bulk("mobilecms", "reader-cms", 60, "Reading app content editor", 6);
  bulk("display", "kiosk", 30, "In-store kiosk", 5);
  bulk("tools", "scripts", 200, "Developer tools", 10);
  const dataFiles = bulk("data", "reports", 250, "Sales reports", 15);
  const salesJob = file("reports/jobs/daily_sales.py", "data", "Daily sales job", "Copies the day's orders from the warehouse system into the main database.");
  const thumbs = file("workers/cover-thumbs/index.mjs", "workers", "Cover thumbnails", "Makes a cover thumbnail at the width asked for.", [["handler", "function", 9, 1, ""]]);
  const samples = file("workers/sample-chapter/index.mjs", "workers", "Sample chapter", "Cuts a free sample from each new e-book.");
  file("workers/shared/widths.mjs", "workers", "Cover widths", "The widths the thumbnail function makes.");
  const deployWorkflow = file("workers/.github/workflows/ship-thumbs.yml", "workers", "Thumbnail deploy workflow", "Deploys the thumbnail code to its function by name.");
  const tfThumbs = file("infra/stacks/covers/main.tf", "infra", "Covers stack", "Defines the thumbnail function and its CDN.");
  const tfApi = file("infra/stacks/api/main.tf", "infra", "Store API stack", "Defines the container service and its database.");
  for (let i = 0; i < 120; i++) file(`infra/stacks/area${i % 10}/file${i}.tf`, "infra", `Cloud setup file ${i}`, "A piece of the cloud setup.");
  // The store API: route files, services, and the rest.
  const apiFiles = bulk("api", "api", 700, "Store API", 18);
  const authRoutes = file("api/src/routes/auth.ts", "api", "Sign-in routes", "Checks a password with the identity provider and starts a session.", [["authRoutes", "function", 14, 1, ""]]);
  const orderRoutes = file("api/src/routes/orders.ts", "api", "Order routes", "Creates and reads orders, checking the reader owns them.", [["orderRoutes", "function", 20, 1, ""]]);
  const warehouseClient = file("api/src/services/warehouse.ts", "api", "Warehouse client", "Reserves and ships copies through the warehouse system.", [["Warehouse", "class", 11, 1, ""]]);
  const accountRoutes = file("api/src/routes/account.ts", "api", "Account routes", "Reads and updates the signed-in reader's account.", [["accountRoutes", "function", 18, 1, ""]]);
  const libraryRoutes = file("api/src/routes/library.ts", "api", "Library routes", "Lists the e-books a reader owns.", [["libraryRoutes", "function", 12, 1, ""]]);
  const dbConfig = file("api/src/db.ts", "api", "Database settings", "Connects to the main database from env vars.");
  const identityClient = file("api/src/services/identity.ts", "api", "Identity client", "Talks to the identity provider.");
  const mailClient = file("api/src/services/mail.ts", "api", "Email client", "Sends order emails and receipts.");
  const addressCheck = file("api/src/services/address-check.ts", "api", "Address checker client", "Checks a shipping address before checkout.");
  const paymentsClient = file("api/src/services/payments.ts", "api", "Payments client", "Takes card payments and refunds.");
  const reviewsClient = file("api/src/services/reviews.ts", "api", "Reviews client", "Reads ratings and reviews.");
  const pushClient = file("api/src/services/push.ts", "api", "Push client", "Sends push notifications.");
  const cacheModule = file("api/src/cache.ts", "api", "Cache", "Connects to the cache.");
  const searchSvc = file("api/src/services/search.ts", "api", "Search", "Searches titles and authors.");
  // The reading app: navigators, screens, hooks, services, components and tests.
  const mobileFiles: string[] = [];
  const rootNav = file("reader/src/navigation/AppNavigator.tsx", "mobile", "App navigator", "Shows the signed-out screens until sign-in, then the signed-in ones.");
  const homeNav = file("reader/src/navigation/MainTabs.tsx", "mobile", "Main tabs", "The tabs of the signed-in app.");
  const client = file("reader/src/services/api.ts", "mobile", "Store API client", "Every request the app makes to the store API.", [["useSignIn", "function", 42, 1, "POST /auth/login"], ["useAccount", "function", 77, 1, ""], ["usePlaceOrder", "function", 120, 1, ""]]);
  const buyButton = file("reader/src/hooks/useBuyButton.tsx", "mobile", "Buy button", "The buy button on a book page.");
  const placeOrder = file("reader/src/hooks/usePlaceOrder.ts", "mobile", "Place an order", "Checks stock and the cart, then orders.", [["usePlaceOrder", "function", 15, 1, ""]]);
  for (let i = 0; i < 250; i++) mobileFiles.push(file(`reader/src/components/group${i % 15}/Component${i}.tsx`, "mobile", `Component ${i}`, "A piece of a screen."));
  for (let i = 0; i < 60; i++) mobileFiles.push(file(`reader/src/hooks/use${i}.ts`, "mobile", `Hook ${i}`, "Shared screen logic."));
  for (let i = 0; i < 200; i++) file(`reader/__tests__/area${i % 10}/test${i}.test.tsx`, "mobile", `Test ${i}`, "A test of the app.");
  const screens: Record<string, unknown>[] = [];
  const screenFile = new Map<string, string>();
  const addScreen = (nm: string, group: string, gate: "signed_in" | "signed_out", navigator: string) => {
    const p = file(`reader/src/screens/${gate === "signed_out" ? "auth" : group.split(" ")[0].toLowerCase()}/${nm}.tsx`, "mobile", nm.replace(/([a-z])([A-Z])/g, "$1 $2"), `The ${nm.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()} screen.`);
    screenFile.set(nm, p);
    screens.push({
      id: `screen:mobile:${nm}`, app: "mobile", fw: "react-navigation", file: p, url: `/(${navigator})/${nm}`, name: nm.replace(/([a-z])([A-Z])/g, "$1 $2"), description: `Registered as "${nm}" in ${navigator}.tsx.`,
      nav: { app: "mobile", navigator, group, gate, evidence: { file: navigator === "AppNavigator" ? rootNav : homeNav, line: 40 + screens.length, how: "code", confidence: 0.95 } },
      behind: [{ id: "f:" + p, kind: "screen", note: "The screen itself" }, { id: "f:" + client, kind: "part", note: "Requests to the store API" }],
    });
  };
  for (const nm of SIGNED_OUT) addScreen(nm, "Signing in", "signed_out", "AppNavigator");
  let k = 0;
  while (screens.length < SCREENS) {
    for (const [group, names] of AREAS) {
      for (const nm of names) {
        const name = k ? `${nm}${k + 1}` : nm;
        if (screens.length < SCREENS) addScreen(name, group, "signed_in", "MainTabs");
      }
    }
    k++;
  }
  // A few website pages too, under their own app.
  for (const [url, nm] of [["/", "Home page"], ["/books", "Books"], ["/checkout", "Checkout"]]) {
    screens.push({ id: `screen:web:${url}`, app: "web", fw: "next-app", file: webFiles[screens.length % 40], url, name: nm, description: `The ${nm.toLowerCase()} of the website.`, nav: { app: "web", navigator: "", group: "", gate: null }, behind: [{ id: "f:" + webFiles[screens.length % 40], kind: "screen", note: "The screen itself" }] });
  }

  // ---------- routes ----------
  type Route = { f: string; m: string; p: string; l: number; h: string; name: string; d: string };
  const routes: Route[] = [];
  const route = (f: string, m: string, p: string, l: number, name: string) => { routes.push({ f, m, p, l, h: "handler", name, d: name + "." }); return `r:${routes.length - 1}`; };
  const rLogin = route(authRoutes, "POST", "/auth/login", 31, "Sign in (checked by the identity provider)");
  const rOrders = route(orderRoutes, "POST", "/orders", 44, "Place an order");
  const rAccount = route(accountRoutes, "GET", "/account/me", 22, "The signed-in reader's account");
  const rSession = route(webSession, "POST", "/api/session", 30, "Start a shop session");
  const rLibrary = route(libraryRoutes, "GET", "/library", 16, "The reader's e-books");
  const NAMED = routes.length;
  for (let i = 0; i < 80; i++) route(apiFiles[(i * 7) % apiFiles.length], ["GET", "POST", "PUT"][i % 3], `/api/area${i % 16}/item${i}`, 10 + i, `Endpoint ${i}`);

  // ---------- links ----------
  const links: Link[] = [];
  const ev = (file: string, line: number, how: "code" | "inferred" = "code"): Ev[] => [{ file, line, how, confidence: how === "code" ? 0.95 : 0.7 }];
  const link = (a: string, b: string, k: string, label: string, e: Ev[], extra: Partial<Link> = {}) => links.push({ a, b, k, w: 1, labels: [label], evidence: e, inferred: e[0].how === "inferred", ...extra });
  // Imports: most stay inside a part, some cross to the API, the tools or the content editor.
  const byPart = new Map<string, string[]>();
  for (const f of files) byPart.set(f.n, [...(byPart.get(f.n) ?? []), f.p]);
  const pick = (part: string, i: number) => { const xs = byPart.get(part)!; return xs[i % xs.length]; };
  for (let i = 0; i < 8_000; i++) {
    const f = files[(i * 7) % files.length];
    const to = i % 9 === 0 ? pick(["api", "tools", "studio"][i % 3], i) : pick(f.n, i * 13 + 1);
    if (to !== f.p) links.push({ a: `f:${f.p}`, b: `f:${to}`, k: "import", w: 1 });
  }
  // Web requests found in the code.
  for (let i = 0; i < 60; i++) {
    const from = pick(["web", "mobile", "display"][i % 3], i * 5);
    const ri = NAMED + (i % 80);
    link(`f:${from}`, `f:${routes[ri].f}`, "http", `${routes[ri].m} ${routes[ri].p}`, ev(from, 20 + i), { calls: [[ri, 20 + i]] });
  }
  link(`f:${client}`, rLogin, "http", "POST /auth/login", ev(client, 44));
  link(`f:${webSignIn}`, rLogin, "http", "POST /auth/login", ev(webSignIn, 23));
  link(`f:${client}`, rOrders, "http", "POST /orders", ev(client, 122));
  link(`f:${client}`, rAccount, "http", "GET /account/me", ev(client, 80));
  link(`f:${client}`, rLibrary, "http", "GET /library", ev(client, 96));
  link(`f:${webSession}`, rAccount, "http", "GET /account/me", ev(webSession, 34));
  // Outside services: a literal address is found in the code; an env var or a name is inferred.
  link(`f:${identityClient}`, "n:identity", "http", "issuer IDENTITY_ISSUER", ev(identityClient, 19, "inferred"));
  link(`f:${authRoutes}`, `f:${identityClient}`, "import", "the identity client", ev(authRoutes, 3));
  link(`f:${warehouseClient}`, "n:warehouse", "http", "base address WAREHOUSE_API", ev(warehouseClient, 15, "inferred"));
  link(`f:${addressCheck}`, "n:addresscheck", "http", "api.addresscheck.example", ev(addressCheck, 8));
  link(`f:${mailClient}`, "n:mail", "import", "the email service's package", ev(mailClient, 3));
  link(`f:${paymentsClient}`, "n:payments", "http", "PAYMENTS_* env", ev(paymentsClient, 12, "inferred"));
  link(`f:${reviewsClient}`, "n:reviews", "http", "REVIEWS_API_URL", ev(reviewsClient, 9, "inferred"));
  link(`f:${pushClient}`, "n:push", "import", "the push service's package", ev(pushClient, 2));
  link(`f:${pick("display", 3)}`, "n:search", "data", "PUBLIC_SEARCH_HOST", ev(pick("display", 3), 5, "inferred"));
  // Data.
  link(`f:${dbConfig}`, "n:db", "data", "DATABASE_* env", ev(dbConfig, 6, "inferred"));
  link(`f:${cacheModule}`, "n:cache", "data", "CACHE_* env", ev(cacheModule, 10, "inferred"));
  link(`f:${searchSvc}`, "n:search", "data", "SEARCH_* env", ev(searchSvc, 14, "inferred"));
  link(`f:${salesJob}`, "n:db", "data", "writes the sales tables", ev(salesJob, 51, "inferred"));
  link(`f:${salesJob}`, "n:warehouse", "data", "reads the warehouse's export", ev(salesJob, 33, "inferred"));
  link(`f:${dataFiles[3]}`, "n:db", "data", "reads orders", ev(dataFiles[3], 12, "inferred"));
  // Cover thumbnails: the website's cover address to the CDN (a literal in code), the CDN to
  // the function (infrastructure code), the function to its code (deployed by a workflow, by name).
  link(`f:${coverLoader}`, "n:cdn-covers", "http", "default host covers.example.com", ev(coverLoader, 14));
  link("n:cdn-covers", "n:fn-thumbs", "trigger", "origin is the function's address", ev(tfThumbs, 41));
  link("n:fn-thumbs", `f:${thumbs}`, "trigger", "runs the thumbnail handler", ev(tfThumbs, 12));
  link(`f:${deployWorkflow}`, "n:fn-thumbs", "deploy", "deploys by --function-name", ev(deployWorkflow, 27, "inferred"));
  link(`f:${tfThumbs}`, "n:fn-thumbs", "config", "the function is defined here", ev(tfThumbs, 8));
  link(`f:${tfApi}`, "n:svc-api", "config", "the container service is defined here", ev(tfApi, 5));
  link("n:svc-api", `f:${orderRoutes}`, "trigger", "routes /orders to the API", ev(tfApi, 77, "inferred"));
  link("n:bucket", `f:${samples}`, "trigger", "a new e-book starts a sample", ev(tfThumbs, 90, "inferred"));
  // Screen to screen.
  link(`f:${screenFile.get("Welcome")}`, `f:${screenFile.get("SignIn")}`, "nav", "navigate('SignIn')", ev(screenFile.get("Welcome")!, 31));
  link(`f:${screenFile.get("SignIn")}`, `f:${screenFile.get("ResetPassword")}`, "nav", "navigate('ResetPassword')", ev(screenFile.get("SignIn")!, 64));

  // ---------- journeys ----------
  const st = (node: string, note: string, e: Ev[]) => ({ node, note, evidence: e });
  const flows = [
    { id: "mobile-sign-in", title: "Sign in on mobile", entry: "screen:mobile:Welcome", description: "A reader opens the app, signs in, and lands on their library.", steps: [
      st("screen:mobile:Welcome", "The signed-out welcome screen", ev(screenFile.get("Welcome")!, 12)),
      st("screen:mobile:SignIn", "The email and password form", ev(screenFile.get("SignIn")!, 48)),
      st(`f:${client}`, "useSignIn sends the email and password to the store API", ev(client, 44)),
      st(rLogin, "The store API's sign-in route", ev(authRoutes, 31)),
      st("n:identity", "The identity provider checks the password and returns a token", ev(identityClient, 19, "inferred")),
      st(rAccount, "The app reads the reader's account", ev(accountRoutes, 22)),
      st("n:db", "The account row in the main database", ev(dbConfig, 6, "inferred")),
      st(rLibrary, "The app reads the reader's e-books", ev(libraryRoutes, 16)),
      st("n:cache", "The session is kept in the cache", ev(cacheModule, 10, "inferred")),
      st(`f:${rootNav}`, "The navigator swaps to the signed-in screens", ev(rootNav, 58)),
    ] },
    { id: "web-sign-in", title: "Sign in on the website", entry: `f:${webSignInStep}`, description: "Inside checkout: sign in, then a session cookie.", steps: [
      st(`f:${webSignInStep}`, "The checkout's sign-in step", ev(webSignInStep, 20)),
      st(`f:${webCheckout}`, "onSignIn", ev(webCheckout, 64)),
      st(`f:${webSignIn}`, "The browser sends the email and password", ev(webSignIn, 23)),
      st(rLogin, "The store API's sign-in route", ev(authRoutes, 31)),
      st("n:identity", "The identity provider checks the password", ev(identityClient, 19, "inferred")),
      st(rSession, "The website starts a session", ev(webSession, 30)),
      st(rAccount, "It reads the reader's account", ev(webSession, 34)),
      st("n:db", "The account row in the main database", ev(dbConfig, 6, "inferred")),
    ] },
    { id: "mobile-order", title: "Order a book on mobile", entry: `f:${buyButton}`, description: "From a book page to a placed order.", steps: [
      st(`f:${buyButton}`, "The buy button on a book page", ev(buyButton, 18)),
      st(`f:${placeOrder}`, "Checks stock and the cart first", ev(placeOrder, 15)),
      st(`f:${client}`, "Sends the order to the store API", ev(client, 122)),
      st(rOrders, "The order route checks the reader", ev(orderRoutes, 44)),
      st(`f:${warehouseClient}`, "Calls the warehouse system", ev(warehouseClient, 40)),
      st("n:warehouse", "The warehouse reserves a copy", ev(warehouseClient, 15, "inferred")),
    ] },
    { id: "cover-thumbnail", title: "Show a cover thumbnail", entry: `f:${coverLoader}`, description: "How a book cover on the website reaches the thumbnail function.", steps: [
      st(`f:${coverLoader}`, "The cover address is built", ev(coverLoader, 14)),
      st("n:cdn-covers", "The cover CDN", ev(tfThumbs, 41)),
      st("n:fn-thumbs", "The thumbnail function's address", ev(tfThumbs, 12)),
      st(`f:${thumbs}`, "The thumbnail code, deployed by its workflow", ev(deployWorkflow, 27, "inferred")),
      st(`f:${tfThumbs}`, "Where the function and the CDN are defined", ev(tfThumbs, 8)),
    ] },
    // Under the ship gate: kept, but never shown.
    { id: "draft-checkout", title: "Check out a draft", hidden: true, steps: [st(`f:${webCheckout}`, "draft", ev(webCheckout, 1)), st(rSession, "draft", ev(webSession, 1)), st("n:warehouse", "draft", ev(warehouseClient, 1))] },
  ];

  // Counts on each node.
  const count = new Map<string, number>();
  for (const f of files) count.set(f.n, (count.get(f.n) ?? 0) + 1);
  for (const n of nodes) { const c = count.get(n.id) ?? 0; n.stats = { files: c, loc: c * 60, langs: c ? { typescript: c * 60 } : {}, repos: (n.stats as { repos: string[] }).repos }; }
  const heads = REPOS.map((r, i) => ({ path: r, name: r, branch: "main", head: (i + 1).toString(16).repeat(40).slice(0, 40), remote: null }));
  return {
    schema: "floorplan/graph@1",
    project: { name: "Acme Books", summary: "Acme Books' online shop, reading app, store API, reports and cloud hosting." },
    meta: { agent: "none", audience: "everyone", counts: { files: files.length, loc: files.length * 60, unassigned: 0 }, generatedAt: "2026-11-23T12:00:00.000Z", exported: { at: "2026-11-23T12:00:00Z", by: "CoderHelm" }, repos: heads, rootName: "root" },
    nodes, files, routes, links, screens, flows,
    tour: [{ ref: "n:web", note: "What shoppers see.", title: "Store website" }],
    health: { summary: { high: 0, medium: 0, low: 0 }, issues: [] },
    coderhelm: { repos: Object.fromEntries(REPOS.map((r) => [r, `acme-books/${r}`])), floorplan: "floorplan--v0.11.0" },
  };
}

/**
 * The same map as the platform hands it to the page: each System card and
 * top-level part that is one repository titled by that repository's name, its old name kept as
 * its role (common::app_map::name_by_repo), the way the page's copy holds it.
 */
export function v2MapNamed() {
  const m = v2Map();
  for (const n of m.nodes) {
    const paths = (n.paths as string[]).map((p) => p.replace(/\/+$/, ""));
    if ((n.level !== "system" && n.parent !== null) || n.kind === "external" || paths.length !== 1 || paths[0].includes("/")) continue;
    Object.assign(n, { role: n.label, label: paths[0], repos: [paths[0]] });
  }
  return m;
}
