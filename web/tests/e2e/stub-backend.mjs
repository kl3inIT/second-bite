// What the web asks the Go server, answered for the browser tests and for local work on screens whose
// endpoint is not built yet (`pnpm stub:backend`, then SECONDBITE_API_ORIGIN=http://localhost:3190).
// GET /offers answers as api/openapi.yaml describes it, with real shops of Tasco Mall and dishes from their menus;
// tonight's prices and windows are made up. Adapted from BeyondPilot's
// web/tests/e2e/stub-backend.mjs.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const port = Number(process.env.STUB_BACKEND_PORT ?? 3190);

/**
 * The words of every failure in both languages, read from the Go server's own declarations (SEC-28:
 * `NewFailure(…, platform.Words{VI, EN})` in each module's errors.go, the platform's own in problem.go), so
 * the stub says what the server says and a sentence is written once.
 */
const failureWords = readFailureWords();

function readFailureWords() {
  const internal = fileURLToPath(new URL("../../../server/internal/", import.meta.url));
  const words = new Map();
  const quoted = String.raw`"((?:[^"\\]|\\.)*)"`;
  const declared = new RegExp(
    String.raw`NewFailure\("([A-Z0-9_]+)",[^{]*Words\{\s*VI:\s*${quoted},\s*EN:\s*${quoted}`,
    "g",
  );
  for (const entry of readdirSync(internal, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    for (const file of ["errors.go", "caller.go"]) {
      let source;
      try {
        source = readFileSync(join(internal, entry.name, file), "utf8");
      } catch {
        continue;
      }
      for (const [, code, vi, en] of source.matchAll(declared)) words.set(code, { vi, en });
    }
  }
  const problem = readFileSync(join(internal, "platform", "problem.go"), "utf8");
  const codes = new Map(
    [...problem.matchAll(/(Code\w+)\s*=\s*"([A-Z_]+)"/g)].map(([, name, code]) => [name, code]),
  );
  const platform = new RegExp(String.raw`(Code\w+): \{\s*VI:\s*${quoted},\s*EN:\s*${quoted}`, "g");
  for (const [, name, vi, en] of problem.matchAll(platform)) words.set(codes.get(name), { vi, en });
  return words;
}

/** The language of the request being answered, as the server reads Accept-Language: English or Vietnamese. */
const requestLanguage = new AsyncLocalStorage();

function languageOf(header) {
  const first = (header ?? "").split(",")[0].trim().toLowerCase();
  return first.startsWith("en") ? "en" : "vi";
}

const vietnamDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
const vietnamHour = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "numeric",
  hourCycle: "h23",
});

/** Today at hh:mm in Vietnam time, as RFC 3339 with its offset. */
function tonight(hour, minute) {
  return vietnamTime(vietnamDay.format(new Date()), hour, minute);
}

// The day of the customer's samples. Their windows are at fixed evening hours, between 20:45 and 23:00, and the
// tests read those hours; a run from 20:00 in Vietnam would see them open, then over, and its orders and chats
// closed. From 20:00 the samples are tomorrow evening's, so every run sees them before they open, as a run by day.
const samplesDay = vietnamDay.format(
  new Date(Date.now() + (Number(vietnamHour.format(new Date())) >= 20 ? 86_400_000 : 0)),
);

/** The samples' evening at hh:mm in Vietnam time, as RFC 3339 with its offset. */
function evening(hour, minute) {
  return vietnamTime(samplesDay, hour, minute);
}

function vietnamTime(day, hour, minute) {
  return `${day}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+07:00`;
}

/** An offer as `GET /offers` answers (api/openapi.yaml › FoundBody), at Tasco Mall. */
function sample({
  id,
  name,
  description = "",
  weightGrams,
  kind,
  price,
  originalPrice,
  unitsLeft,
  unit,
  from,
  until,
  seller,
}) {
  const status = unitsLeft > 0 ? "on_sale" : "sold_out";
  const photo = `ph-${id.slice(3)}`;
  return {
    id,
    sellerId: seller.id,
    status,
    name,
    description,
    ...(weightGrams ? { weightGrams } : {}),
    kind,
    kindLabel: "",
    unit,
    units: Math.max(unitsLeft, 1),
    unitsLeft,
    priceVnd: price,
    originalPriceVnd: originalPrice,
    discountPercent: Math.floor(((originalPrice - price) * 100) / originalPrice),
    perOrderMax: 5,
    photo: {
      id: photo,
      largePath: `/photos/${photo}/1600.jpg`,
      smallPath: `/photos/${photo}/400.jpg`,
    },
    photos: [photoBody(photo)],
    windowStart: from,
    windowEnd: until,
    collectionPoint: { latitude: 21.0565, longitude: 105.8964, address: seller.address },
    createdAt: from,
    updatedAt: from,
    seller,
  };
}

/** Surplus expected later tonight: an offer with estimated units instead of units, which nobody can order. */
function announce({ estimatedUnits, ...fields }) {
  const { units: _units, unitsLeft: _unitsLeft, ...offer } = sample({ ...fields, unitsLeft: 0 });
  return { ...offer, status: "announced", estimatedUnits };
}

/** A seller's logo, served like the dishes' photographs (photoFiles below). */
function logo(slug) {
  const id = `ph-logo-${slug}`;
  return { id, largePath: `/photos/${id}/1600.jpg`, smallPath: `/photos/${id}/400.jpg` };
}

const sellers = {
  laParis: {
    id: "se-la-paris",
    name: "La Paris",
    address: "Tầng 1",
    rating: 4.8,
    photo: logo("la-paris"),
  },
  pandaChef: {
    id: "se-panda-chef",
    name: "Panda Chef",
    address: "Tầng 3",
    rating: 4.6,
    photo: logo("panda-chef"),
  },
  netHue: {
    id: "se-net-hue",
    name: "Nét Huế",
    address: "Tầng 3",
    rating: 4.7,
    photo: logo("net-hue"),
  },
  phucLong: {
    id: "se-phuc-long",
    name: "Phúc Long",
    address: "Tầng 1",
    rating: 4.5,
    photo: logo("phuc-long"),
  },
  highlands: {
    id: "se-highlands",
    name: "Highlands Coffee",
    address: "Tầng 1",
    photo: logo("highlands"),
  },
  kfc: { id: "se-kfc", name: "KFC", address: "Tầng hầm", photo: logo("kfc") },
  pizzaHut: { id: "se-pizza-hut", name: "Pizza Hut", address: "Tầng 3", photo: logo("pizza-hut") },
};

// Dishes from the shops' menus at Tasco Mall, at their menu price, with tonight's price and window made up.
const offers = [
  sample({
    id: "of-croissant",
    name: "Bánh Croissant Truyền Thống",
    description:
      "Croissant bơ Pháp nướng sáng nay, vỏ nhiều lớp, ruột mềm. Hâm lò 3 phút cho giòn lại.",
    weightGrams: 80,
    kind: "bakery",
    price: 22000,
    originalPrice: 50000,
    unitsLeft: 3,
    unit: "chiếc",
    from: evening(21, 0),
    until: evening(21, 45),
    seller: sellers.laParis,
  }),
  sample({
    id: "of-eclair",
    name: "Bánh Eclair Socola",
    kind: "bakery",
    price: 29000,
    originalPrice: 65000,
    unitsLeft: 4,
    unit: "chiếc",
    from: evening(21, 0),
    until: evening(21, 45),
    seller: sellers.laParis,
  }),
  sample({
    id: "of-banh-mi",
    name: "Bánh mì mềm chà bông",
    description: "Bánh mì mềm phủ chà bông và sốt bơ, làm sáng nay.",
    weightGrams: 120,
    kind: "bakery",
    price: 35000,
    originalPrice: 75000,
    unitsLeft: 0,
    unit: "chiếc",
    from: evening(21, 0),
    until: evening(21, 45),
    seller: sellers.laParis,
  }),
  sample({
    id: "of-ha-cao",
    name: "Há cảo tôm",
    description: "Há cảo tôm hấp, vỏ bột lọc mỏng. Hâm hấp lại 5 phút trước khi ăn.",
    weightGrams: 150,
    kind: "prepared_food",
    price: 25000,
    originalPrice: 59000,
    unitsLeft: 6,
    unit: "phần",
    from: evening(21, 15),
    until: evening(21, 45),
    seller: sellers.pandaChef,
  }),
  sample({
    id: "of-banh-bao",
    name: "Bánh bao xá xíu",
    kind: "prepared_food",
    price: 20000,
    originalPrice: 49000,
    unitsLeft: 5,
    unit: "phần",
    from: evening(21, 15),
    until: evening(21, 45),
    seller: sellers.pandaChef,
  }),
  sample({
    id: "of-com-thit-kho",
    name: "Cơm Thịt Kho Nước Dừa",
    description:
      "Cơm trắng với thịt ba chỉ kho nước dừa và trứng, kèm dưa leo. Hâm lò vi sóng 2 phút.",
    weightGrams: 400,
    kind: "prepared_food",
    price: 30000,
    originalPrice: 68000,
    unitsLeft: 2,
    unit: "suất",
    from: evening(20, 45),
    until: evening(21, 30),
    seller: sellers.netHue,
  }),
  sample({
    id: "of-tra-sua",
    name: "Trà Sữa Phúc Long",
    kind: "drinks",
    price: 25000,
    originalPrice: 55000,
    unitsLeft: 8,
    unit: "ly",
    from: evening(21, 30),
    until: evening(22, 0),
    seller: sellers.phucLong,
  }),
  sample({
    id: "of-bac-xiu",
    name: "Bạc Xỉu Đá",
    kind: "drinks",
    price: 15000,
    originalPrice: 29000,
    unitsLeft: 6,
    unit: "ly",
    from: evening(21, 30),
    until: evening(22, 0),
    seller: sellers.highlands,
  }),
  sample({
    id: "of-combo-nhom",
    name: "Combo Nhóm 3 Tụ Tập",
    kind: "mixed_box",
    price: 99000,
    originalPrice: 239000,
    unitsLeft: 2,
    unit: "phần",
    from: evening(21, 0),
    until: evening(21, 30),
    seller: sellers.kfc,
  }),
  sample({
    id: "of-pizza",
    name: "Pizza Thập Cẩm",
    kind: "other",
    price: 69000,
    originalPrice: 149000,
    unitsLeft: 3,
    unit: "chiếc",
    from: evening(21, 15),
    until: evening(22, 0),
    seller: sellers.pizzaHut,
  }),
  // Announcements, ahead of the contract (SEC-11 step 5; web/src/features/offers/proposed.ts).
  announce({
    id: "an-com-bo",
    name: "Cơm Bò Rang Giòn",
    kind: "prepared_food",
    price: 32000,
    originalPrice: 72000,
    estimatedUnits: 6,
    unit: "suất",
    from: evening(22, 0),
    until: evening(22, 45),
    seller: sellers.netHue,
  }),
  announce({
    id: "an-xiu-mai",
    name: "Xíu Mại Hấp",
    kind: "prepared_food",
    price: 24000,
    originalPrice: 55000,
    estimatedUnits: 8,
    unit: "phần",
    from: evening(22, 30),
    until: evening(23, 0),
    seller: sellers.pandaChef,
  }),
  announce({
    id: "an-ga-ran",
    name: "3 Miếng Gà Rán",
    kind: "prepared_food",
    price: 45000,
    originalPrice: 99000,
    estimatedUnits: 5,
    unit: "phần",
    from: evening(21, 45),
    until: evening(22, 15),
    seller: sellers.kfc,
  }),
  // La Paris's longer list, for the seller's page with many dishes and three tabs (SEC-88).
  sample({
    id: "of-croissant-hanh-nhan",
    name: "Bánh Croissant Hạnh Nhân",
    description: "Croissant nhân kem hạnh nhân, phủ lát hạnh nhân nướng.",
    weightGrams: 95,
    kind: "bakery",
    price: 36000,
    originalPrice: 80000,
    unitsLeft: 4,
    unit: "chiếc",
    from: evening(21, 15),
    until: evening(22, 0),
    seller: sellers.laParis,
  }),
  sample({
    id: "of-croissant-kem-trung",
    name: "Bánh Croissant Kem Trứng",
    description: "Croissant nhân kem trứng béo, nướng sáng nay.",
    weightGrams: 90,
    kind: "bakery",
    price: 32000,
    originalPrice: 70000,
    unitsLeft: 3,
    unit: "chiếc",
    from: evening(21, 15),
    until: evening(22, 0),
    seller: sellers.laParis,
  }),
  sample({
    id: "of-macaron",
    name: "Bánh Macaron Vani",
    description: "Hộp ba chiếc macaron vani, để lạnh trước khi ăn.",
    weightGrams: 45,
    kind: "bakery",
    price: 16000,
    originalPrice: 35000,
    unitsLeft: 6,
    unit: "hộp",
    from: evening(21, 15),
    until: evening(22, 0),
    seller: sellers.laParis,
  }),
  sample({
    id: "of-mille-feuille",
    name: "Choco Mille Feuille",
    description: "Bánh ngàn lớp kem sô-cô-la, dùng trong ngày.",
    weightGrams: 120,
    kind: "bakery",
    price: 32000,
    originalPrice: 70000,
    unitsLeft: 2,
    unit: "chiếc",
    from: evening(21, 15),
    until: evening(22, 0),
    seller: sellers.laParis,
  }),
  sample({
    id: "of-tiramisu",
    name: "Bánh Tiramisu Cà Phê",
    description: "Tiramisu cà phê truyền thống, cắt miếng. Giữ lạnh.",
    weightGrams: 150,
    kind: "mixed_box",
    price: 79000,
    originalPrice: 170000,
    unitsLeft: 2,
    unit: "miếng",
    from: evening(21, 15),
    until: evening(22, 0),
    seller: sellers.laParis,
  }),
  sample({
    id: "of-cheesecake",
    name: "Bánh Basque Cheesecake",
    description: "Cheesecake nướng cháy mặt kiểu Basque, cắt miếng. Giữ lạnh.",
    weightGrams: 130,
    kind: "mixed_box",
    price: 52000,
    originalPrice: 115000,
    unitsLeft: 3,
    unit: "miếng",
    from: evening(21, 15),
    until: evening(22, 0),
    seller: sellers.laParis,
  }),
  sample({
    id: "of-quiche",
    name: "Bánh Quiche Gà Phô Mai",
    description: "Quiche ngàn lớp nhân gà và phô mai. Hâm lò 5 phút.",
    weightGrams: 180,
    kind: "prepared_food",
    price: 27000,
    originalPrice: 60000,
    unitsLeft: 5,
    unit: "chiếc",
    from: evening(21, 15),
    until: evening(22, 0),
    seller: sellers.laParis,
  }),
];

/** In hours from now, as RFC 3339: a window that has not opened yet, whatever the time of the test. */
function hoursFromNow(hours) {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

// An offer reached only by its page, never in the home's list: its window opens three hours from now, so an
// order of it can always be cancelled free of charge in the tests.
const laterOffer = sample({
  id: "of-banh-bao-thit",
  name: "Bánh bao nhân thịt, 2 chiếc",
  kind: "prepared_food",
  price: 25000,
  originalPrice: 50000,
  unitsLeft: 6,
  unit: "túi",
  from: hoursFromNow(3),
  until: hoursFromNow(4),
  seller: sellers.pandaChef,
});

// Each dish's photograph from the shop's own menu, in the git-ignored copy of Tasco Mall's food directory
// (.tmp/tascomall-am-thuc, or STUB_PHOTOS_DIR). Without it, as in CI, a placeholder stands in.
const photosDir =
  process.env.STUB_PHOTOS_DIR ??
  fileURLToPath(new URL("../../../.tmp/tascomall-am-thuc/san-pham/", import.meta.url));
const photoFiles = {
  "ph-croissant": "la-paris/01-banh-croissant-truyen-thong.webp",
  "ph-eclair": "la-paris/05-banh-eclair-socola.webp",
  "ph-banh-mi": "la-paris/09-banh-mi-mem-cha-bong.webp",
  "ph-ha-cao": "panda-chef/01-ha-cao-tom.png",
  "ph-banh-bao": "panda-chef/07-banh-bao-xa-xiu.png",
  "ph-com-thit-kho": "net-hue/07-com-thit-kho-nuoc-dua.jpg",
  "ph-tra-sua": "phuc-long/01-tra-sua-phuc-long.jpg",
  "ph-bac-xiu": "highlands-coffee-2/01-bac-xiu-da.jpg",
  "ph-combo-nhom": "kfc/10-combo-nhom-3-tu-tap.jpg",
  "ph-pizza": "pizza-hut/02-pizza-thap-cam.webp",
  "ph-com-bo": "net-hue/08-com-bo-rang-gion.jpg",
  "ph-xiu-mai": "panda-chef/02-xiu-mai-hap.png",
  "ph-ga-ran": "kfc/01-3-mieng-ga-ran.jpg",
  "ph-croissant-hanh-nhan": "la-paris/02-banh-croissant-hanh-nhan.webp",
  "ph-croissant-kem-trung": "la-paris/03-banh-croissant-kem-trung.png",
  "ph-macaron": "la-paris/06-banh-macaron-vani.webp",
  "ph-mille-feuille": "la-paris/10-choco-mille-feuille.webp",
  "ph-tiramisu": "la-paris/04-banh-tiramisu-ca-phe-truyen-thong.webp",
  "ph-cheesecake": "la-paris/07-banh-basque-burnt-original-cheesecake.webp",
  "ph-quiche": "la-paris/08-banh-quiche-ngan-lop-nhan-ga-pho-mai.png",
  // The sellers' logos, from the directory's list of shops.
  "ph-logo-la-paris": "../quan-an/la-paris.png",
  "ph-logo-panda-chef": "../quan-an/panda-chef.png",
  "ph-logo-net-hue": "../quan-an/net-hue.png",
  "ph-logo-kfc": "../quan-an/kfc.jpeg",
  "ph-logo-pizza-hut": "../quan-an/pizza-hut.png",
  "ph-logo-phuc-long": "../giai-khat/phuc-long.png",
  "ph-logo-highlands": "../giai-khat/highlands-coffee-2.png",
};
const imageTypes = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

/** The dish's photograph when the directory is there, otherwise a placeholder. */
async function photo(id) {
  const file = photoFiles[id];
  if (file) {
    try {
      return { type: imageTypes[extname(file)], body: await readFile(join(photosDir, file)) };
    } catch {
      // Not on this machine: the placeholder below.
    }
  }
  return {
    type: "image/svg+xml",
    body: `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F1D7A8"/><stop offset="1" stop-color="#B9763E"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><text x="200" y="160" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#1C1A17" opacity="0.5">sample</text></svg>`,
  };
}

function fold(text) {
  return text.toLowerCase().replace(/đ/g, "d").normalize("NFD").replace(/[̀-ͯ]/g, "");
}

const DEFAULT_RADIUS_KM = 5;
const EARTH_RADIUS_M = 6_371_000;

/** Metres between two points on the Earth, by the haversine formula. */
function metresBetween([lat1, lon1], [lat2, lon2]) {
  const rad = (degrees) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h)));
}

// A range of times comes as tonight's hours, in Vietnam's offset (`tonightAt` in the web); it is read on the samples'
// day. "Now" comes in UTC and stays the moment it is.
function onSamplesDay(moment) {
  return moment?.endsWith("+07:00") ? `${samplesDay}${moment.slice(10)}` : moment;
}

function search(url) {
  const q = url.searchParams.get("q");
  const kind = url.searchParams.get("kind");
  const from = onSamplesDay(url.searchParams.get("collectFrom"));
  const to = onSamplesDay(url.searchParams.get("collectTo"));
  const near = url.searchParams.get("near")?.split(",").map(Number);
  const radiusKm = Number(url.searchParams.get("radiusKm") ?? DEFAULT_RADIUS_KM);
  const minPrice = url.searchParams.get("minPrice");
  const maxPrice = url.searchParams.get("maxPrice");
  const sellerId = url.searchParams.get("sellerId");
  const found = offers.filter(
    (offer) =>
      (!q || fold(offer.name).includes(fold(q)) || fold(offer.seller.name).includes(fold(q))) &&
      (!kind || kind.split(",").includes(offer.kind)) &&
      (!sellerId || offer.sellerId === sellerId) &&
      (!minPrice || offer.priceVnd >= Number(minPrice)) &&
      (!maxPrice || offer.priceVnd <= Number(maxPrice)) &&
      (!to || new Date(offer.windowStart) <= new Date(to)) &&
      (!from || new Date(from) < new Date(offer.windowEnd)),
  );
  if (!near) return found;
  // Around a point: only what lies within the radius, nearest first, each with its distance.
  return found
    .map((offer) => ({
      ...offer,
      distanceMeters: metresBetween(near, [
        offer.collectionPoint.latitude,
        offer.collectionPoint.longitude,
      ]),
    }))
    .filter((offer) => offer.distanceMeters <= radiusKm * 1000)
    .toSorted((a, b) => a.distanceMeters - b.distanceMeters);
}

// Signing in (SEC-29), as api/openapi.yaml describes it: the code 123456 is right and any other is not; the
// address limit@example.com has asked for too many codes. A right code sets the session cookie when the web
// asks for it ("session": "cookie"), and otherwise answers the token for the app's Bearer header, as the Go
// server does; GET /accounts/me and sign-out read either, the header first. Google is off unless STUB_GOOGLE_CLIENT_ID is set.
const sessionCookie = "secondbite_session";
// Each sign-in is a session of its own, as on the Go server: signing out, or deleting the account from one
// session, ends only what it should, so two tests that use the same address side by side do not sign each
// other out (SEC-125). The map goes from a session's token to its account.
const accounts = new Map();
let sessions = 0;
// The accounts made with a username (SEC-193) and their passwords, by username. lan.anh is there from the start.
// "limit.user" has used its tries, so every sign-in for it is refused with a wait.
const passwords = new Map([["lan.anh", "correct horse"]]);

/** Opens a session for account, handing it over as the web (a cookie) or the app (a token) asked. */
function startSession(response, account, session) {
  sessions += 1;
  const token = `stub-${Buffer.from(account.email || account.username).toString("hex")}-${sessions}`;
  accounts.set(token, account);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  if (session === "cookie") {
    json(
      response,
      201,
      { account, expiresAt },
      {
        "set-cookie": `${sessionCookie}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=34560000`,
      },
    );
  } else {
    json(response, 201, { account, expiresAt, token });
  }
}

function problem(response, status, code) {
  const language = requestLanguage.getStore() ?? "vi";
  response.writeHead(status, {
    "content-type": "application/problem+json",
    "content-language": language,
    vary: "Accept-Language",
  });
  response.end(
    JSON.stringify({
      type: `urn:secondbite:failure:${code.toLowerCase().replaceAll("_", "-")}`,
      status,
      detail: failureWords.get(code)?.[language],
      code,
      requestId: "STUB",
    }),
  );
}

/**
 * A dish or an offer answers with its photos, the cover first (SEC-119): one the stub did not give is the cover alone.
 * They are told by their kind, which a seller, an order's line and a photo do not have.
 */
function withPhotos(value) {
  if (Array.isArray(value)) return value.map(withPhotos);
  if (value === null || typeof value !== "object") return value;
  const copy = Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [key, withPhotos(inner)]),
  );
  if (copy.kind && copy.photo?.smallPath && !copy.photos) copy.photos = [copy.photo];
  return copy;
}

function json(response, status, body, headers = {}) {
  response.writeHead(status, { "content-type": "application/json", ...headers });
  response.end(JSON.stringify(withPhotos(withCanReview(body))));
}

/** Every order answered says whether its customer may rate it (SEC-145): collected and never rated. */
function withCanReview(body) {
  if (Array.isArray(body)) return body.map(withCanReview);
  if (!body || typeof body !== "object") return body;
  const out = Object.fromEntries(Object.entries(body).map(([k, v]) => [k, withCanReview(v)]));
  if (
    typeof out.number === "string" &&
    Array.isArray(out.lines) &&
    typeof out.status === "string"
  ) {
    out.canReview = out.status === "collected" && !out.review;
    // Collected or expired and not yet reported (SEC-84); the stub keeps no two-day bound.
    out.canReportProblem = (out.status === "collected" || out.status === "expired") && !out.problem;
  }
  return out;
}

async function readBody(request) {
  let text = "";
  for await (const chunk of request) text += chunk;
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

function tokenOf(request) {
  const bearer = /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1];
  if (bearer) return bearer;
  const cookie = request.headers.cookie ?? "";
  return new RegExp(`(?:^|; )${sessionCookie}=([^;]+)`).exec(cookie)?.[1];
}

/** The account of a username: it has no email, and a customer's role. */
function passwordAccount(username) {
  return {
    id: `ac-un-${Buffer.from(username).toString("hex")}`,
    email: "",
    username,
    displayName: "",
    role: "customer",
  };
}

async function auth(request, response, url) {
  if (request.method === "GET" && url.pathname === "/auth/methods") {
    const clientId = process.env.STUB_GOOGLE_CLIENT_ID;
    json(response, 200, clientId ? { google: { clientId } } : {});
    return true;
  }
  if (request.method === "POST" && url.pathname === "/auth/sign-in-codes") {
    const { email } = await readBody(request);
    if (typeof email !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      problem(response, 422, "IDENTITY_EMAIL_INVALID");
    } else if (email === "limit@example.com") {
      problem(response, 429, "IDENTITY_CODE_LIMIT_EXCEEDED");
    } else {
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      json(response, 202, { challengeId: `ch-${encodeURIComponent(email)}`, expiresAt });
    }
    return true;
  }
  if (request.method === "POST" && url.pathname === "/auth/sessions") {
    const { challengeId, code, session } = await readBody(request);
    if (code !== "123456") {
      problem(response, 422, "IDENTITY_CODE_INCORRECT");
      return true;
    }
    const email = decodeURIComponent(String(challengeId).slice(3));
    // An address that starts with "admin" is an admin's, as `secondbite admin grant` makes one.
    const role = email.startsWith("admin") ? "admin" : "customer";
    const account = {
      id: `ac-${Buffer.from(email).toString("hex")}`,
      email,
      username: "",
      displayName: "",
      role,
    };
    startSession(response, account, session);
    return true;
  }
  // Registering and signing in with a username and a password (SEC-193), as the server answers them: a username
  // is 3 to 30 letters, digits, '.', '_' and '-', kept as typed and matched exactly (Lan and lan are two names), a
  // password 8 to 128 characters and not the username; a taken username is refused, a wrong password and an unknown username alike, and "limit.user"
  // has used its tries.
  if (request.method === "POST" && url.pathname === "/auth/accounts") {
    const { username, password, session } = await readBody(request);
    const name = String(username ?? "");
    const length = Array.from(String(password ?? "")).length;
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,28}[A-Za-z0-9]$/.test(name)) {
      problem(response, 400, "IDENTITY_USERNAME_INVALID");
    } else if (length < 8 || length > 128 || password === name) {
      problem(response, 400, "IDENTITY_PASSWORD_INVALID");
    } else if (passwords.has(name)) {
      problem(response, 409, "IDENTITY_USERNAME_TAKEN");
    } else {
      passwords.set(name, password);
      startSession(response, passwordAccount(name), session);
    }
    return true;
  }
  if (request.method === "POST" && url.pathname === "/auth/password-sessions") {
    const { username, password, session } = await readBody(request);
    const name = String(username ?? "");
    if (name === "limit.user") {
      problem(response, 429, "IDENTITY_SIGN_IN_LIMIT_EXCEEDED");
    } else if (!passwords.has(name) || passwords.get(name) !== password) {
      problem(response, 400, "IDENTITY_CREDENTIALS_INCORRECT");
    } else {
      startSession(response, passwordAccount(name), session);
    }
    return true;
  }
  if (request.method === "DELETE" && url.pathname === "/auth/sessions/current") {
    accounts.delete(tokenOf(request));
    response.writeHead(204, {
      "set-cookie": `${sessionCookie}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    });
    response.end();
    return true;
  }
  if (request.method === "GET" && url.pathname === "/accounts/me") {
    const account = accounts.get(tokenOf(request));
    if (account) json(response, 200, account);
    else problem(response, 401, "IDENTITY_SESSION_INVALID");
    return true;
  }
  // The display name (SEC-61), as the server keeps it: trimmed, 1 to 50 characters.
  if (request.method === "PUT" && url.pathname === "/accounts/me") {
    const account = accounts.get(tokenOf(request));
    if (!account) {
      problem(response, 401, "PLATFORM_AUTHENTICATION_REQUIRED");
      return true;
    }
    const name = String((await readBody(request)).displayName ?? "").trim();
    if (name === "" || Array.from(name).length > 50) {
      problem(response, 400, "IDENTITY_DISPLAY_NAME_INVALID");
      return true;
    }
    account.displayName = name;
    json(response, 200, account);
    return true;
  }
  return deletion(request, response, url);
}

// Deleting an account made with a username (SEC-193) asks for its password; a wrong one deletes nothing.
async function passwordDeletion(request, response, account) {
  const { password } = await readBody(request);
  if (!account) problem(response, 401, "PLATFORM_AUTHENTICATION_REQUIRED");
  else if (!account.username) problem(response, 409, "IDENTITY_NO_PASSWORD");
  else if (passwords.get(account.username) !== password) {
    problem(response, 400, "IDENTITY_PASSWORD_INCORRECT");
  } else {
    for (const [other, signedIn] of accounts) {
      if (signedIn.username === account.username) accounts.delete(other);
    }
    passwords.delete(account.username);
    response.writeHead(204, {
      "set-cookie": `${sessionCookie}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    });
    response.end();
  }
}

// Changing the password of an account made with a username (SEC-208): the new password is judged first, then the
// current one; the account's other sessions end and the one asking stays.
async function passwordChange(request, response, account, token) {
  const { currentPassword, newPassword } = await readBody(request);
  if (!account) problem(response, 401, "PLATFORM_AUTHENTICATION_REQUIRED");
  else if (!account.username) problem(response, 409, "IDENTITY_NO_PASSWORD");
  else if (newPassword.length < 8 || newPassword.length > 128 || newPassword === account.username) {
    problem(response, 400, "IDENTITY_PASSWORD_INVALID");
  } else if (passwords.get(account.username) !== currentPassword) {
    problem(response, 400, "IDENTITY_PASSWORD_INCORRECT");
  } else {
    passwords.set(account.username, newPassword);
    for (const [other, signedIn] of accounts) {
      if (other !== token && signedIn.username === account.username) accounts.delete(other);
    }
    response.writeHead(204);
    response.end();
  }
}

// Deleting an account (SEC-37): the deletion code goes to the signed-in account's address; 123456 is right and
// any other is not, and a sign-in challenge cannot delete. A right code ends the session and clears the cookie.
// An address starting with "owner." owns a seller besides those it opened (sellerRoutes), for the warning
// before the deletion and for account settings.
async function deletion(request, response, url) {
  const token = tokenOf(request);
  const account = accounts.get(token);
  if (request.method === "PUT" && url.pathname === "/accounts/me/password") {
    await passwordChange(request, response, account, token);
    return true;
  }
  if (request.method === "POST" && url.pathname === "/accounts/me/password-deletion") {
    await passwordDeletion(request, response, account);
    return true;
  }
  if (request.method === "POST" && url.pathname === "/accounts/me/deletion-codes") {
    if (!account) problem(response, 401, "PLATFORM_AUTHENTICATION_REQUIRED");
    else if (!account.email) problem(response, 409, "IDENTITY_NO_EMAIL");
    else {
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      json(response, 202, { challengeId: `del-${encodeURIComponent(account.email)}`, expiresAt });
    }
    return true;
  }
  if (request.method === "POST" && url.pathname === "/accounts/me/deletion") {
    const { challengeId, code } = await readBody(request);
    if (!account) problem(response, 401, "PLATFORM_AUTHENTICATION_REQUIRED");
    else if (challengeId !== `del-${encodeURIComponent(account.email)}`) {
      problem(response, 410, "IDENTITY_CHALLENGE_GONE");
    } else if (code !== "123456") problem(response, 422, "IDENTITY_CODE_INCORRECT");
    else {
      for (const [other, signedIn] of accounts) {
        if (signedIn.email === account.email) accounts.delete(other);
      }
      response.writeHead(204, {
        "set-cookie": `${sessionCookie}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
      });
      response.end();
    }
    return true;
  }
  return false;
}

// The seller's side (SEC-57), as api/openapi.yaml describes it: a person opens stores, at most five, each active
// at once, and reads the ones they own. Kept per address, so every session of a person sees the same stores.
const storesOf = new Map();
/** Each store's posts, the newest first: the sample ones of a store named like Figma's, then what it posts. */
const postsBy = new Map();

function postsFor(seller) {
  if (!postsBy.has(seller.id)) {
    postsBy.set(
      seller.id,
      seller.name === "Tiệm bánh Pháp"
        ? postsOf(seller)
        : seller.name === "Tiệm có đơn"
          ? postsWithOrders(seller)
          : [],
    );
  }
  return postsBy.get(seller.id);
}

/** A store's posts as GET /sellers/{id}/offers answers: one on sale, one sold out, one over, one withdrawn. */
/** Each store's catalog, the newest dish first: a store named "Tiệm danh mục" starts with the three of Figma Q3b. */
const dishesBy = new Map();

function dishesFor(seller) {
  if (!dishesBy.has(seller.id)) {
    const dish = (n, name, kind, unit, hidden = false) => ({
      id: `di-${n}-${seller.id}`,
      sellerId: seller.id,
      name,
      kind,
      unit,
      description: "",
      ingredients: "",
      photo: {
        id: `ph-${n}`,
        largePath: `/photos/ph-${n}/1600.jpg`,
        smallPath: `/photos/ph-${n}/400.jpg`,
      },
      hidden,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    dishesBy.set(
      seller.id,
      seller.name === "Tiệm danh mục"
        ? [
            {
              ...dish(1, "Túi bánh mì và croissant, 4 chiếc", "bakery", "túi"),
              originalPriceVnd: 95000,
            },
            dish(2, "Cơm sườn nướng, 1 suất", "prepared_food", "suất", true),
            dish(3, "Xôi thập cẩm, 1 hộp", "prepared_food", "hộp"),
          ]
        : [],
    );
  }
  return dishesBy.get(seller.id);
}

/**
 * A store's reviews (SEC-154), as GET /sellers/{id}/reviews answers: the store named "Tiệm có đơn" has three, giving
 * five, four and two stars (Figma Q1b-3 to Q1b-5); any other has none, so no mean is answered.
 */
function sellerReviewsFor(seller, stars) {
  const all =
    seller.name === "Tiệm có đơn"
      ? [
          [
            5,
            "Bánh còn nóng, nhận nhanh.",
            ["fast_pickup", "good_quality"],
            "Lê Thu Hà",
            "Cơm sườn nướng",
            3,
          ],
          [4, "Suất cơm đầy đặn.", ["fair_portions"], "Nguyễn An", "Túi bánh mì và croissant", 2],
          [2, "Đợi hơi lâu.", [], "Trần Minh", "Xôi thập cẩm", 1],
        ].map(([n, comment, tags, customerName, dishes, daysAgo], i) => ({
          orderId: `rv-${i}-${seller.id}`,
          orderNumber: `SB-${10200 + i}`,
          customerName,
          dishes,
          stars: n,
          tags,
          comment,
          createdAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
        }))
      : [];
  const shown = all.filter((review) => stars.length === 0 || stars.includes(review.stars));
  const count = (n) => all.filter((review) => review.stars === n).length;
  const body = {
    items: shown,
    page: 1,
    pageSize: 25,
    total: shown.length,
    counts: {
      oneStar: count(1),
      twoStars: count(2),
      threeStars: count(3),
      fourStars: count(4),
      fiveStars: count(5),
    },
  };
  if (shown.length > 0) {
    body.average = shown.reduce((sum, review) => sum + review.stars, 0) / shown.length;
  }
  return body;
}

/**
 * A store's orders (SEC-78, SEC-102), as GET /sellers/{id}/orders answers for today: a store named "Tiệm có đơn"
 * has three being prepared, one marked ready, one handed over and one cancelled by its customer (Figma Q5, Q5h,
 * Q5i, Q5e, Q5f); one named "Tiệm có khách đã xoá" has one handed over to a customer who has since deleted their
 * account (Figma Q5p, SEC-165); one named "Tiệm có đơn hết giờ" has one whose window ended an hour ago, which its
 * staff may still confirm handed over for two days (#286); one named "Tiệm có đơn hôm qua" has one of yesterday
 * evening that ended expired, listed on yesterday only; any other starts empty.
 * The windows run from an hour ago to three hours on, so none reads as expired but that one.
 */
const sellerOrdersBy = new Map();
const YESTERDAYS_STORE = "Tiệm có đơn hôm qua";
const yesterday = () => vietnamDay.format(new Date(Date.now() - 86_400_000));

function sellerOrdersFor(seller) {
  if (!sellerOrdersBy.has(seller.id)) {
    const order = (n, status, name, phone, dish, unit, units, price, extra = {}) => ({
      id: `or-${n}-${seller.id}`,
      number: `SB-${10100 + n}`,
      checkoutId: `ch-${n}-${seller.id}`,
      codeAttemptsLeft: 3,
      status,
      customerName: name,
      customerPhone: phone,
      seller: {
        id: seller.id,
        name: seller.name,
        address: seller.address,
        latitude: 21.0565,
        longitude: 105.8964,
      },
      lines: [
        {
          offerId: `of-${n}-${seller.id}`,
          name: dish,
          unit,
          units,
          priceVnd: price,
          originalPriceVnd: price * 2,
          photo: {
            id: "ph-1",
            largePath: "/photos/ph-1/1600.jpg",
            smallPath: "/photos/ph-1/400.jpg",
          },
        },
      ],
      totalVnd: price * units,
      discountVnd: 0,
      get payVnd() {
        return this.totalVnd - this.discountVnd;
      },
      windowStart: new Date(Date.now() - 3_600_000).toISOString(),
      windowEnd: new Date(Date.now() + 3 * 3_600_000).toISOString(),
      createdAt: new Date().toISOString(),
      get unreadMessages() {
        return unreadOf(this.id, "seller");
      },
      get messageCount() {
        return countOf(this.id);
      },
      ...extra,
    });
    sellerOrdersBy.set(
      seller.id,
      seller.name === "Tiệm có đơn"
        ? [
            order(1, "confirmed", "Lê Thu Hà", "0905111222", "Cơm sườn nướng", "suất", 1, 30000),
            order(
              2,
              "confirmed",
              "Nguyễn An",
              "0912345678",
              "Túi bánh mì và croissant",
              "túi",
              2,
              57000,
            ),
            order(3, "confirmed", "Trần Minh", "0987654321", "Xôi thập cẩm", "hộp", 1, 30000),
            order(
              4,
              "collected",
              "Phạm Quốc Bảo",
              "0933222888",
              "Túi bánh mì và croissant",
              "túi",
              1,
              57000,
              // Its customer confirmed they collected it; the store had not pressed "Đã giao".
              {
                collectedAt: new Date().toISOString(),
                collectedBy: "customer",
              },
            ),
            order(5, "cancelled", "Võ Lan", "0900123456", "Xôi thập cẩm", "hộp", 1, 30000, {
              cancelledAt: new Date().toISOString(),
            }),
            order(6, "ready", "Đỗ Hương", "0966333444", "Bánh mì mềm chà bông", "túi", 1, 30000, {
              readyAt: new Date().toISOString(),
            }),
          ]
        : seller.name === "Tiệm có khách đã xoá"
          ? // A customer who deleted their account: the server took their name and phone off it (SEC-165).
            [
              order(7, "collected", "", "", "Cơm sườn nướng", "suất", 1, 30000, {
                collectedAt: new Date().toISOString(),
                collectedBy: "seller",
              }),
            ]
          : seller.name === "Tiệm có đơn miễn phí"
            ? // Food given away at 0 đồng, worth 30.000đ (SEC-211).
              [
                order(8, "confirmed", "Nguyễn Hoa", "0912000111", "Cơm suất tặng", "suất", 1, 0, {
                  lines: [
                    {
                      offerId: `of-8-${seller.id}`,
                      name: "Cơm suất tặng",
                      unit: "suất",
                      units: 1,
                      priceVnd: 0,
                      originalPriceVnd: 30000,
                      photo: {
                        id: "ph-1",
                        largePath: "/photos/ph-1/1600.jpg",
                        smallPath: "/photos/ph-1/400.jpg",
                      },
                    },
                  ],
                }),
              ]
            : seller.name === "Tiệm có đơn hết giờ"
              ? [
                  order(9, "expired", "Bùi Mai", "0977111333", "Xôi thập cẩm", "hộp", 1, 30000, {
                    windowStart: new Date(Date.now() - 3 * 3_600_000).toISOString(),
                    windowEnd: new Date(Date.now() - 3_600_000).toISOString(),
                    handOverUntil: new Date(Date.now() + 47 * 3_600_000).toISOString(),
                  }),
                ]
              : seller.name === YESTERDAYS_STORE
                ? [
                    order(10, "expired", "Đỗ Hạnh", "0966000111", "Bánh cuốn", "suất", 1, 25000, {
                      windowStart: vietnamTime(yesterday(), 18, 0),
                      windowEnd: vietnamTime(yesterday(), 20, 0),
                      handOverUntil: new Date(
                        Date.parse(vietnamTime(yesterday(), 20, 0)) + 48 * 3_600_000,
                      ).toISOString(),
                    }),
                  ]
                : [],
    );
  }
  return sellerOrdersBy.get(seller.id);
}

/** What the seller's people do with an order: mark it ready, hand it over, refuse it with a reason, or take either back. */
const REFUSALS = [
  "not_suitable",
  "wrong_items",
  "no_answer",
  "no_show",
  "late",
  "sold_out",
  "other",
];

async function staffOrderAction(request, response, mine, id, action) {
  const order = mine.flatMap((seller) => sellerOrdersFor(seller)).find((found) => found.id === id);
  if (!order) {
    problem(response, 404, "ORDER_NOT_FOUND");
    return;
  }
  const open = order.status === "confirmed" || order.status === "ready";
  // Handed over after its window: taken back to expired, and handed over late again (#286).
  const late = order.status === "collected" && order.collectedAt >= order.windowEnd;
  const lateUntil = new Date(Date.parse(order.windowEnd) + 48 * 3_600_000).toISOString();
  if (action === "reopen") {
    if (order.status !== "collected" && order.status !== "refused") {
      problem(response, 409, "ORDER_TRANSITION_NOT_ALLOWED");
      return;
    }
    order.status = late ? "expired" : "confirmed";
    if (late) order.handOverUntil = lateUntil;
    delete order.readyAt;
    delete order.collectedAt;
    delete order.collectedBy;
    delete order.refusedAt;
    delete order.refuseReason;
    delete order.refuseNote;
  } else if (action === "hand-over" && order.status === "collected") {
    // Collected already, by staff or confirmed by its customer: answered as it is.
  } else if (action === "hand-over" && order.handOverUntil > new Date().toISOString()) {
    order.status = "collected";
    order.collectedAt = new Date().toISOString();
    order.collectedBy = "seller";
    delete order.handOverUntil;
  } else if (!open) {
    problem(response, 409, "ORDER_TRANSITION_NOT_ALLOWED");
    return;
  } else if (action === "ready") {
    order.status = "ready";
    order.readyAt = new Date().toISOString();
  } else if (action === "hand-over") {
    order.status = "collected";
    order.collectedAt = new Date().toISOString();
    order.collectedBy = "seller";
  } else {
    const { reason, note } = await readBody(request);
    if (!REFUSALS.includes(reason)) {
      problem(response, 400, "ORDER_REFUSAL_INVALID");
      return;
    }
    order.status = "refused";
    order.refusedAt = new Date().toISOString();
    order.refuseReason = reason;
    if (typeof note === "string" && note) order.refuseNote = note;
  }
  json(response, 200, order);
}

/** A store with one live post of which units are ordered, for the screens that lock the price and the hours. */
function postsWithOrders(seller) {
  return postsOf(seller)
    .slice(0, 1)
    .map((post) => ({ ...post, name: "Bánh mì que, 3 chiếc", units: 3, unitsLeft: 1 }));
}

function postsOf(seller) {
  const post = (n, status, name, units, unitsLeft, from, until, extra = {}) => ({
    id: `of-${n}-${seller.id}`,
    sellerId: seller.id,
    status,
    name,
    description: "",
    kind: "bakery",
    unit: "suất",
    units,
    unitsLeft,
    priceVnd: 57000,
    originalPriceVnd: 95000,
    discountPercent: 40,
    perOrderMax: 5,
    photo: {
      id: `ph-${n}`,
      largePath: `/photos/ph-${n}/1600.jpg`,
      smallPath: `/photos/ph-${n}/400.jpg`,
    },
    photos: [photoBody(`ph-${n}`)],
    windowStart: tonight(...from),
    windowEnd: tonight(...until),
    collectionPoint: { latitude: 21.0565, longitude: 105.8964, address: seller.address },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...extra,
  });
  return [
    post(1, "on_sale", "Túi bánh mì và croissant, 4 chiếc", 3, 3, [20, 30], [21, 30]),
    post(2, "sold_out", "Xôi thập cẩm, 1 hộp", 4, 0, [20, 0], [21, 0]),
    post(3, "closed", "Bánh su kem, 6 cái", 3, 1, [18, 0], [19, 0]),
    post(4, "withdrawn", "Cơm sườn nướng, 1 suất", 2, 2, [18, 0], [19, 0], {
      withdrawnAt: new Date().toISOString(),
    }),
  ];
}

// The seller an address starting with "owner." owns (SEC-37).
function ownerSeller() {
  return {
    id: "se-stub",
    name: "Bánh mì Tasco",
    address: "Tasco Mall, Việt Hưng",
    latitude: 21.0565,
    longitude: 105.8964,
    phone: "0912 345 678",
    status: "active",
    myRole: "owner",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/** Whether the path names an order a customer placed through the stub, which ordersApi hands over instead. */
function isCustomerOrder(pathname) {
  return orders.some((order) => pathname.startsWith(`/orders/${order.id}/`));
}

// An order's chat and its live socket's tickets (SEC-117), as api/openapi.yaml describes them: the customer who
// placed the order (account or access) and a signed-in seller's person write to it, each message gets the next
// number, a sent message keyed twice is one, and the chat is writable until two hours after the window closes or
// the order ends. A test plays the other side through POST /__stub/chat/{orderId}; the stub holds no socket
// (the specs answer /api/live themselves). A ticket is "tk-" and the topic it opens, so they know which to confirm.
const chats = new Map();
const CHAT_GRACE_MS = 2 * 3_600_000;

function chatOf(orderId) {
  if (!chats.has(orderId)) {
    chats.set(orderId, { messages: [], seen: { customer: 0, seller: 0 }, keys: new Map() });
  }
  return chats.get(orderId);
}

/** How many messages the chat holds; the orders carry it as `messageCount`. */
function countOf(orderId) {
  return chats.get(orderId)?.messages.length ?? 0;
}

/** How many messages of the other side the reader has not seen yet; the orders carry it as `unreadMessages`. */
function unreadOf(orderId, side) {
  const chat = chats.get(orderId);
  if (!chat) return 0;
  return chat.messages.filter((m) => m.from !== side && m.seq > chat.seen[side]).length;
}

function chatState(order) {
  const ended = order.status === "cancelled" || order.status === "refused";
  const closesAt = new Date(new Date(order.windowEnd).getTime() + CHAT_GRACE_MS);
  return { open: !ended && closesAt > new Date(), closesAt: closesAt.toISOString() };
}

// What the stores told the team (SEC-82): what tests send, the latest first, then one the admins' report shows
// from the start.
const storeFeedback = [];
const seededFeedback = [
  {
    id: "fb-seeded",
    sellerId: "se-admin-01",
    sellerName: "Tiệm bánh Pháp",
    text: "Khách hay hỏi giờ lấy, nên hiện giờ ngay trên mã QR.",
    sentAt: "2026-10-23T14:10:00Z",
  },
];

// The kinds of problem a customer reports (SEC-84).
const PROBLEM_KINDS = ["missing_item", "wrong_item", "poor_quality", "store_closed"];

async function chatRoutes(request, response, url) {
  // A test reports a problem on a store's order, as its customer would (SEC-84).
  const reported = /^\/__stub\/problem\/([\w-]+)$/.exec(url.pathname);
  if (request.method === "POST" && reported) {
    const { kind, note } = await readBody(request);
    const found = [...sellerOrdersBy.values()].flat().find((o) => o.id === reported[1]);
    if (found) found.problem = { kind, note, reportedAt: new Date().toISOString() };
    response.writeHead(found ? 204 : 404).end();
    return true;
  }
  const injected = /^\/__stub\/chat\/([\w-]+)$/.exec(url.pathname);
  if (request.method === "POST" && injected) {
    const { from, text } = await readBody(request);
    const chat = chatOf(injected[1]);
    chat.messages.push({
      seq: chat.messages.length + 1,
      from,
      text,
      sentAt: new Date().toISOString(),
    });
    response.writeHead(204).end();
    return true;
  }
  const sellerTicket = /^\/sellers\/([\w-]+)\/orders\/live-ticket$/.exec(url.pathname);
  const route = /^\/orders\/([\w-]+)\/(live-ticket|messages(?:\/seen)?)$/.exec(url.pathname);
  if (!sellerTicket && !route) return false;
  const account = accounts.get(tokenOf(request));
  const expiresAt = new Date(Date.now() + 30_000).toISOString();
  if (sellerTicket) {
    if (!account) problem(response, 401, "IDENTITY_SESSION_INVALID");
    else json(response, 200, { ticket: `tk-seller:${sellerTicket[1]}`, expiresAt });
    return true;
  }
  const customerOrder = orders.find((found) => found.id === route[1]);
  const staffOrder = customerOrder
    ? undefined
    : [...sellerOrdersBy.values()].flat().find((found) => found.id === route[1]);
  const found = customerOrder ?? staffOrder;
  const side = customerOrder ? "customer" : "seller";
  const allowed = customerOrder
    ? placedBy(request, account, customerOrder)
    : Boolean(account && staffOrder);
  if (!found || !allowed) {
    problem(response, 404, "ORDER_NOT_FOUND");
    return true;
  }
  const chat = chatOf(found.id);
  if (route[2] === "live-ticket") {
    json(response, 200, { ticket: `tk-order:${found.id}`, expiresAt });
  } else if (route[2] === "messages/seen") {
    const { upTo } = await readBody(request);
    chat.seen[side] = Math.max(chat.seen[side], Number(upTo) || 0);
    response.writeHead(204).end();
  } else if (request.method === "GET") {
    const after = Number(url.searchParams.get("after") ?? 0);
    json(response, 200, {
      messages: chat.messages.filter((m) => m.seq > after),
      seen: chat.seen,
      ...chatState(found),
    });
  } else {
    const key = request.headers["idempotency-key"];
    const { text } = await readBody(request);
    const sent = chat.keys.get(`${side}:${key}`);
    if (sent) json(response, 200, sent);
    else if (!chatState(found).open) problem(response, 409, "ORDER_CHAT_CLOSED");
    else if (typeof text !== "string" || !text.trim() || text.length > 1000) {
      problem(response, 400, "ORDER_MESSAGE_INVALID");
    } else {
      const message = {
        seq: chat.messages.length + 1,
        from: side,
        text,
        sentAt: new Date().toISOString(),
      };
      chat.messages.push(message);
      chat.keys.set(`${side}:${key}`, message);
      json(response, 201, message);
    }
  }
  return true;
}

// Favourites (SEC-109), as api/openapi.yaml describes them: a signed-in person follows the active sellers of
// the catalog above, idempotently, and lists the ones they follow, the latest first. Kept per address.
const followsOf = new Map();
/** Where the sample sellers are, as their public profile shows. */
const SAMPLE_LOCATION = { latitude: 21.0565, longitude: 105.8964 };

async function favouriteRoutes(request, response, url) {
  const follow = /^\/sellers\/([\w-]+)\/follow$/.exec(url.pathname);
  const isList = request.method === "GET" && url.pathname === "/sellers/followed";
  if (!isList && !follow) return false;
  const account = accounts.get(tokenOf(request));
  if (!account) {
    problem(response, 401, "PLATFORM_AUTHENTICATION_REQUIRED");
    return true;
  }
  const followed = followsOf.get(account.email) ?? [];
  if (isList) {
    const profiles = followed.map(({ rating: _rating, ...profile }) => ({
      ...profile,
      ...SAMPLE_LOCATION,
    }));
    json(response, 200, { sellers: profiles });
  } else if (request.method === "DELETE") {
    followsOf.set(
      account.email,
      followed.filter((seller) => seller.id !== follow[1]),
    );
    response.writeHead(204).end();
  } else if (request.method === "PUT") {
    const seller = Object.values(sellers).find((candidate) => candidate.id === follow[1]);
    if (!seller) problem(response, 404, "SELLER_NOT_FOUND");
    else {
      followsOf.set(account.email, [seller, ...followed.filter((found) => found !== seller)]);
      response.writeHead(204).end();
    }
  } else return false;
  return true;
}

/** Hanoi's box, as the server's servedArea (server/internal/seller/location.go). */
function inHanoi(latitude, longitude) {
  return latitude >= 20.53 && latitude <= 21.42 && longitude >= 105.25 && longitude <= 106.06;
}

// A store's people (SEC-162): the owner who opened it, then the staff it adds, who see the store as theirs.
const storeMembers = new Map();
const accountIdOf = (email) => `ac-${Buffer.from(email).toString("hex")}`;

function membersOf(seller, ownerEmail) {
  if (!storeMembers.has(seller.id))
    storeMembers.set(seller.id, [
      {
        accountId: accountIdOf(ownerEmail),
        email: ownerEmail,
        role: "owner",
        addedAt: seller.createdAt,
      },
    ]);
  return storeMembers.get(seller.id);
}

/** GET and POST /sellers/{id}/members, DELETE /sellers/{id}/members/{accountId}, as the server answers them. */
async function storeMemberRoutes(request, response, url, email, mine) {
  const match = /^\/sellers\/([\w-]+)\/members(?:\/([\w-]+))?$/.exec(url.pathname);
  if (!match) return false;
  const seller = mine.find((candidate) => candidate.id === match[1]);
  if (!seller) {
    problem(response, 404, "SELLER_NOT_FOUND");
    return true;
  }
  const owner = seller.myRole === "owner";
  const members = membersOf(seller, owner ? email : (seller.ownerEmail ?? email));
  if (request.method === "GET" && !match[2]) {
    json(response, 200, { members });
  } else if (request.method === "POST" && !match[2]) {
    const added = String((await readBody(request)).email ?? "")
      .trim()
      .toLowerCase();
    if (!owner) problem(response, 403, "SELLER_OWNER_REQUIRED");
    else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(added))
      problem(response, 400, "IDENTITY_EMAIL_INVALID");
    else if (members.some((m) => m.email === added))
      problem(response, 409, "SELLER_ALREADY_MEMBER");
    else {
      const member = {
        accountId: accountIdOf(added),
        email: added,
        role: "staff",
        addedAt: new Date().toISOString(),
      };
      members.push(member);
      // The person sees the store among theirs at their next sign-in, as staff.
      storesOf.set(added, [
        ...(storesOf.get(added) ?? []),
        { ...seller, myRole: "staff", ownerEmail: email },
      ]);
      json(response, 201, member);
    }
  } else if (request.method === "DELETE" && match[2]) {
    const member = members.find((m) => m.accountId === match[2]);
    const self = match[2] === accountIdOf(email);
    if (!member || member.role !== "staff") problem(response, 404, "SELLER_MEMBER_NOT_FOUND");
    else if (!owner && !self) problem(response, 403, "SELLER_OWNER_REQUIRED");
    else {
      members.splice(members.indexOf(member), 1);
      storesOf.set(
        member.email,
        (storesOf.get(member.email) ?? []).filter((candidate) => candidate.id !== seller.id),
      );
      response.writeHead(204).end();
    }
  } else return false;
  return true;
}

async function sellerRoutes(request, response, url) {
  const token = tokenOf(request);
  const isSellerRoute =
    url.pathname === "/sellers" ||
    url.pathname === "/sellers/mine" ||
    url.pathname === "/sellers/address" ||
    url.pathname === "/sellers/places" ||
    url.pathname === "/photos" ||
    /^\/sellers\/[\w-]+(\/photo|\/offers|\/dishes|\/orders|\/feedback|\/reviews|\/members(\/[\w-]+)?)?$/.test(
      url.pathname,
    ) ||
    (/^\/orders\/[\w-]+\/(ready|hand-over|reopen|refuse|problem\/answer)$/.test(url.pathname) &&
      !isCustomerOrder(url.pathname)) ||
    /^\/orders\/or-\d+-[\w-]+$/.test(url.pathname) ||
    /^\/offers\/[\w-]+(\/withdraw)?$/.test(url.pathname) ||
    /^\/dishes\/[\w-]+$/.test(url.pathname);
  if (!isSellerRoute) return false;
  if (!accounts.has(token)) {
    problem(response, 401, "IDENTITY_SESSION_INVALID");
    return true;
  }
  const email = accounts.get(token).email;
  const mine = storesOf.get(email) ?? [];
  if (request.method === "GET" && url.pathname === "/sellers/address") {
    // A point in Cầu Giấy has an address; any other has none, as the geocoder knows nothing there.
    const near = Math.abs(Number(url.searchParams.get("latitude")) - 21.0367) < 0.01;
    json(response, 200, { address: near ? "21 Phố Cầu Giấy, Dịch Vọng, Cầu Giấy, Hà Nội" : "" });
    return true;
  }
  if (request.method === "GET" && url.pathname === "/sellers/places") {
    // "hoa lam" finds the street, with a house number typed first put before it, as the server does (SEC-66).
    const words = (url.searchParams.get("q") ?? "").toLowerCase();
    const number = /^(\d\w*) /.exec(words)?.[1];
    const places = words.includes("hoa lam")
      ? [
          {
            address: `${number ? `${number} ` : ""}Phố Hoa Lâm, Việt Hưng, Hà Nội`,
            latitude: 21.0543,
            longitude: 105.8962,
          },
          {
            address: "Ngõ 139 Phố Hoa Lâm, Việt Hưng, Hà Nội",
            latitude: 21.0551,
            longitude: 105.8975,
          },
        ]
      : [];
    json(response, 200, { places });
    return true;
  }
  if (request.method === "GET" && url.pathname === "/sellers/mine") {
    // An address starting with "ending." has its session end between the account and its sellers (SEC-69).
    if (accounts.get(token).email.startsWith("ending.")) {
      problem(response, 401, "IDENTITY_SESSION_INVALID");
      return true;
    }
    const owned = accounts.get(token).email.startsWith("owner.") ? [ownerSeller()] : [];
    json(response, 200, { sellers: [...owned, ...mine] });
    return true;
  }
  if (request.method === "POST" && url.pathname === "/sellers") {
    const body = await readBody(request);
    const digits = String(body.phone ?? "").replace(/\D/g, "");
    if (!String(body.name ?? "").trim() || !String(body.address ?? "").trim()) {
      problem(response, 422, "SELLER_DETAILS_INVALID");
    } else if (digits.length < 9 || digits.length > 15) {
      problem(response, 422, "SELLER_PHONE_INVALID");
    } else if (!inHanoi(body.latitude, body.longitude)) {
      problem(response, 400, "SELLER_LOCATION_OUTSIDE");
    } else if (mine.length >= 5) {
      problem(response, 409, "SELLER_LIMIT_REACHED");
    } else {
      const now = new Date().toISOString();
      const seller = {
        id: `se-${mine.length + 1}-${token.slice(5)}`,
        name: body.name.trim(),
        address: body.address.trim(),
        phone: digits,
        latitude: body.latitude,
        longitude: body.longitude,
        status: "active",
        myRole: "owner",
        createdAt: now,
        updatedAt: now,
      };
      storesOf.set(email, [...mine, seller]);
      json(response, 201, seller);
    }
    return true;
  }
  // The owner changes the store's details, its pin among them (SEC-66).
  const changed = /^\/sellers\/([\w-]+)$/.exec(url.pathname);
  if (request.method === "PUT" && changed) {
    const seller = mine.find((candidate) => candidate.id === changed[1]);
    const body = await readBody(request);
    if (!seller) problem(response, 404, "SELLER_NOT_FOUND");
    else if (seller.myRole !== "owner") problem(response, 403, "SELLER_OWNER_REQUIRED");
    else if (!String(body.address ?? "").trim()) problem(response, 422, "SELLER_DETAILS_INVALID");
    else if (!inHanoi(body.latitude, body.longitude))
      problem(response, 400, "SELLER_LOCATION_OUTSIDE");
    else {
      Object.assign(seller, {
        // The name and the phone number change with the rest, as the server's PUT does (SEC-144).
        name: String(body.name ?? seller.name).trim() || seller.name,
        phone: String(body.phone ?? seller.phone).trim(),
        address: body.address.trim(),
        latitude: body.latitude,
        longitude: body.longitude,
        updatedAt: new Date().toISOString(),
      });
      json(response, 200, seller);
    }
    return true;
  }
  if (request.method === "POST" && url.pathname === "/photos") {
    for await (const chunk of request) void chunk;
    json(response, 201, {
      id: "ph-upload",
      width: 400,
      height: 400,
      largePath: "/photos/ph-upload/1600.jpg",
      smallPath: "/photos/ph-upload/400.jpg",
    });
    return true;
  }
  const staffAction = /^\/orders\/([\w-]+)\/(ready|hand-over|reopen|refuse)$/.exec(url.pathname);
  const staffOrder = /^\/orders\/(or-\d+-[\w-]+)$/.exec(url.pathname);
  if (request.method === "GET" && staffOrder) {
    const found = mine
      .flatMap((seller) => sellerOrdersFor(seller))
      .find((o) => o.id === staffOrder[1]);
    if (found) json(response, 200, found);
    else problem(response, 404, "ORDER_NOT_FOUND");
    return true;
  }
  if (request.method === "POST" && staffAction) {
    await staffOrderAction(request, response, mine, staffAction[1], staffAction[2]);
    return true;
  }
  const answered = /^\/orders\/([\w-]+)\/problem\/answer$/.exec(url.pathname);
  if (request.method === "POST" && answered) {
    const found = mine
      .flatMap((seller) => sellerOrdersFor(seller))
      .find((o) => o.id === answered[1]);
    const { answer } = await readBody(request);
    const words = String(answer ?? "").trim();
    if (!found) problem(response, 404, "ORDER_NOT_FOUND");
    else if (words.length < 1 || words.length > 500) problem(response, 400, "ORDER_ANSWER_INVALID");
    else if (!found.problem) problem(response, 404, "ORDER_PROBLEM_NOT_FOUND");
    else if (found.problem.answer) problem(response, 409, "ORDER_PROBLEM_ALREADY_ANSWERED");
    else {
      found.problem.answer = words;
      found.problem.answeredAt = new Date().toISOString();
      json(response, 200, found);
    }
    return true;
  }
  const ordersOfStore = /^\/sellers\/([\w-]+)\/orders$/.exec(url.pathname);
  if (request.method === "GET" && ordersOfStore) {
    const seller = mine.find((candidate) => candidate.id === ordersOfStore[1]);
    if (!seller) {
      problem(response, 404, "SELLER_NOT_FOUND");
      return true;
    }
    // The stub lists a store's orders on one day, today but for the store of yesterday's; any other day is empty.
    const today = vietnamDay.format(new Date());
    const listed = seller.name === YESTERDAYS_STORE ? yesterday() : today;
    const day = url.searchParams.get("day") || today;
    json(response, 200, { orders: day === listed ? sellerOrdersFor(seller) : [] });
    return true;
  }
  if (await storeMemberRoutes(request, response, url, email, mine)) return true;
  const feedbackOf = /^\/sellers\/([\w-]+)\/feedback$/.exec(url.pathname);
  if (request.method === "POST" && feedbackOf) {
    const seller = mine.find((candidate) => candidate.id === feedbackOf[1]);
    const text = String((await readBody(request)).text ?? "").trim();
    if (!seller) problem(response, 404, "SELLER_NOT_FOUND");
    else if (text.length < 1 || text.length > 1000)
      problem(response, 400, "SELLER_FEEDBACK_INVALID");
    else {
      storeFeedback.unshift({
        id: `fb-${storeFeedback.length + 1}`,
        sellerId: seller.id,
        sellerName: seller.name,
        text,
        sentAt: new Date().toISOString(),
      });
      response.writeHead(204).end();
    }
    return true;
  }
  const reviewsOfStore = /^\/sellers\/([\w-]+)\/reviews$/.exec(url.pathname);
  if (request.method === "GET" && reviewsOfStore) {
    const seller = mine.find((candidate) => candidate.id === reviewsOfStore[1]);
    if (!seller) {
      problem(response, 404, "SELLER_NOT_FOUND");
      return true;
    }
    json(response, 200, sellerReviewsFor(seller, url.searchParams.getAll("stars").map(Number)));
    return true;
  }
  const catalog = /^\/sellers\/([\w-]+)\/dishes$/.exec(url.pathname);
  if (catalog) {
    const seller = mine.find((candidate) => candidate.id === catalog[1]);
    if (!seller) {
      problem(response, 404, "SELLER_NOT_FOUND");
    } else if (request.method === "GET") {
      json(response, 200, { dishes: dishesFor(seller) });
    } else if (request.method === "POST") {
      const body = await readBody(request);
      const dishes = dishesFor(seller);
      if (!String(body.name ?? "").trim()) {
        problem(response, 422, "OFFER_DETAILS_INVALID");
      } else if (dishes.length >= 100) {
        problem(response, 409, "OFFER_DISH_LIMIT_REACHED");
      } else {
        const now = new Date().toISOString();
        const dish = {
          id: `di-new-${dishes.length + 1}-${seller.id}`,
          sellerId: seller.id,
          name: body.name.trim(),
          kind: body.kind,
          kindLabel: body.kindLabel ?? "",
          unit: body.unit || "suất",
          description: body.description ?? "",
          ingredients: body.ingredients ?? "",
          ...(body.originalPriceVnd ? { originalPriceVnd: body.originalPriceVnd } : {}),
          photo: {
            id: body.photoId,
            largePath: `/photos/${body.photoId}/1600.jpg`,
            smallPath: `/photos/${body.photoId}/400.jpg`,
          },
          photos: photosBody(body.photoId, body.morePhotoIds),
          hidden: Boolean(body.hidden),
          createdAt: now,
          updatedAt: now,
        };
        dishes.unshift(dish);
        json(response, 201, dish);
      }
    }
    return true;
  }
  const dishRoute = /^\/dishes\/([\w-]+)$/.exec(url.pathname);
  if (dishRoute) {
    const own = mine.find((store) => dishesFor(store).some((d) => d.id === dishRoute[1]));
    if (!own) {
      problem(response, 404, "OFFER_DISH_NOT_FOUND");
      return true;
    }
    const dishes = dishesFor(own);
    const dish = dishes.find((d) => d.id === dishRoute[1]);
    if (request.method === "DELETE") {
      dishes.splice(dishes.indexOf(dish), 1);
      response.writeHead(204).end();
    } else if (request.method === "PATCH") {
      const { photoId, morePhotoIds, ...body } = await readBody(request);
      Object.assign(dish, body, { updatedAt: new Date().toISOString() });
      // 0 takes the original price away.
      if (body.originalPriceVnd === 0) delete dish.originalPriceVnd;
      if (photoId) {
        dish.photo = {
          id: photoId,
          largePath: `/photos/${photoId}/1600.jpg`,
          smallPath: `/photos/${photoId}/400.jpg`,
        };
      }
      if (photoId || morePhotoIds) {
        dish.photos = photosBody(
          photoId ?? dish.photo.id,
          morePhotoIds ?? (dish.photos ?? [dish.photo]).slice(1).map((p) => p.id),
        );
      }
      json(response, 200, dish);
    }
    return true;
  }
  const one = /^\/sellers\/([\w-]+)(\/offers)?$/.exec(url.pathname);
  if (request.method === "GET" && one) {
    const seller = mine.find((candidate) => candidate.id === one[1]);
    if (!seller) problem(response, 404, "SELLER_NOT_FOUND");
    else if (one[2]) {
      // A store named like the Figma sample has its posts; any other starts empty.
      json(response, 200, { offers: postsFor(seller) });
    } else json(response, 200, seller);
    return true;
  }
  if (request.method === "POST" && one?.[2]) {
    const seller = mine.find((candidate) => candidate.id === one[1]);
    if (!seller) {
      problem(response, 404, "SELLER_NOT_FOUND");
      return true;
    }
    const body = await readBody(request);
    if (body.priceVnd > Math.floor((body.originalPriceVnd * 80) / 100)) {
      problem(response, 422, "OFFER_DISCOUNT_TOO_SMALL");
    } else if (Date.parse(body.windowEnd) <= Date.now()) {
      problem(response, 422, "OFFER_WINDOW_INVALID");
    } else {
      const posted = postsFor(seller);
      const now = new Date().toISOString();
      const offer = {
        ...body,
        id: `of-new-${posted.length + 1}-${seller.id}`,
        sellerId: seller.id,
        status: "on_sale",
        kindLabel: body.kindLabel ?? "",
        description: body.description ?? "",
        unit: body.unit || "suất",
        unitsLeft: body.units,
        discountPercent: Math.floor(
          ((body.originalPriceVnd - body.priceVnd) * 100) / body.originalPriceVnd,
        ),
        perOrderMax: body.maxPerOrder ?? FIRST_LIMITS.offer.defaultMaxPerOrder,
        photo: {
          id: body.photoId,
          largePath: `/photos/${body.photoId}/1600.jpg`,
          smallPath: `/photos/${body.photoId}/400.jpg`,
        },
        photos: photosBody(body.photoId, body.morePhotoIds),
        collectionPoint: { latitude: 21.0565, longitude: 105.8964, address: seller.address },
        createdAt: now,
        updatedAt: now,
      };
      posted.unshift(offer);
      json(response, 201, offer);
    }
    return true;
  }
  const change = /^\/offers\/([\w-]+)(\/withdraw)?$/.exec(url.pathname);
  if (change) {
    const offer = mine.flatMap((store) => postsFor(store)).find((post) => post.id === change[1]);
    if (!offer) {
      problem(response, 404, "OFFER_NOT_FOUND");
      return true;
    }
    const ordered = offer.units - offer.unitsLeft;
    if (request.method === "POST" && change[2]) {
      if (offer.status === "closed") {
        problem(response, 409, "OFFER_CHANGE_NOT_ALLOWED");
      } else {
        offer.status = "withdrawn";
        offer.withdrawnAt = new Date().toISOString();
        json(response, 200, offer);
      }
      return true;
    }
    if (request.method === "PATCH") {
      const body = await readBody(request);
      // Once units are ordered the price stays; the hours may move, and the orders follow them (SEC-91).
      const price = ["priceVnd", "originalPriceVnd"].some((key) => key in body);
      if (ordered > 0 && price) {
        problem(response, 409, "OFFER_CHANGE_NOT_ALLOWED");
      } else if (body.units !== undefined && body.units < ordered) {
        problem(response, 422, "OFFER_DETAILS_INVALID");
      } else if (
        body.priceVnd !== undefined &&
        body.priceVnd > Math.floor(((body.originalPriceVnd ?? offer.originalPriceVnd) * 80) / 100)
      ) {
        problem(response, 422, "OFFER_DISCOUNT_TOO_SMALL");
      } else {
        Object.assign(offer, body, { updatedAt: new Date().toISOString() });
        if (body.units !== undefined) offer.unitsLeft = body.units - ordered;
        // A cap of 0 takes the post's own away, and the settings' default applies (SEC-158).
        if (body.maxPerOrder === 0) delete offer.maxPerOrder;
        if (body.maxPerOrder !== undefined) {
          offer.perOrderMax = offer.maxPerOrder ?? FIRST_LIMITS.offer.defaultMaxPerOrder;
        }
        if (offer.unitsLeft > 0 && offer.status === "sold_out") offer.status = "on_sale";
        json(response, 200, offer);
      }
      return true;
    }
  }
  if (request.method === "PUT") {
    const id = url.pathname.split("/")[2];
    const seller = mine.find((candidate) => candidate.id === id);
    if (!seller) {
      problem(response, 404, "SELLER_NOT_FOUND");
    } else {
      seller.photoId = (await readBody(request)).photoId;
      // As the API answers: the photo's id and the paths it is served at.
      seller.photo = {
        id: seller.photoId,
        largePath: `/photos/${seller.photoId}/1600.jpg`,
        smallPath: `/photos/${seller.photoId}/400.jpg`,
      };
      json(response, 200, seller);
    }
    return true;
  }
  return false;
}

// Orders (SEC-15, SEC-76), as api/openapi.yaml describes them: placed with a name, a phone number and an
// Idempotency-Key, signed in or not; read and cancelled until the window opens by the account that placed them
// or with the access answered to whoever placed them; rated once collected; listed for the account; marked ready and handed over
// as a seller would. The stub takes no units away, so the home's tests keep their counts.
const orders = [];
const ordersByKey = new Map();
let nextOrder = 10001;
const PHONE = /^0[0-9]{9}$/;
const REVIEW_TAGS = ["fast_pickup", "good_quality", "good_variety", "fair_portions"];

function photoBody(id) {
  return { id, largePath: `/photos/${id}/1600.jpg`, smallPath: `/photos/${id}/400.jpg` };
}

function photosBody(cover, more = []) {
  return [cover, ...more].map(photoBody);
}

function offerById(id) {
  return [...offers, laterOffer].find((offer) => offer.id === id);
}

// An order keeps the status it was given: the stub does not expire one on the clock.
function shown(order) {
  const { owner: _owner, ...rest } = order;
  return {
    ...rest,
    unreadMessages: unreadOf(order.id, "customer"),
    messageCount: countOf(order.id),
  };
}

/** Whether the request comes from whoever placed the order: its account, or its access. */
function placedBy(request, account, order) {
  return (
    (account && order.owner === account.email) || request.headers["order-access"] === order.access
  );
}

async function ordersApi(request, response, url) {
  const offerMatch = /^\/offers\/([\w-]+)$/.exec(url.pathname);
  if (request.method === "GET" && offerMatch) {
    const offer = offerById(offerMatch[1]);
    if (!offer) problem(response, 404, "OFFER_NOT_FOUND");
    else {
      const { seller: _seller, ...body } = offer;
      json(response, 200, body);
    }
    return true;
  }
  // A test opens an order's window now, as time passing would: the samples' windows are in the evening.
  const opening = /^\/__stub\/orders\/([\w-]+)\/open-window$/.exec(url.pathname);
  if (request.method === "POST" && opening) {
    const found = orders.find((each) => each.id === opening[1]);
    if (!found) problem(response, 404, "ORDER_NOT_FOUND");
    else {
      found.windowStart = new Date(Date.now() - 30 * 60_000).toISOString();
      found.windowEnd = new Date(Date.now() + 90 * 60_000).toISOString();
      json(response, 200, shown(found));
    }
    return true;
  }
  // A test turns an order into one of food given away free (SEC-211): its lines at 0 đồng, their worth kept.
  const freeing = /^\/__stub\/orders\/([\w-]+)\/free$/.exec(url.pathname);
  if (request.method === "POST" && freeing) {
    const found = orders.find((each) => each.id === freeing[1]);
    if (!found) problem(response, 404, "ORDER_NOT_FOUND");
    else {
      for (const line of found.lines) line.priceVnd = 0;
      found.totalVnd = 0;
      json(response, 200, shown(found));
    }
    return true;
  }
  if (!url.pathname.startsWith("/orders")) return false;
  const account = accounts.get(tokenOf(request));

  if (request.method === "POST" && url.pathname === "/orders") {
    const { lines, name, phone, checkoutId } = await readBody(request);
    const contact = {
      name: typeof name === "string" ? name.trim() : "",
      phone: typeof phone === "string" ? phone.replace(/[\s.-]/g, "").replace(/^\+84/, "0") : "",
    };
    if (!contact.name || contact.name.length > 50 || !PHONE.test(contact.phone)) {
      problem(response, 400, "ORDER_CONTACT_INVALID");
      return true;
    }
    const key = `${account?.email ?? contact.phone} ${request.headers["idempotency-key"] ?? ""}`;
    const earlier = ordersByKey.get(key);
    if (earlier) {
      json(response, 201, shown(earlier));
      return true;
    }
    const wanted = (Array.isArray(lines) ? lines : []).map((line) => ({
      ...line,
      offer: offerById(line.offerId),
    }));
    if (wanted.length === 0 || wanted.some(({ offer }) => !offer || offer.status !== "on_sale")) {
      problem(response, 409, "ORDER_OFFER_UNAVAILABLE");
      return true;
    }
    if (wanted.some(({ units, offer }) => units > offer.unitsLeft)) {
      problem(response, 409, "ORDER_OFFER_SOLD_OUT");
      return true;
    }
    if (wanted.some(({ units, offer }) => units > (offer.perOrderMax ?? 999))) {
      problem(response, 409, "ORDER_OVER_DISH_LIMIT");
      return true;
    }
    // The stub's number that holds two orders still to collect at every store (SEC-158).
    if (contact.phone === HOLDING_PHONE) {
      problem(response, 409, "ORDER_PHONE_HOLDS_ORDERS");
      return true;
    }
    const { offer } = wanted[0];
    const number = nextOrder++;
    const order = {
      id: randomUUID(),
      number: `SB-${number}`,
      owner: account?.email,
      checkoutId: typeof checkoutId === "string" && checkoutId ? checkoutId : randomUUID(),
      access: randomUUID().replaceAll("-", ""),
      customerName: contact.name,
      customerPhone: contact.phone,
      status: "confirmed",
      seller: {
        id: offer.seller.id,
        name: offer.seller.name,
        address: offer.seller.address,
        latitude: 21.0565,
        longitude: 105.8964,
      },
      lines: wanted.map(({ units, offer: each }) => ({
        offerId: each.id,
        name: each.name,
        unit: each.unit,
        priceVnd: each.priceVnd,
        originalPriceVnd: each.originalPriceVnd,
        units,
        photo: each.photo,
      })),
      totalVnd: wanted.reduce((sum, { units, offer: each }) => sum + each.priceVnd * units, 0),
      discountVnd: 0,
      get payVnd() {
        return this.totalVnd - this.discountVnd;
      },
      windowStart: offer.windowStart,
      windowEnd: offer.windowEnd,
      createdAt: new Date().toISOString(),
    };
    orders.unshift(order);
    ordersByKey.set(key, order);
    json(response, 201, shown(order));
    return true;
  }
  if (request.method === "GET" && url.pathname === "/orders") {
    if (!account) {
      problem(response, 401, "PLATFORM_AUTHENTICATION_REQUIRED");
      return true;
    }
    const state = url.searchParams.get("state");
    const checkout = url.searchParams.get("checkout");
    const all = orders
      .filter(
        (order) => order.owner === account.email && (!checkout || order.checkoutId === checkout),
      )
      .map(shown);
    const open = (order) => order.status === "confirmed" || order.status === "ready";
    json(response, 200, {
      orders: all.filter((order) => !state || (state === "open" ? open(order) : !open(order))),
    });
    return true;
  }
  // The seller's side, so a test can bring an order to ready and collected; the stub does not check who is staff.
  const staffMatch = /^\/orders\/([\w-]+)\/(ready|hand-over)$/.exec(url.pathname);
  if (request.method === "POST" && staffMatch) {
    const handled = orders.find((found) => found.id === staffMatch[1]);
    if (!handled) {
      problem(response, 404, "ORDER_NOT_FOUND");
      return true;
    }
    if (staffMatch[2] === "ready") {
      handled.status = "ready";
      handled.readyAt = new Date().toISOString();
    } else if (handled.status !== "collected") {
      handled.status = "collected";
      handled.collectedAt = new Date().toISOString();
      handled.collectedBy = "seller";
    }
    json(response, 200, shown(handled));
    return true;
  }
  const orderMatch = /^\/orders\/([\w-]+)(\/cancel|\/collect|\/review|\/problem)?$/.exec(
    url.pathname,
  );
  const order = orderMatch
    ? orders.find((found) => found.id === orderMatch[1] && placedBy(request, account, found))
    : undefined;
  if (orderMatch && !order) {
    problem(response, 404, "ORDER_NOT_FOUND");
    return true;
  }
  if (request.method === "GET" && orderMatch && !orderMatch[2]) {
    json(response, 200, shown(order));
    return true;
  }
  // The customer's "Đã nhận món": within the window, while the order is open; one collected already is answered
  // as it is, as the server does. Once the window has ended the server reads the order expired, so it is refused.
  if (request.method === "POST" && orderMatch?.[2] === "/collect") {
    if (order.status !== "collected") {
      if (
        (order.status !== "confirmed" && order.status !== "ready") ||
        Date.parse(order.windowEnd) <= Date.now()
      ) {
        problem(response, 409, "ORDER_TRANSITION_NOT_ALLOWED");
        return true;
      }
      if (Date.now() < Date.parse(order.windowStart)) {
        problem(response, 409, "ORDER_OUTSIDE_WINDOW");
        return true;
      }
      order.status = "collected";
      order.collectedAt = new Date().toISOString();
      order.collectedBy = "customer";
    }
    json(response, 200, shown(order));
    return true;
  }
  if (request.method === "POST" && orderMatch?.[2] === "/review") {
    const { stars, tags, comment } = await readBody(request);
    if (
      !Number.isInteger(stars) ||
      stars < 1 ||
      stars > 5 ||
      !Array.isArray(tags) ||
      !tags.every((tag, at) => REVIEW_TAGS.includes(tag) && tags.indexOf(tag) === at) ||
      (comment !== undefined && (typeof comment !== "string" || comment.length > 500))
    ) {
      problem(response, 400, "ORDER_REVIEW_INVALID");
    } else if (order.status !== "collected") {
      problem(response, 409, "ORDER_NOT_COLLECTED");
    } else if (order.review) {
      problem(response, 409, "ORDER_ALREADY_REVIEWED");
    } else {
      order.review = { stars, tags, createdAt: new Date().toISOString() };
      if (comment?.trim()) order.review.comment = comment.trim();
      json(response, 200, shown(order));
    }
    return true;
  }
  if (request.method === "POST" && orderMatch?.[2] === "/problem") {
    const { kind, note } = await readBody(request);
    const status = shown(order).status;
    if (!PROBLEM_KINDS.includes(kind) || (note !== undefined && String(note).trim().length > 500)) {
      problem(response, 400, "ORDER_PROBLEM_INVALID");
    } else if (status !== "collected" && status !== "expired") {
      problem(response, 409, "ORDER_PROBLEM_NOT_ALLOWED");
    } else if (order.problem) {
      problem(response, 409, "ORDER_PROBLEM_ALREADY_REPORTED");
    } else {
      order.problem = { kind, reportedAt: new Date().toISOString() };
      if (String(note ?? "").trim()) order.problem.note = String(note).trim();
      json(response, 200, shown(order));
    }
    return true;
  }
  if (request.method === "POST" && orderMatch?.[2]) {
    const status = shown(order).status;
    // Until the seller marks it ready (SEC-121).
    if (status !== "confirmed") {
      problem(response, 409, "ORDER_CANCEL_TOO_LATE");
      return true;
    }
    const { reason } = await readBody(request);
    order.status = "cancelled";
    order.cancelledAt = new Date().toISOString();
    if (typeof reason === "string" && reason) order.cancelReason = reason;
    json(response, 200, shown(order));
    return true;
  }
  return false;
}

const server = createServer((request, response) =>
  requestLanguage.run(languageOf(request.headers["accept-language"]), () =>
    answer(request, response),
  ),
);

// The admin's pages (SEC-75): the admins, and the log of what they did, as api/openapi.yaml describes it.
// The log is made up from the stores above: a week of approvals, blocks and setting changes by two admins,
// the latest first, filtered and paged as the server does.
const stubAdmins = [
  { id: "ac-admin-minh", email: "minh.admin@example.com", displayName: "", role: "admin" },
  { id: "ac-admin-thu", email: "thu.admin@example.com", displayName: "", role: "admin" },
];

function auditLog() {
  const stores = Object.values(sellers);
  const events = [];
  const start = Date.parse("2026-10-20T21:30:00+07:00");
  for (let i = 0; i < 30; i++) {
    const store = stores[i % stores.length];
    const admin = stubAdmins[i % 2];
    const occurredAt = new Date(start - i * 5 * 60 * 60 * 1000).toISOString();
    const base = {
      id: `ev-${String(i).padStart(2, "0")}`,
      occurredAt,
      actorId: admin.id,
      actorLabel: admin.email,
    };
    if (i === 1) {
      events.push({
        ...base,
        action: "offer_settings.change",
        resourceType: "offer_settings",
        resourceId: "current",
        details: { changes: [{ field: "minDiscountPercent", from: "20", to: "30" }] },
      });
    } else if (i === 4) {
      events.push({
        ...base,
        action: "email_settings.change",
        resourceType: "email_settings",
        resourceId: "current",
        details: {
          provider: "smtp",
          changes: [
            { field: "senderName", from: "Second Bite", to: "Second Bite Tasco" },
            { field: "smtpPassword" },
          ],
        },
      });
    } else if (i === 7) {
      events.push({
        ...base,
        actorId: undefined,
        actorLabel: undefined,
        action: "admin.grant",
        resourceType: "account",
        resourceId: "ac-admin-thu",
        resourceLabel: "thu.admin@example.com",
        details: { source: "command_line" },
      });
    } else {
      const [action, details] =
        i % 3 === 0
          ? ["seller.block", { reason: "Bán đồ quá hạn nhiều lần, khách đã báo" }]
          : i % 3 === 1
            ? ["seller.unblock", {}]
            : ["seller.approve", {}];
      events.push({
        ...base,
        action,
        resourceType: "seller",
        resourceId: store.id,
        resourceLabel: store.name,
        details,
      });
    }
  }
  return events;
}

// The accounts admins look up (SEC-75 › accounts): customers who signed in by code or Google, or never did;
// two of them belong to a store. The admins are kept per signed-in admin, starting with that admin and the
// two of the log, so a grant or a revoke in one test leaves the others alone.
const stubCustomers = [
  [
    "ac-bao",
    "bao@example.com",
    "Quốc Bảo",
    "2026-09-28T03:00:00Z",
    "2026-10-20T14:40:00Z",
    "google",
  ],
  ["ac-ha", "ha@example.com", "Thu Hà", "2026-09-30T03:00:00Z", "2026-10-21T00:55:00Z", "code"],
  [
    "ac-khang",
    "khang@example.com",
    "Đức Khang",
    "2026-09-25T03:00:00Z",
    "2026-10-18T09:00:00Z",
    "google",
  ],
  [
    "ac-ngoc",
    "ngoc@example.com",
    "Lan Ngọc",
    "2026-10-08T03:00:00Z",
    "2026-10-15T12:00:00Z",
    "code",
  ],
  [
    "ac-nam",
    "nam@example.com",
    "Hoàng Nam",
    "2026-09-29T03:00:00Z",
    "2026-10-20T23:30:00Z",
    "code",
  ],
  [
    "ac-trang",
    "trang@example.com",
    "Mai Trang",
    "2026-10-12T03:00:00Z",
    "2026-10-19T08:00:00Z",
    "google",
  ],
  [
    "ac-phong",
    "phong@example.com",
    "Tuấn Phong",
    "2026-10-01T03:00:00Z",
    "2026-10-20T11:05:00Z",
    "code",
  ],
  ["ac-linh", "linh@example.com", "", "2026-10-19T03:00:00Z", undefined, undefined],
].map(([id, email, displayName, createdAt, lastSignedInAt, lastSignInMethod]) => ({
  id,
  email,
  displayName,
  role: "customer",
  createdAt,
  lastSignedInAt,
  lastSignInMethod,
}));

const stubMemberships = [
  {
    accountId: "ac-bao",
    role: "owner",
    sellerId: "se-la-paris",
    sellerName: "La Paris",
    sellerStatus: "active",
  },
  {
    accountId: "ac-ha",
    role: "staff",
    sellerId: "se-la-paris",
    sellerName: "La Paris",
    sellerStatus: "active",
  },
];

const adminsBy = new Map();

function adminsOf(account) {
  if (!adminsBy.has(account.email)) {
    adminsBy.set(account.email, [
      {
        ...account,
        createdAt: "2026-10-01T03:00:00Z",
        lastSignedInAt: new Date().toISOString(),
        lastSignInMethod: "code",
      },
      ...stubAdmins.map((admin) => ({ ...admin, createdAt: "2026-09-20T03:00:00Z" })),
    ]);
  }
  return adminsBy.get(account.email);
}

/** The accounts as the signed-in admin sees them: a customer it made an admin is listed as an admin. */
function directoryOf(account) {
  const admins = adminsOf(account);
  const ids = new Set(admins.map((admin) => admin.id));
  return [...stubCustomers.filter((customer) => !ids.has(customer.id)), ...admins];
}

function accountsPage(account, url) {
  const role = url.searchParams.get("role");
  const q = fold(url.searchParams.get("q") ?? "");
  const sort = url.searchParams.get("sort") ?? "";
  const page = Number(url.searchParams.get("page") ?? 1);
  const size = Number(url.searchParams.get("size") ?? 25);
  const found = directoryOf(account).filter(
    (a) => !q || fold(`${a.email} ${a.displayName}`).includes(q),
  );
  const matching = found.filter((a) => !role || a.role === role);
  const column = sort.replace(/^-/, "");
  const key = (a) =>
    column === "name"
      ? fold(a.displayName || a.email)
      : column === "signedIn"
        ? (a.lastSignedInAt ?? "")
        : a.createdAt;
  matching.sort((a, b) => {
    // Those never signed in come last either way, as the server orders them.
    if (column === "signedIn" && !a.lastSignedInAt !== !b.lastSignedInAt) {
      return a.lastSignedInAt ? -1 : 1;
    }
    const order = key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
    return sort === "" || sort.startsWith("-") ? -order : order;
  });
  return {
    items: matching.slice((page - 1) * size, page * size),
    page,
    pageSize: size,
    total: matching.length,
    counts: {
      customer: found.filter((a) => a.role === "customer").length,
      admin: found.filter((a) => a.role === "admin").length,
    },
  };
}

/** What Quốc Bảo ordered, made from the offers above; the others never ordered. */
function historyOf(accountId) {
  if (accountId !== "ac-bao") return { placed: 0, collected: 0, missed: 0, recent: [] };
  const outcomes = [
    ["confirmed", undefined],
    ["collected", undefined],
    ["refused", "no_show"],
    ["collected", undefined],
    ["cancelled", undefined],
  ];
  const recent = outcomes.map(([status, refuseReason], i) => {
    const offer = offers[i % offers.length];
    const units = i === 0 ? 2 : 1;
    return {
      id: `or-bao-${i}`,
      number: `SB-${10100 + i}`,
      status,
      refuseReason,
      seller: {
        id: offer.seller.id,
        name: offer.seller.name,
        address: offer.seller.address,
        latitude: 21.0565,
        longitude: 105.8964,
      },
      lines: [
        {
          offerId: offer.id,
          name: offer.name,
          unit: offer.unit,
          priceVnd: offer.priceVnd,
          originalPriceVnd: offer.originalPriceVnd,
          units,
          photo: offer.photo,
        },
      ],
      totalVnd: offer.priceVnd * units,
      discountVnd: 0,
      get payVnd() {
        return this.totalVnd - this.discountVnd;
      },
      windowStart: offer.windowStart,
      windowEnd: offer.windowEnd,
      createdAt: new Date(Date.parse("2026-10-20T10:00:00Z") - i * 86_400_000).toISOString(),
      checkoutId: `co-bao-${i}`,
      customerName: "Quốc Bảo",
      customerPhone: "0900000000",
    };
  });
  return { placed: 12, collected: 10, missed: 2, recent };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The stores as admins list them (SEC-62, Figma AD-Q1): the shops above with their logos, then more without a
// photo, mostly active, with one pending, one rejected and two blocked. Each admin gets a copy of their own,
// so tests side by side can block and unblock without meeting.
const adminStoreNames = [
  ["Tiệm bánh Pháp", "Tầng 1, Tasco Mall, Việt Hưng"],
  ["Cơm nhà Hạnh", "Tầng 3, khu ẩm thực, Tasco Mall"],
  ["Trà sữa Mây", "Tầng 1, Tasco Mall, Việt Hưng"],
  ["Bún chả Phố Hàng", "Tầng 3, khu ẩm thực, Tasco Mall"],
  ["Xôi xéo Bà Tư", "Tầng B1, Tasco Mall"],
  ["Phở bò Gánh", "Tầng 3, khu ẩm thực, Tasco Mall"],
  ["Bánh mì Hội An", "Tầng 1, Tasco Mall, Việt Hưng"],
  ["Nước ép Xanh", "Tầng 2, Tasco Mall"],
  ["Cơm tấm Sài Gòn", "Tầng 3, khu ẩm thực, Tasco Mall"],
  ["Rau củ sạch Việt Hưng", "Tầng B1, Tasco Mall"],
  ["Bánh cuốn Thanh Trì", "Tầng 3, khu ẩm thực, Tasco Mall"],
  ["Chè Thái Hà", "Tầng 2, Tasco Mall"],
  ["Gà nướng Ò Ó O", "Tầng 3, khu ẩm thực, Tasco Mall"],
  ["Bánh bao Thọ Phát", "Tầng 1, Tasco Mall, Việt Hưng"],
  ["Sữa chua Hạ Long", "Tầng 2, Tasco Mall"],
  ["Mì vằn thắn Hồng Kông", "Tầng 3, khu ẩm thực, Tasco Mall"],
  ["Bánh ngọt Hà Thành", "Tầng 1, Tasco Mall, Việt Hưng"],
  ["Lẩu nấm Ashima", "Tầng 3, khu ẩm thực, Tasco Mall"],
  ["Sushi Kei", "Tầng 3, khu ẩm thực, Tasco Mall"],
  ["Cà phê Cộng", "Tầng 1, Tasco Mall, Việt Hưng"],
];

function adminStoresSeed() {
  const start = Date.parse("2026-10-20T20:00:00+07:00");
  const shops = Object.values(sellers).map((s) => [s.name, `${s.address}, Tasco Mall`, s.photo.id]);
  return [...shops, ...adminStoreNames].map(([name, address, photoId], i) => {
    const changed = new Date(start - i * 9 * 60 * 60 * 1000).toISOString();
    const status =
      i === 3 ? "pending" : i === 5 ? "rejected" : i === 8 || i === 12 ? "blocked" : "active";
    return {
      id: `se-admin-${String(i).padStart(2, "0")}`,
      name,
      address,
      latitude: 21.0565,
      longitude: 105.8964,
      phone: `0900000${String(101 + i)}`,
      status,
      ...(status === "blocked" || status === "rejected"
        ? {
            statusReason: "Bán bánh đã quá hạn sử dụng cho khách ngày 19/10/2026.",
            statusChangedAt: changed,
          }
        : {}),
      createdAt: new Date(Date.parse(changed) - 3 * 24 * 60 * 60 * 1000).toISOString(),
      updatedAt: changed,
      ...(photoId ? { photoId } : {}),
      ownerEmail: `chu.quan${i}@example.com`,
    };
  });
}

const adminStores = new Map();

function adminStoresOf(account) {
  if (!adminStores.has(account.email)) adminStores.set(account.email, adminStoresSeed());
  return adminStores.get(account.email);
}

const storeStatuses = ["pending", "active", "rejected", "blocked", "deleted"];

/**
 * How long a store deleted here waits for its orders before it is deleted: the server waits until none is left to
 * finish (order.finish_seller_deletions), which the stub, holding no orders of these stores, plays as a minute.
 */
const DELETION_WAIT_MS = 60 * 1000;

/** Deletes the stores whose wait is over, as the server's job does each minute. */
function finishDeletions(stores) {
  for (const store of stores) {
    if (
      store.deletionRequestedAt &&
      Date.now() - Date.parse(store.deletionRequestedAt) >= DELETION_WAIT_MS
    ) {
      store.status = "deleted";
      store.statusChangedAt = new Date().toISOString();
      store.updatedAt = store.statusChangedAt;
      delete store.deletionRequestedAt;
    }
  }
}

/** GET /admin/sellers, filtered, sorted and paged as server/internal/seller/queries.sql does. */
function listAdminStores(response, url, stores) {
  finishDeletions(stores);
  const statuses = url.searchParams
    .getAll("status")
    .flatMap((s) => s.split(","))
    .filter(Boolean);
  const q = fold(url.searchParams.get("q") ?? "");
  const sort = url.searchParams.get("sort");
  const page = Number(url.searchParams.get("page") ?? 1);
  const size = Number(url.searchParams.get("size") ?? 25);
  const since = url.searchParams.get("changedSince");
  const until = url.searchParams.get("changedUntil");
  if (
    (since && until && Date.parse(since) >= Date.parse(until)) ||
    statuses.some((s) => !storeStatuses.includes(s)) ||
    q.length > 100 ||
    !(page >= 1) ||
    !(size >= 1 && size <= 100) ||
    (sort && !/^-?(name|address|changed)$/.test(sort))
  ) {
    problem(response, 400, "SELLER_LIST_INVALID");
    return;
  }
  const found = stores.filter(
    (s) =>
      (!q || fold(`${s.name} ${s.address} ${s.phone}`).includes(q)) &&
      (!since || Date.parse(s.updatedAt) >= Date.parse(since)) &&
      (!until || Date.parse(s.updatedAt) < Date.parse(until)),
  );
  const counts = Object.fromEntries(
    storeStatuses.map((status) => [status, found.filter((s) => s.status === status).length]),
  );
  // Asking no status lists every store but the deleted ones.
  const listed = found.filter((s) =>
    statuses.length === 0 ? s.status !== "deleted" : statuses.includes(s.status),
  );
  const key = { name: (s) => s.name, address: (s) => s.address, changed: (s) => s.updatedAt };
  if (sort) {
    const by = key[sort.replace("-", "")];
    const way = sort.startsWith("-") ? -1 : 1;
    listed.sort((a, b) => way * by(a).localeCompare(by(b), "vi"));
  } else {
    // Pending first, the oldest first, as a queue; then the latest change first.
    listed.sort((a, b) =>
      a.status === "pending" && b.status === "pending"
        ? a.createdAt.localeCompare(b.createdAt)
        : (b.status === "pending") - (a.status === "pending") ||
          b.updatedAt.localeCompare(a.updatedAt),
    );
  }
  json(response, 200, {
    items: listed.slice((page - 1) * size, page * size),
    page,
    pageSize: size,
    total: listed.length,
    counts,
    days: storeDays(stores),
  });
}

/** 14 made-up days of counts for the cards' lines, the last today's as the stores stand. */
function storeDays(stores) {
  const now = Object.fromEntries(
    storeStatuses.map((status) => [status, stores.filter((s) => s.status === status).length]),
  );
  return Array.from({ length: 14 }, (_, i) => {
    const back = 13 - i;
    const day = new Date(Date.now() + 7 * 60 * 60 * 1000 - back * 24 * 60 * 60 * 1000);
    return {
      day: day.toISOString().slice(0, 10),
      pending: now.pending + (back > 10 ? 2 : back > 7 ? 1 : 0),
      active: Math.max(0, now.active - Math.floor(back / 2)),
      rejected: now.rejected,
      blocked: back > 8 ? Math.max(0, now.blocked - 1) : now.blocked,
      deleted: now.deleted,
    };
  });
}

const offerStatuses = ["on_sale", "sold_out", "closed", "withdrawn"];

/**
 * GET /admin/offers (SEC-134), filtered and paged as server/internal/offer/queries.sql does: the posts of the
 * stores without a logo, a post of each status each, posted a minute apart, the newest first.
 */
function listAdminOffers(response, url, stores) {
  const status = url.searchParams.get("status");
  const q = fold(url.searchParams.get("q") ?? "");
  const sellerId = url.searchParams.get("sellerId");
  const page = Number(url.searchParams.get("page") ?? 1);
  const size = Number(url.searchParams.get("size") ?? 25);
  const since = url.searchParams.get("postedSince");
  const until = url.searchParams.get("postedUntil");
  if (
    (since && until && Date.parse(since) >= Date.parse(until)) ||
    (status && !offerStatuses.includes(status)) ||
    q.length > 100 ||
    !(page >= 1) ||
    !(size >= 1 && size <= 100)
  ) {
    problem(response, 400, "OFFER_ADMIN_LIST_INVALID");
    return;
  }
  const start = Date.now();
  const found = stores
    .filter((store) => !store.photoId)
    .flatMap((store, i) =>
      postsOf(store).map((offer, n) => {
        const posted = new Date(start - (i * 4 + n) * 60 * 1000).toISOString();
        return {
          offer: { ...offer, createdAt: posted, updatedAt: posted },
          sellerName: store.name,
        };
      }),
    )
    .filter(
      (item) =>
        (!q || fold(`${item.offer.name} ${item.sellerName}`).includes(q)) &&
        (!sellerId || item.offer.sellerId === sellerId) &&
        (!since || Date.parse(item.offer.createdAt) >= Date.parse(since)) &&
        (!until || Date.parse(item.offer.createdAt) < Date.parse(until)),
    );
  const countOf = (s) => found.filter((item) => item.offer.status === s).length;
  const listed = found.filter((item) => !status || item.offer.status === status);
  json(response, 200, {
    items: listed.slice((page - 1) * size, page * size),
    page,
    pageSize: size,
    total: listed.length,
    counts: {
      onSale: countOf("on_sale"),
      soldOut: countOf("sold_out"),
      closed: countOf("closed"),
      withdrawn: countOf("withdrawn"),
    },
  });
}

const orderStatuses = ["confirmed", "ready", "collected", "cancelled", "refused", "expired"];
const adminCustomers = ["Minh Anh", "Quốc Bảo", "Thu Hà", "Đức Long"];

/**
 * Every store's orders as an admin reads them (SEC-135): twelve orders across the first four stores without a
 * logo, two of each status, numbered down from SB-24831. Those still to collect end 38 minutes from now, the
 * others ended earlier tonight; the first holds three lines, so its "Món" reads "+1 món".
 */
function adminOrdersOf(stores) {
  const now = Date.now();
  const at = (minutes) => new Date(now + minutes * 60 * 1000).toISOString();
  const shops = stores.filter((store) => !store.photoId).slice(0, 4);
  return Array.from({ length: 12 }, (_, i) => {
    const store = shops[i % shops.length];
    const status = orderStatuses[i % orderStatuses.length];
    const open = status === "confirmed" || status === "ready";
    const back = open ? 0 : 60 + i * 10;
    const lines = postsOf(store)
      .slice(0, i === 0 ? 3 : 1 + (i % 2))
      .map((post, n) => ({
        offerId: post.id,
        name: post.name,
        unit: post.unit,
        priceVnd: post.priceVnd,
        originalPriceVnd: post.originalPriceVnd,
        units: n === 0 ? 2 : 1,
        photo: post.photo,
        // SB-24825 is food given away free, still to collect (SEC-211).
        ...(i === 6 ? { priceVnd: 0 } : {}),
      }));
    return {
      id: `or-admin-${String(i).padStart(2, "0")}`,
      number: `SB-${24831 - i}`,
      status,
      seller: {
        id: store.id,
        name: store.name,
        address: store.address,
        latitude: store.latitude,
        longitude: store.longitude,
      },
      lines,
      totalVnd: lines.reduce((sum, l) => sum + l.priceVnd * l.units, 0),
      discountVnd: 0,
      get payVnd() {
        return this.totalVnd - this.discountVnd;
      },
      windowStart: at(-back - 22 - i),
      windowEnd: at(-back + 38 - i),
      createdAt: at(-back - 120 - i),
      ...(status === "ready" || status === "collected" ? { readyAt: at(-back - 10 - i) } : {}),
      ...(status === "collected"
        ? { collectedAt: at(-back - i), collectedBy: i < 6 ? "customer" : "seller" }
        : {}),
      ...(status === "cancelled" ? { cancelledAt: at(-back - 60 - i) } : {}),
      ...(status === "refused" ? { refusedAt: at(-back - i), refuseReason: "no_show" } : {}),
      checkoutId: `co-admin-${i}`,
      customerName: adminCustomers[i % adminCustomers.length],
      customerPhone: `0900000${String(201 + i)}`,
    };
  });
}

// The reviews admins read (SEC-145): six of the stores' collected orders, two of them poor and one hidden.
// Each admin gets a copy of their own, so tests side by side can hide and show without meeting.
const adminReviewsByAccount = new Map();

function adminReviewsOf(account, stores) {
  if (!adminReviewsByAccount.has(account.email)) {
    const shops = stores.filter((store) => !store.photoId).slice(0, 3);
    const seed = [
      [5, "Bánh còn ấm, túi đầy hơn mình nghĩ.", false],
      [4, "Cơm ngon, lấy nhanh.", false],
      [1, "Quán lừa đảo, đồ uống như nước lã.", true],
      [3, "", false],
      [2, "Đến đúng giờ mà phải chờ lâu.", false],
      [5, "Xôi dẻo, hành phi thơm.", false],
    ];
    adminReviewsByAccount.set(
      account.email,
      seed.map(([stars, comment, hidden], i) => {
        const store = shops[i % shops.length];
        const at = new Date(Date.parse("2026-10-21T20:00:00+07:00") - i * 6 * 3600 * 1000);
        return {
          orderId: `or-review-${i}`,
          orderNumber: `SB-${24900 - i}`,
          sellerId: store.id,
          sellerName: store.name,
          customerName: adminCustomers[i % adminCustomers.length],
          stars,
          tags: stars >= 4 ? ["good_quality"] : [],
          ...(comment ? { comment } : {}),
          createdAt: at.toISOString(),
          ...(hidden ? { hiddenAt: at.toISOString() } : {}),
        };
      }),
    );
  }
  return adminReviewsByAccount.get(account.email);
}

/** GET /admin/reviews (SEC-145), filtered as server/internal/order/queries.sql does, the latest first. */
function listAdminReviews(response, url, reviews) {
  const stars = url.searchParams
    .getAll("stars")
    .flatMap((s) => s.split(","))
    .map(Number);
  const visibility = url.searchParams.get("visibility");
  const q = fold(url.searchParams.get("q") ?? "");
  const sellerId = url.searchParams.get("sellerId");
  const page = Number(url.searchParams.get("page") ?? 1);
  const size = Number(url.searchParams.get("size") ?? 25);
  const matching = reviews.filter(
    (r) =>
      (!q ||
        fold(`${r.comment ?? ""} ${r.orderNumber} ${r.customerName} ${r.sellerName}`).includes(
          q,
        )) &&
      (!sellerId || r.sellerId === sellerId),
  );
  const ofStars = (r) => stars.length === 0 || stars.includes(r.stars);
  const ofVisibility = (r) =>
    !visibility || (visibility === "hidden") === (r.hiddenAt !== undefined);
  const listed = matching.filter((r) => ofStars(r) && ofVisibility(r));
  const count = (n) => matching.filter((r) => r.stars === n && ofVisibility(r)).length;
  const shown = visibility === "hidden" ? [] : matching.filter((r) => ofStars(r) && !r.hiddenAt);
  json(response, 200, {
    items: listed.slice((page - 1) * size, page * size),
    page,
    pageSize: size,
    total: listed.length,
    counts: {
      oneStar: count(1),
      twoStars: count(2),
      threeStars: count(3),
      fourStars: count(4),
      fiveStars: count(5),
      hidden: matching.filter((r) => r.hiddenAt && ofStars(r)).length,
    },
    ...(shown.length > 0
      ? { average: shown.reduce((sum, r) => sum + r.stars, 0) / shown.length }
      : {}),
  });
}

/**
 * GET /admin/orders (SEC-135), filtered and paged as server/internal/order/queries.sql does: the statuses, the
 * number with or without SB-, the customer's name or phone or the store's name, a store and the days the
 * window starts; the latest window first.
 */
function listAdminOrders(response, url, stores) {
  const statuses = url.searchParams
    .getAll("status")
    .flatMap((s) => s.split(","))
    .filter(Boolean);
  const q = fold(url.searchParams.get("q") ?? "");
  const sellerId = url.searchParams.get("sellerId");
  const page = Number(url.searchParams.get("page") ?? 1);
  const size = Number(url.searchParams.get("size") ?? 25);
  const since = url.searchParams.get("collectSince");
  const until = url.searchParams.get("collectUntil");
  if (
    (since && until && Date.parse(since) >= Date.parse(until)) ||
    statuses.some((s) => !orderStatuses.includes(s)) ||
    q.length > 100 ||
    !(page >= 1) ||
    !(size >= 1 && size <= 100)
  ) {
    problem(response, 400, "ORDER_ADMIN_LIST_INVALID");
    return;
  }
  const found = adminOrdersOf(stores).filter(
    (order) =>
      (!q ||
        fold(
          `${order.number} ${order.number.slice(3)} ${order.customerName} ${order.customerPhone} ${order.seller.name}`,
        ).includes(q)) &&
      (!sellerId || order.seller.id === sellerId) &&
      (!since || Date.parse(order.windowStart) >= Date.parse(since)) &&
      (!until || Date.parse(order.windowStart) < Date.parse(until)),
  );
  const listed = found
    .filter((order) => statuses.length === 0 || statuses.includes(order.status))
    .sort((a, b) => b.windowStart.localeCompare(a.windowStart) || b.number.localeCompare(a.number));
  json(response, 200, {
    items: listed.slice((page - 1) * size, page * size),
    page,
    pageSize: size,
    total: listed.length,
    counts: Object.fromEntries(
      orderStatuses.map((status) => [status, found.filter((o) => o.status === status).length]),
    ),
  });
}

/** GET /orders/{id} for an admin, of the orders above (SEC-135); every other order goes on. */
function adminOrderReads(request, response, url) {
  const match = /^\/orders\/(or-admin-\d+)$/.exec(url.pathname);
  if (request.method !== "GET" || !match) return false;
  const account = accounts.get(tokenOf(request));
  if (!account || account.role !== "admin") return false;
  const order = adminOrdersOf(adminStoresOf(account)).find((o) => o.id === match[1]);
  if (order) json(response, 200, order);
  else problem(response, 404, "ORDER_NOT_FOUND");
  return true;
}

// A store's people as admins read them, which an owner change rewrites (SEC-162); each admin's stores are their own.
const adminMembers = new WeakMap();

function adminMembersOf(store, ownerEmail) {
  if (!adminMembers.has(store))
    adminMembers.set(store, [
      { accountId: "ac-owner", email: ownerEmail, role: "owner", addedAt: store.createdAt },
      {
        accountId: "ac-staff",
        email: "nhan.vien@example.com",
        role: "staff",
        addedAt: store.createdAt,
      },
    ]);
  return adminMembers.get(store);
}

/** POST /admin/sellers/{id}/owner: the account of the address owns the store, the previous owner stays as staff. */
async function changeAdminOwner(request, response, stores, id) {
  const store = stores.find((s) => s.id === id);
  if (!store) return problem(response, 404, "SELLER_NOT_FOUND");
  const email = String((await readBody(request)).email ?? "")
    .trim()
    .toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    return problem(response, 400, "IDENTITY_EMAIL_INVALID");
  const members = adminMembersOf(store, store.ownerEmail);
  if (store.ownerEmail === email) return problem(response, 409, "SELLER_ALREADY_OWNER");
  for (const member of members) if (member.role === "owner") member.role = "staff";
  const existing = members.find((m) => m.email === email);
  if (existing) existing.role = "owner";
  else
    members.push({
      accountId: accountIdOf(email),
      email,
      role: "owner",
      addedAt: new Date().toISOString(),
    });
  store.ownerEmail = email;
  json(response, 200, { members });
}

/**
 * POST /admin/sellers/{id}/approve | reject | block | delete | restore, each from the statuses it applies to. A
 * deleted store is blocked and waits (deletionRequestedAt); restoring it, then or once deleted, leaves it blocked.
 */
async function changeAdminStore(request, response, stores, id, action) {
  const store = stores.find((s) => s.id === id);
  if (!store) return problem(response, 404, "SELLER_NOT_FOUND");
  finishDeletions(stores);
  if (action === "restore") {
    if (store.status !== "deleted" && !store.deletionRequestedAt)
      return problem(response, 409, "SELLER_STATUS_CHANGE_NOT_ALLOWED");
    store.status = "blocked";
    store.statusChangedAt = new Date().toISOString();
    store.updatedAt = store.statusChangedAt;
    delete store.deletionRequestedAt;
    const { ownerEmail: _owner, ...seller } = store;
    return json(response, 200, seller);
  }
  const from = {
    approve: ["pending", "rejected", "blocked"],
    reject: ["pending"],
    block: ["active"],
    delete: ["pending", "active", "rejected", "blocked"],
  };
  let reason;
  if (action !== "approve") {
    reason = String((await readBody(request)).reason ?? "").trim();
    if (reason.length < 10 || reason.length > 500)
      return problem(response, 400, "SELLER_REASON_INVALID");
  }
  if (!from[action].includes(store.status) || (action === "delete" && store.deletionRequestedAt))
    return problem(response, 409, "SELLER_STATUS_CHANGE_NOT_ALLOWED");
  const now = new Date().toISOString();
  store.status = action === "approve" ? "active" : action === "reject" ? "rejected" : "blocked";
  if (action === "delete") store.deletionRequestedAt = now;
  else delete store.deletionRequestedAt;
  store.statusChangedAt = now;
  store.updatedAt = now;
  if (reason) store.statusReason = reason;
  else delete store.statusReason;
  const { ownerEmail: _owner, ...seller } = store;
  json(response, 200, seller);
}

// What an admin reads of one store (SEC-62, Figma AD-Q3): the store, its people and its posts, as
// GET /sellers/{id}, /members and /offers answer an admin who is not a member.
const adminStorePosts = new Map();

function adminSellerReads(request, response, url) {
  const match = /^\/sellers\/(se-admin-\d+)(\/members|\/offers|\/orders)?$/.exec(url.pathname);
  if (request.method !== "GET" || !match) return false;
  const account = accounts.get(tokenOf(request));
  if (!account || account.role !== "admin") return false;
  const store = adminStoresOf(account).find((s) => s.id === match[1]);
  if (!store) {
    problem(response, 404, "SELLER_NOT_FOUND");
    return true;
  }
  const { ownerEmail, ...seller } = store;
  if (match[2] === "/members") {
    json(response, 200, { members: adminMembersOf(store, ownerEmail) });
  } else if (match[2] === "/orders") {
    // A store's orders of the day (Figma AD-QD6): the six of a store with orders for "Tiệm bánh Pháp", none else.
    json(response, 200, {
      orders:
        store.name === "Tiệm bánh Pháp" ? sellerOrdersFor({ ...seller, name: "Tiệm có đơn" }) : [],
    });
  } else if (match[2] === "/offers") {
    // The shops with a logo have posted nothing, so their page shows the logo as its cover (Figma AD-Q3); the
    // others have a post of each status, the first described and weighed as its panel shows it (AD-QD3).
    if (!adminStorePosts.has(store.id))
      adminStorePosts.set(
        store.id,
        store.photoId
          ? []
          : postsOf(store).map((post, i) =>
              i === 0
                ? {
                    ...post,
                    description: "Bánh mì và croissant nướng trong ngày, còn mềm.",
                    weightGrams: 400,
                  }
                : post,
            ),
      );
    json(response, 200, { offers: adminStorePosts.get(store.id) });
  } else {
    json(response, 200, seller);
  }
  return true;
}

// The admin's report (SEC-80): three stores' numbers on the last day of the range asked, the last seven days up
// to today in Vietnam by default, every other day empty; one store's alone when `sellerId` names it. The stub
// counts no real views or orders: the numbers are fixed, as api/openapi.yaml shapes them.
const reportCountKeys = [
  "views",
  "people",
  "homeViews",
  "qrViews",
  "offers",
  "unitsPosted",
  "held",
  "unitsHeld",
  "collected",
  "unitsCollected",
  "collectedByCustomer",
  "cancelled",
  "refused",
  "expired",
  "collectedVnd",
  "newAccounts",
  "newCustomers",
  "originalVnd",
  "discountVnd",
  "discountOrders",
  "gramsCollected",
  "unitsWeighed",
];

function reportCounts(values = {}) {
  return Object.fromEntries(reportCountKeys.map((key) => [key, values[key] ?? 0]));
}

function addCounts(into, more) {
  for (const key of reportCountKeys) into[key] += more[key];
}

const reportStoreNumbers = [
  {
    views: 42,
    people: 18,
    qrViews: 6,
    offers: 3,
    unitsPosted: 15,
    held: 9,
    unitsHeld: 12,
    collected: 8,
    unitsCollected: 11,
    collectedByCustomer: 3,
    cancelled: 1,
    collectedVnd: 264000,
    originalVnd: 528000,
    discountVnd: 20000,
    discountOrders: 2,
    gramsCollected: 1600,
    unitsWeighed: 8,
  },
  {
    views: 25,
    people: 11,
    qrViews: 2,
    offers: 2,
    unitsPosted: 8,
    held: 4,
    unitsHeld: 4,
    collected: 2,
    unitsCollected: 2,
    expired: 2,
    collectedVnd: 70000,
    originalVnd: 140000,
  },
  { views: 7, people: 4, offers: 1, unitsPosted: 5 },
];

// GET /admin/shift-reports (SEC-209): three orders on every day, at 07:00, 14:00 and 14:30 in Vietnam, cut into the
// shifts asked as the server cuts them; the two stores post 10 portions in the morning and 12 in the afternoon.
const shiftStubOrders = [
  {
    number: 20001,
    store: "La Paris",
    customer: "Nguyễn Văn An",
    phone: "0912345678",
    dishes: "Bánh mì ×2",
    units: 2,
    originalVnd: 40_000,
    at: "07:00",
    status: "collected",
  },
  {
    number: 20002,
    store: "Cô Ba",
    customer: "Trần Thị Bình",
    phone: "0987654321",
    dishes: "Cơm chiên",
    units: 1,
    originalVnd: 55_000,
    at: "14:00",
    status: "collected",
  },
  {
    number: 20003,
    store: "Cô Ba",
    customer: "Lê Văn Cường",
    phone: "0901112223",
    dishes: "Phở bò",
    units: 3,
    originalVnd: 150_000,
    at: "14:30",
    status: "expired",
  },
];

function adminShiftReport(url) {
  const since = url.searchParams.get("since");
  const until = url.searchParams.get("until");
  const asked = url.searchParams.getAll("shift");
  const shifts = (
    asked.length > 0 ? asked : ["06:00-12:00,Ca sáng", "12:00-18:00,Ca chiều", "18:00-24:00,Ca tối"]
  ).map((value) => {
    const comma = value.indexOf(",");
    const [from, to] = value.slice(0, comma).split("-");
    return { name: value.slice(comma + 1), from, until: to };
  });
  const summaryOf = (orders, posted) => ({
    stores: new Set([...orders.map((o) => o.store), ...(posted > 0 ? ["La Paris"] : [])]).size,
    unitsPosted: posted,
    orders: orders.length,
    unitsCollected: orders.filter((o) => o.status === "collected").reduce((n, o) => n + o.units, 0),
    unitsNotCollected: orders
      .filter((o) => o.status === "expired")
      .reduce((n, o) => n + o.units, 0),
    // The stub's orders are all over, and none was cancelled: what they do not hold of the posts is left.
    unitsOpen: 0,
    unitsUnordered: Math.max(0, posted - orders.reduce((n, o) => n + o.units, 0)),
  });
  const days = [];
  for (
    let at = Date.parse(`${since}T00:00:00Z`);
    at <= Date.parse(`${until}T00:00:00Z`);
    at += 86_400_000
  ) {
    const day = new Date(at).toISOString().slice(0, 10);
    const orders = shiftStubOrders.map((o) => ({
      number: o.number,
      store: o.store,
      customer: o.customer,
      phone: o.phone,
      dishes: o.dishes,
      units: o.units,
      originalVnd: o.originalVnd,
      orderedAt: `${day}T${String(Number(o.at.slice(0, 2)) - 1).padStart(2, "0")}:${o.at.slice(3)}:00+07:00`,
      windowStart: `${day}T${o.at}:00+07:00`,
      windowEnd: `${day}T${String(Number(o.at.slice(0, 2)) + 2).padStart(2, "0")}:${o.at.slice(3)}:00+07:00`,
      status: o.status,
      at: o.at,
    }));
    days.push({
      day,
      summary: summaryOf(orders, 22),
      shifts: shifts.map((s) => {
        const held = orders.filter((o) => o.at >= s.from && o.at < s.until);
        const posted =
          s.from <= "07:00" && "07:00" < s.until
            ? 10
            : s.from <= "14:00" && "14:00" < s.until
              ? 12
              : 0;
        return {
          name: s.name,
          from: s.from,
          until: s.until,
          summary: summaryOf(held, posted),
          orders: held.map(({ at: _at, ...order }) => order),
        };
      }),
    });
  }
  const all = days.flatMap((d) => d.summary);
  return {
    since,
    until,
    totals: {
      stores: 2,
      unitsPosted: all.reduce((n, s) => n + s.unitsPosted, 0),
      orders: all.reduce((n, s) => n + s.orders, 0),
      unitsCollected: all.reduce((n, s) => n + s.unitsCollected, 0),
      unitsNotCollected: all.reduce((n, s) => n + s.unitsNotCollected, 0),
      unitsOpen: 0,
      unitsUnordered: all.reduce((n, s) => n + s.unitsUnordered, 0),
    },
    days: days.map(({ day, summary, shifts: blocks }) => ({ day, summary, shifts: blocks })),
  };
}

// GET /admin/reports/analysis (report-products-export): fixed numbers on the stub's first store's dishes, the
// same whatever days or store are asked.
function adminReportAnalysis(url, stores) {
  const report = adminReport(url, stores);
  const store = stores.find((s) => s.status === "active")?.name ?? "";
  return {
    since: report.since,
    until: report.until,
    kinds: [
      { kind: "bakery", posted: 15, collected: 11 },
      { kind: "prepared_food", posted: 8, collected: 2 },
      { kind: "drinks", posted: 5, collected: 0 },
    ],
    discounts: [
      { band: "free", posted: 0, collected: 0 },
      { band: "from70", posted: 5, collected: 0 },
      { band: "from50", posted: 15, collected: 11 },
      { band: "from30", posted: 8, collected: 2 },
      { band: "under30", posted: 0, collected: 0 },
    ],
    slots: [
      { weekday: 1, hour: 18, held: 3, collected: 2 },
      { weekday: 5, hour: 19, held: 6, collected: 5 },
      { weekday: 6, hour: 20, held: 4, collected: 3 },
    ],
    leadTimes: { underHalfHour: 2, underHour: 4, underThreeHours: 5, overThreeHours: 2 },
    sellOut: {
      underHalfHour: 1,
      underHour: 2,
      underTwoHours: 0,
      overTwoHours: 0,
      notSoldOut: 3,
      medianMinutes: 40,
    },
    failures: [
      { key: "expired", count: 2 },
      { key: "cancelled", count: 1 },
    ],
    visits: [
      { key: "1", count: 6 },
      { key: "2", count: 3 },
      { key: "3", count: 1 },
    ],
    topSold: [
      {
        offerId: "11111111-1111-4111-8111-111111111111",
        name: "Bánh mì bơ tỏi",
        sellerName: store,
        unit: "cái",
        posted: 10,
        collected: 9,
      },
    ],
    topLeftover: [
      {
        offerId: "22222222-2222-4222-8222-222222222222",
        name: "Cơm rang dưa bò",
        sellerName: store,
        unit: "suất",
        posted: 8,
        collected: 2,
      },
    ],
    sources: [
      { key: "", count: 60 },
      { key: "qr", count: 8 },
      { key: "facebook", count: 36 },
    ],
    tags: [{ key: "good_quality", count: 4 }],
    problems: [],
  };
}

function vietnamToday() {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function adminReport(url, stores) {
  const until = url.searchParams.get("until") ?? vietnamToday();
  const untilTime = Date.parse(`${until}T00:00:00Z`);
  const since =
    url.searchParams.get("since") ??
    new Date(untilTime - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const sellerId = url.searchParams.get("sellerId");
  const days = [];
  for (let t = Date.parse(`${since}T00:00:00Z`); t <= untilTime; t += 24 * 60 * 60 * 1000)
    days.push({ day: new Date(t).toISOString().slice(0, 10), counts: reportCounts() });
  const shown = stores
    .filter((s) => s.status === "active")
    .slice(0, reportStoreNumbers.length)
    .map((s, i) => {
      const counts = reportCounts(reportStoreNumbers[i]);
      // SEC-200: the stores' numbers fall on one day, a day posted, full with 7 portions or more.
      return {
        sellerId: s.id,
        name: s.name,
        counts,
        daysPosted: counts.offers > 0 ? 1 : 0,
        fullDays: counts.unitsPosted >= 7 ? 1 : 0,
      };
    })
    .filter((s) => !sellerId || s.sellerId === sellerId);
  // The stores' numbers fall on today; a range that ends before it, as the period a report is compared with
  // (SEC-192), has fewer, on its last day and for the whole site.
  const last = days.at(-1);
  const current = until >= vietnamToday();
  if (last && current) {
    for (const store of shown) addCounts(last.counts, store.counts);
    if (!sellerId) last.counts.views += 30;
    if (!sellerId) last.counts.homeViews += 30;
  }
  if (last && !current)
    addCounts(last.counts, reportCounts({ views: 40, people: 21, held: 9, collected: 7 }));
  // New users are the site's, whatever store is chosen.
  if (last)
    addCounts(
      last.counts,
      reportCounts(current ? { newAccounts: 2, newCustomers: 3 } : { newAccounts: 2 }),
    );
  const totals = reportCounts();
  for (const day of days) addCounts(totals, day.counts);
  return {
    since,
    until,
    totals,
    accounts: 23,
    // SEC-200: 4 of 10 customers who collected came back, the site's whatever store is chosen.
    customers: 10,
    returningCustomers: 4,
    days,
    stores: current ? shown : [],
    storeDays: last && current ? shown.map((store) => ({ day: last.day, ...store })) : [],
  };
}

function adminReportCSV(report) {
  const rows = [["Ngày", "Cửa hàng", "Lượt mở trang", "Đơn giữ", "Đơn đã lấy"]];
  for (const row of report.storeDays)
    rows.push([row.day, row.name, row.counts.views, row.counts.held, row.counts.collected]);
  rows.push(["Tổng", "", report.totals.views, report.totals.held, report.totals.collected]);
  return "\uFEFF" + rows.map((row) => row.join(",")).join("\r\n") + "\r\n";
}

/**
 * The buyer-discount increment's promotions, an admin's own as the stores are: one running since 26/10 with two
 * rules, which the list, the form and the payouts read. Status and use are read as server/internal/order does,
 * from the times and whether it is enabled; the use is fixed, the stub placing no discounted order.
 */
const adminPromotions = new Map();

function adminPromotionsOf(account) {
  if (!adminPromotions.has(account.email)) {
    adminPromotions.set(account.email, [
      {
        id: "pr-support",
        name: "Chương trình hỗ trợ Second Bite",
        startsAt: "2026-10-26T00:00:00+07:00",
        endsAt: "2099-11-29T23:59:00+07:00",
        allSellers: true,
        sellerIds: [],
        budgetVnd: 5_000_000,
        perPhonePerDay: 1,
        enabled: true,
        rules: [
          {
            name: "Khách mới giảm 20.000đ",
            conditions: [
              { attribute: "customer", operator: "eq", values: ["new"] },
              { attribute: "subtotal", operator: "gte", values: ["30000"] },
            ],
            reward: { type: "fixed", value: 20_000 },
          },
          {
            name: "Khách cũ giảm 10.000đ",
            conditions: [
              { attribute: "customer", operator: "eq", values: ["returning"] },
              { attribute: "subtotal", operator: "gte", values: ["30000"] },
            ],
            reward: { type: "fixed", value: 10_000 },
          },
        ],
        createdAt: "2026-10-25T09:00:00Z",
        updatedAt: "2026-10-25T09:00:00Z",
        use: { spentVnd: 600_000, heldVnd: 40_000, orders: 42, newCustomers: 30, sellers: 3 },
        payouts: new Map(),
      },
    ]);
  }
  return adminPromotions.get(account.email);
}

function promotionStatusOf(p, now = Date.now()) {
  if (Date.parse(p.endsAt) <= now) return "ended";
  if (!p.enabled) return "paused";
  return Date.parse(p.startsAt) > now ? "scheduled" : "running";
}

function promotionBodyOf(p) {
  const { payouts: _payouts, use, ...rest } = p;
  return {
    ...rest,
    status: promotionStatusOf(p),
    use: { ...use, leftVnd: Math.max(0, p.budgetVnd - use.spentVnd - use.heldVnd) },
  };
}

/** The input's bounds, as server/internal/order/promotion.go checks them. */
function promotionInputValid(input) {
  const name = String(input.name ?? "").trim();
  return (
    name.length >= 1 &&
    name.length <= 80 &&
    Date.parse(input.endsAt) > Date.parse(input.startsAt) &&
    (input.allSellers || (input.sellerIds ?? []).length > 0) &&
    input.budgetVnd >= 1 &&
    input.perPhonePerDay >= 0 &&
    Array.isArray(input.rules) &&
    input.rules.length >= 1 &&
    input.rules.length <= 10
  );
}

async function adminPromotionRoutes(request, response, url, account) {
  const promotions = adminPromotionsOf(account);
  if (request.method === "GET" && url.pathname === "/admin/promotions") {
    const status = url.searchParams.get("status");
    const q = fold(url.searchParams.get("q") ?? "");
    const sellerId = url.searchParams.get("sellerId");
    const page = Number(url.searchParams.get("page") ?? 1);
    const size = Number(url.searchParams.get("size") ?? 25);
    const all = promotions.map(promotionBodyOf);
    const counts = { running: 0, scheduled: 0, paused: 0, ended: 0 };
    for (const p of all) counts[p.status] += 1;
    const shown = all
      .filter((p) => !status || p.status === status)
      .filter((p) => !q || fold(p.name).includes(q))
      .filter((p) => !sellerId || p.allSellers || p.sellerIds.includes(sellerId))
      .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
    json(response, 200, {
      items: shown.slice((page - 1) * size, page * size),
      total: shown.length,
      page,
      pageSize: size,
      counts,
    });
    return true;
  }
  if (request.method === "POST" && url.pathname === "/admin/promotions") {
    const input = await readBody(request);
    if (!promotionInputValid(input)) {
      problem(response, 422, "ORDER_PROMOTION_INVALID");
      return true;
    }
    const now = new Date().toISOString();
    const created = {
      ...input,
      id: `pr-${promotions.length + 1}`,
      createdAt: now,
      updatedAt: now,
      use: { spentVnd: 0, heldVnd: 0, orders: 0, newCustomers: 0, sellers: 0 },
      payouts: new Map(),
    };
    promotions.push(created);
    json(response, 201, promotionBodyOf(created));
    return true;
  }
  const one = /^\/admin\/promotions\/([\w-]+)$/.exec(url.pathname);
  if (one && (request.method === "GET" || request.method === "PUT")) {
    const promotion = promotions.find((p) => p.id === one[1]);
    if (!promotion) {
      problem(response, 404, "ORDER_PROMOTION_NOT_FOUND");
      return true;
    }
    if (request.method === "PUT") {
      const input = await readBody(request);
      if (!promotionInputValid(input)) {
        problem(response, 422, "ORDER_PROMOTION_INVALID");
        return true;
      }
      Object.assign(promotion, input, { updatedAt: new Date().toISOString() });
    }
    json(response, 200, promotionBodyOf(promotion));
    return true;
  }
  // The week's payouts: the seeded promotion owes the first two active stores for any week it ran.
  if (request.method === "GET" && url.pathname === "/admin/promotion-payouts") {
    const week = url.searchParams.get("weekStart") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || new Date(`${week}T00:00:00Z`).getUTCDay() !== 1) {
      problem(response, 422, "ORDER_PAYOUT_WEEK_INVALID");
      return true;
    }
    json(response, 200, { payouts: payoutsOf(account, week, url.searchParams.get("promotionId")) });
    return true;
  }
  const paid = /^\/admin\/promotion-payouts\/([\w-]+)\/(\d{4}-\d{2}-\d{2})\/paid$/.exec(
    url.pathname,
  );
  if (request.method === "POST" && paid) {
    const [, sellerId, week] = paid;
    const owed = payoutsOf(account, week, null).find((p) => p.sellerId === sellerId);
    if (!owed) {
      problem(response, 422, "ORDER_PAYOUT_NOTHING_OWED");
      return true;
    }
    if (owed.paidAt) {
      problem(response, 409, "ORDER_PAYOUT_ALREADY_MARKED");
      return true;
    }
    const marked = { paidAt: new Date().toISOString(), paidVnd: owed.amountVnd };
    promotions[0].payouts.set(`${sellerId}/${week}`, marked);
    json(response, 200, { ...owed, ...marked });
    return true;
  }
  return false;
}

function payoutsOf(account, week, promotionId) {
  const seeded = adminPromotionsOf(account)[0];
  if (promotionId && promotionId !== seeded.id) return [];
  if (Date.parse(`${week}T00:00:00+07:00`) < Date.parse("2026-10-26T00:00:00+07:00")) return [];
  const active = adminStoresOf(account).filter((s) => s.status === "active");
  return active.slice(0, 2).map((store, i) => ({
    sellerId: store.id,
    sellerName: store.name,
    orders: 6 - i * 2,
    newCustomers: 4 - i,
    amountVnd: 100_000 - i * 30_000,
    ...seeded.payouts.get(`${store.id}/${week}`),
  }));
}

async function adminRoutes(request, response, url) {
  if (!url.pathname.startsWith("/admin/")) return false;
  const account = accounts.get(tokenOf(request));
  if (!account) {
    problem(response, 401, "PLATFORM_AUTHENTICATION_REQUIRED");
    return true;
  }
  if (account.role !== "admin") {
    problem(response, 403, "PLATFORM_ADMIN_REQUIRED");
    return true;
  }
  if (await adminPromotionRoutes(request, response, url, account)) return true;
  if (request.method === "GET" && url.pathname === "/admin/sellers") {
    listAdminStores(response, url, adminStoresOf(account));
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/offers") {
    listAdminOffers(response, url, adminStoresOf(account));
    return true;
  }
  // GET /admin/offer-units: fixed numbers for the 80 posts, a quarter of them for one status; posted is left
  // plus collected, held and missed, as the order module counts them.
  if (request.method === "GET" && url.pathname === "/admin/offer-units") {
    json(
      response,
      200,
      url.searchParams.get("status")
        ? {
            posts: 20,
            posted: 150,
            left: 35,
            leftover: 15,
            collected: 95,
            collectedOrders: 70,
            held: 12,
            heldOrders: 10,
            missed: 8,
            missedOrders: 6,
          }
        : {
            posts: 80,
            posted: 600,
            left: 140,
            leftover: 60,
            collected: 380,
            collectedOrders: 290,
            held: 50,
            heldOrders: 40,
            missed: 30,
            missedOrders: 24,
          },
    );
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/orders") {
    listAdminOrders(response, url, adminStoresOf(account));
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/reviews") {
    listAdminReviews(response, url, adminReviewsOf(account, adminStoresOf(account)));
    return true;
  }
  const reviewAction = /^\/admin\/reviews\/([\w-]+)\/(hide|show)$/.exec(url.pathname);
  if (request.method === "POST" && reviewAction) {
    const review = adminReviewsOf(account, adminStoresOf(account)).find(
      (r) => r.orderId === reviewAction[1],
    );
    if (!review) return (problem(response, 404, "ORDER_NOT_REVIEWED"), true);
    const hide = reviewAction[2] === "hide";
    if (hide === (review.hiddenAt !== undefined)) {
      problem(response, 409, hide ? "ORDER_REVIEW_ALREADY_HIDDEN" : "ORDER_REVIEW_NOT_HIDDEN");
      return true;
    }
    if (hide) {
      review.hiddenAt = new Date().toISOString();
      const reason = String((await readBody(request)).reason ?? "").trim();
      if (reason) review.hiddenReason = reason;
    } else {
      delete review.hiddenAt;
      delete review.hiddenReason;
    }
    json(response, 200, review);
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/seller-feedback") {
    const store = url.searchParams.get("sellerId");
    json(response, 200, {
      items: [...storeFeedback, ...seededFeedback].filter((f) => !store || f.sellerId === store),
    });
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/reports") {
    json(response, 200, adminReport(url, adminStoresOf(account)));
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/shift-reports") {
    json(response, 200, adminShiftReport(url));
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/shift-reports/export") {
    response.writeHead(200, {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename=bao-cao-theo-ca-${url.searchParams.get("since")}-den-${url.searchParams.get("until")}.xlsx`,
    });
    // The stub sends no real workbook: only its name and type are checked.
    response.end("PK");
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/reports/analysis") {
    json(response, 200, adminReportAnalysis(url, adminStoresOf(account)));
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/reports/workbook") {
    const report = adminReport(url, adminStoresOf(account));
    response.writeHead(200, {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename=bao-cao-${report.since}-den-${report.until}.xlsx`,
    });
    // The stub sends no real workbook: only its name and type are checked.
    response.end("PK");
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/reports/export") {
    const report = adminReport(url, adminStoresOf(account));
    response.writeHead(200, {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename=bao-cao-${report.since}-den-${report.until}.csv`,
    });
    response.end(adminReportCSV(report));
    return true;
  }
  const ownerChange = /^\/admin\/sellers\/([\w-]+)\/owner$/.exec(url.pathname);
  if (request.method === "POST" && ownerChange) {
    await changeAdminOwner(request, response, adminStoresOf(account), ownerChange[1]);
    return true;
  }
  const storeAction = /^\/admin\/sellers\/([\w-]+)\/(approve|reject|block|delete|restore)$/.exec(
    url.pathname,
  );
  if (request.method === "POST" && storeAction) {
    await changeAdminStore(
      request,
      response,
      adminStoresOf(account),
      storeAction[1],
      storeAction[2],
    );
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/admins") {
    json(response, 200, { admins: adminsOf(account) });
    return true;
  }
  if (request.method === "POST" && url.pathname === "/admin/admins") {
    const email = String((await readBody(request)).email ?? "")
      .trim()
      .toLowerCase();
    if (!EMAIL.test(email)) {
      problem(response, 400, "IDENTITY_EMAIL_INVALID");
      return true;
    }
    const admins = adminsOf(account);
    let granted = admins.find((admin) => admin.email === email);
    const customer = stubCustomers.find((c) => c.email === email);
    if (!granted && customer) {
      granted = { ...customer, role: "admin" };
      admins.push(granted);
    }
    if (!granted) {
      granted = {
        id: `ac-${Buffer.from(email).toString("hex")}`,
        email,
        displayName: "",
        role: "admin",
        createdAt: new Date().toISOString(),
      };
      admins.push(granted);
    }
    json(response, 200, granted);
    return true;
  }
  const revokeMatch = /^\/admin\/admins\/([\w-]+)\/revoke$/.exec(url.pathname);
  if (request.method === "POST" && revokeMatch) {
    const admins = adminsOf(account);
    const at = admins.findIndex((admin) => admin.id === revokeMatch[1]);
    if (revokeMatch[1] === account.id) problem(response, 409, "IDENTITY_ADMIN_SELF");
    else if (at < 0) problem(response, 404, "IDENTITY_ACCOUNT_NOT_FOUND");
    else if (admins.length <= 1) problem(response, 409, "IDENTITY_LAST_ADMIN");
    else {
      const [revoked] = admins.splice(at, 1);
      json(response, 200, { ...revoked, role: "customer" });
    }
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/accounts") {
    json(response, 200, accountsPage(account, url));
    return true;
  }
  const historyMatch = /^\/admin\/accounts\/([\w-]+)\/orders$/.exec(url.pathname);
  if (request.method === "GET" && historyMatch) {
    json(response, 200, historyOf(historyMatch[1]));
    return true;
  }
  const accountMatch = /^\/admin\/accounts\/([\w-]+)$/.exec(url.pathname);
  if (request.method === "GET" && accountMatch) {
    const found = directoryOf(account).find((a) => a.id === accountMatch[1]);
    if (found) json(response, 200, found);
    else problem(response, 404, "IDENTITY_ACCOUNT_NOT_FOUND");
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/memberships") {
    const ids = url.searchParams.getAll("accountId").flatMap((id) => id.split(","));
    json(response, 200, {
      memberships: stubMemberships.filter((m) => ids.includes(m.accountId)),
    });
    return true;
  }
  if (request.method === "GET" && url.pathname === "/admin/audit-events") {
    const actions = url.searchParams.getAll("action").flatMap((a) => a.split(","));
    const actor = url.searchParams.get("actorId");
    const since = url.searchParams.get("since");
    const until = url.searchParams.get("until");
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    const page = Number(url.searchParams.get("page") ?? 1);
    const size = Number(url.searchParams.get("size") ?? 25);
    const matching = auditLog().filter(
      (e) =>
        (actions.length === 0 || actions.includes(e.action)) &&
        (!actor || e.actorId === actor) &&
        (!since || Date.parse(e.occurredAt) >= Date.parse(since)) &&
        (!until || Date.parse(e.occurredAt) < Date.parse(until)) &&
        (!q ||
          (e.actorLabel ?? "").toLowerCase().includes(q) ||
          (e.resourceLabel ?? "").toLowerCase().includes(q) ||
          e.resourceId === q),
    );
    json(response, 200, {
      items: matching.slice((page - 1) * size, page * size),
      page,
      pageSize: size,
      total: matching.length,
    });
    return true;
  }
  return false;
}

// The email settings, one per admin so tests side by side keep apart. An admin whose address names "unset"
// starts with none saved (Figma AD-CS6); the others with SMTP saved (AD-E1). The version is the time saved.
const emailSettings = new Map();

function emailSettingsOf(account) {
  if (!emailSettings.has(account.email)) {
    emailSettings.set(
      account.email,
      account.email.includes("unset")
        ? undefined
        : {
            provider: "smtp",
            senderAddress: "noreply@example.com",
            senderName: "Second Bite",
            smtpHost: "smtp.example.com",
            smtpPort: 587,
            smtpSecurity: "starttls",
            smtpUsername: "mailer@example.com",
            smtpPasswordSet: true,
            brevoApiKeySet: false,
            updatedAt: "2026-10-19T07:20:00.000Z",
          },
    );
  }
  return emailSettings.get(account.email);
}

const etagOf = (settings) => `"${settings.updatedAt}"`;

/** The phone number the stub treats as already holding two orders at every store (SEC-158). */
const HOLDING_PHONE = "0911111158";

/** The offer settings and the order settings, as the server first holds them (SEC-158). */
const FIRST_LIMITS = {
  offer: {
    minDiscountPercent: 20,
    defaultRadiusKm: 5,
    maxRadiusKm: 30,
    windowMinMinutes: 30,
    windowMaxMinutes: 360,
    startsWithinHours: 24,
    defaultMaxPerOrder: 5,
    updatedAt: "2026-11-06T02:15:00Z",
  },
  order: {
    openPerPhonePerSeller: 2,
    missedLimit: 3,
    missedDays: 30,
    updatedAt: "2026-11-06T02:15:00Z",
  },
};

/** Each admin's own copy of them, so tests running side by side never save over each other. */
const orderLimitsBy = new Map();

async function orderLimitRoutes(request, response, url) {
  const which = { "/admin/offer-settings": "offer", "/admin/order-settings": "order" }[
    url.pathname
  ];
  if (!which) return false;
  const account = accounts.get(tokenOf(request));
  if (account?.role !== "admin") return false;
  if (!orderLimitsBy.has(account.email))
    orderLimitsBy.set(account.email, structuredClone(FIRST_LIMITS));
  const orderLimits = orderLimitsBy.get(account.email);
  const current = orderLimits[which];
  if (request.method === "GET") {
    json(response, 200, current, { etag: etagOf(current) });
    return true;
  }
  if (request.method === "PUT") {
    if (request.headers["if-match"] !== etagOf(current)) {
      problem(response, 412, "PLATFORM_CHANGED_SINCE_READ");
      return true;
    }
    const body = await readBody(request);
    orderLimits[which] = { ...current, ...body, updatedAt: new Date().toISOString() };
    json(response, 200, orderLimits[which], { etag: etagOf(orderLimits[which]) });
    return true;
  }
  return false;
}

async function emailSettingsRoutes(request, response, url) {
  if (!url.pathname.startsWith("/admin/email-settings")) return false;
  const account = accounts.get(tokenOf(request));
  if (account?.role !== "admin") return false;
  const current = emailSettingsOf(account);

  if (request.method === "GET" && url.pathname === "/admin/email-settings") {
    if (!current) problem(response, 503, "NOTIFICATION_EMAIL_NOT_CONFIGURED");
    else json(response, 200, current, { etag: etagOf(current) });
    return true;
  }
  if (request.method === "PUT" && url.pathname === "/admin/email-settings") {
    const ifMatch = request.headers["if-match"];
    const ifNoneMatch = request.headers["if-none-match"];
    if (!ifMatch && ifNoneMatch !== "*") {
      problem(response, 400, "PLATFORM_VERSION_REQUIRED");
      return true;
    }
    if (
      (ifMatch && (!current || ifMatch !== etagOf(current))) ||
      (ifNoneMatch === "*" && current)
    ) {
      problem(response, 412, "PLATFORM_CHANGED_SINCE_READ");
      return true;
    }
    const body = await readBody(request);
    const sameServer =
      current &&
      current.smtpHost === (body.smtpHost ?? "") &&
      current.smtpPort === (body.smtpPort ?? 0) &&
      current.smtpSecurity === (body.smtpSecurity ?? "starttls") &&
      current.smtpUsername === (body.smtpUsername ?? "");
    emailSettings.set(account.email, {
      provider: body.provider,
      senderAddress: body.senderAddress,
      senderName: body.senderName,
      smtpHost: body.smtpHost ?? "",
      smtpPort: body.smtpPort ?? 0,
      smtpSecurity: body.smtpSecurity ?? "starttls",
      smtpUsername: body.smtpUsername ?? "",
      smtpPasswordSet: Boolean(body.smtpPassword) || Boolean(sameServer && current.smtpPasswordSet),
      brevoApiKeySet: Boolean(body.brevoApiKey) || Boolean(current?.brevoApiKeySet),
      updatedAt: new Date().toISOString(),
    });
    response.writeHead(204).end();
    return true;
  }
  if (request.method === "POST" && url.pathname === "/admin/email-settings/test") {
    const { to } = await readBody(request);
    if (!current) problem(response, 503, "NOTIFICATION_EMAIL_NOT_CONFIGURED");
    // A mailbox whose address names "refused" stands for a provider that refuses the settings.
    else if ((to ?? "").includes("refused"))
      problem(response, 409, "NOTIFICATION_TEST_EMAIL_REFUSED");
    else response.writeHead(204).end();
    return true;
  }
  return false;
}

// The report keys (#281): each admin's own, so tests running side by side never see each other's. A key is
// shown once, when it is made; the list keeps its first eight characters.
const reportKeysBy = new Map();

async function reportKeyRoutes(request, response, url) {
  if (!url.pathname.startsWith("/admin/report-keys")) return false;
  const account = accounts.get(tokenOf(request));
  if (account?.role !== "admin") return false;
  if (!reportKeysBy.has(account.email)) reportKeysBy.set(account.email, []);
  const keys = reportKeysBy.get(account.email);

  if (request.method === "GET" && url.pathname === "/admin/report-keys") {
    json(response, 200, { items: keys });
    return true;
  }
  if (request.method === "POST" && url.pathname === "/admin/report-keys") {
    const name = String((await readBody(request)).name ?? "").trim();
    if (!name || name.length > 100) {
      problem(response, 400, "IDENTITY_REPORT_KEY_NAME_INVALID");
      return true;
    }
    const key = `sbr_${randomBytes(32).toString("base64url")}`;
    const made = {
      id: randomUUID(),
      name,
      prefix: key.slice(0, 8),
      createdBy: account.email,
      createdAt: new Date().toISOString(),
    };
    keys.unshift(made);
    json(response, 201, { key, reportKey: made }, { "cache-control": "no-store" });
    return true;
  }
  const revoke = /^\/admin\/report-keys\/([\w-]+)\/revoke$/.exec(url.pathname);
  if (request.method === "POST" && revoke) {
    const found = keys.find((k) => k.id === revoke[1]);
    if (!found) problem(response, 404, "IDENTITY_REPORT_KEY_NOT_FOUND");
    else {
      found.revokedAt ??= new Date().toISOString();
      json(response, 200, found);
    }
    return true;
  }
  return false;
}

// Web Push (SEC-25): the server's public key, a P-256 point made for the stub, and the subscriptions browsers
// give, which a test reads back from /__stub/push/subscriptions.
const PUSH_PUBLIC_KEY =
  "BLExYV0XKmuSP7-CRH-tJewYHW4il8DyHpBzyswV18FE2SfsA1r2eurTeMKx9cVFY-pEpdvfMCIJ9-Q1EG2VUAs";
const pushSubscriptions = [];

async function pushRoutes(request, response, url) {
  if (request.method === "GET" && url.pathname === "/push/key") {
    json(response, 200, { publicKey: PUSH_PUBLIC_KEY });
    return true;
  }
  if (request.method === "POST" && url.pathname === "/push/subscriptions") {
    pushSubscriptions.push(await readBody(request));
    response.writeHead(204).end();
    return true;
  }
  if (request.method === "GET" && url.pathname === "/__stub/push/subscriptions") {
    json(response, 200, { subscriptions: pushSubscriptions });
    return true;
  }
  return false;
}

async function answer(request, response) {
  const url = new URL(request.url ?? "/", `http://localhost:${port}`);
  if (url.pathname === "/health") {
    response.writeHead(204).end();
    return;
  }
  // A search for this word stands for a server that fails, for the error screen's test.
  if (url.pathname === "/offers" && url.searchParams.get("q") === "loi-may-chu") {
    problem(response, 500, "PLATFORM_INTERNAL_FAILURE");
    return;
  }
  if (request.method === "GET" && url.pathname === "/offers") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ offers: search(url) }));
    return;
  }
  // GET /offers/{id} answers OfferBody: the offer without its seller or distance.
  const offerMatch = /^\/offers\/([\w-]+)$/.exec(url.pathname);
  if (request.method === "GET" && offerMatch) {
    const found = offers.find((offer) => offer.id === offerMatch[1]);
    if (!found) return problem(response, 404, "OFFER_NOT_FOUND");
    const { seller: _seller, ...offer } = found;
    return json(response, 200, offer);
  }
  // A page on screen (SEC-80): counted by the server, answered alike whatever it is.
  if (request.method === "POST" && url.pathname === "/stats/views") {
    await readBody(request);
    response.writeHead(204).end();
    return;
  }
  // The address at a customer's point (GET /places/at, anyone): beside Tasco Mall a street, elsewhere none.
  if (request.method === "GET" && url.pathname === "/places/at") {
    const near = Math.abs(Number(url.searchParams.get("latitude")) - 21.057) < 0.01;
    return json(response, 200, { address: near ? "Phố Hoa Lâm, Phường Việt Hưng, Hà Nội" : "" });
  }
  // A customer's place (GET /places, anyone): "viet hung" finds the ward beside Tasco Mall and its market,
  // anything else nothing, as Photon finds nothing for words it does not know.
  if (request.method === "GET" && url.pathname === "/places") {
    const words = (url.searchParams.get("q") ?? "").toLowerCase();
    const places = words.includes("viet hung")
      ? [
          {
            address: "Phường Việt Hưng, Long Biên, Hà Nội",
            latitude: 21.0591,
            longitude: 105.8942,
          },
          {
            address: "Chợ Việt Hưng, Đoàn Khuê, Long Biên, Hà Nội",
            latitude: 21.0612,
            longitude: 105.8991,
          },
        ]
      : [];
    return json(response, 200, { places });
  }
  // The promotions running (GET /promotions/running, anyone): none, the stub placing no discounted order.
  if (request.method === "GET" && url.pathname === "/promotions/running") {
    return json(response, 200, { promotions: [] });
  }
  if (await auth(request, response, url)) return;
  if (await chatRoutes(request, response, url)) return;
  if (await pushRoutes(request, response, url)) return;
  if (await favouriteRoutes(request, response, url)) return;
  if (adminSellerReads(request, response, url)) return;
  if (adminOrderReads(request, response, url)) return;
  if (await sellerRoutes(request, response, url)) return;
  if (await emailSettingsRoutes(request, response, url)) return;
  if (await orderLimitRoutes(request, response, url)) return;
  if (await reportKeyRoutes(request, response, url)) return;
  if (await adminRoutes(request, response, url)) return;
  if (await ordersApi(request, response, url)) return;
  const photoMatch = /^\/photos\/([\w-]+)\/(400|1600)\.jpg$/.exec(url.pathname);
  if (request.method === "GET" && photoMatch) {
    const { type, body } = await photo(photoMatch[1]);
    response.writeHead(200, { "content-type": type });
    response.end(body);
    return;
  }
  problem(response, 404, "PLATFORM_ROUTE_NOT_FOUND");
}

server.listen(port, () => console.log(`Stub backend on http://localhost:${port}`));
