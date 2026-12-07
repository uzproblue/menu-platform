import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyLinkPageContact } from "../link-page-contact.ts";
import { emptyLinkPageThemeMedia } from "../link-page-theme-media.ts";
import {
  buildLinksPublicContact,
  buildLinksPublicThemeMedia,
} from "./links-public-export.ts";

describe("buildLinksPublicContact", () => {
  it("returns undefined for an empty contact", () => {
    assert.equal(buildLinksPublicContact(emptyLinkPageContact()), undefined);
    assert.equal(buildLinksPublicContact(null), undefined);
  });

  it("keeps filled fields and drops empty socials", () => {
    const c = emptyLinkPageContact();
    c.address = " Abay 1 ";
    c.socials.instagram = "https://instagram.com/x";
    const out = buildLinksPublicContact(c);
    assert.equal(out?.address, "Abay 1");
    assert.deepEqual(out?.socials, { instagram: "https://instagram.com/x" });
    assert.equal(out?.reservation, undefined);
  });

  it("exposes reservation only when enabled with a phone", () => {
    const c = emptyLinkPageContact();
    c.reservation = {
      enabled: true,
      whatsappPhone: "+7 777 111 51 00",
      messageLang: "ru",
      seatingOptions: [
        { id: "a", title: "Terrace", translations: [{ lang: "ru", title: "Терраса" }] },
        { id: "b", title: "  " },
      ],
    };
    const out = buildLinksPublicContact(c);
    assert.equal(out?.reservation?.whatsappPhone, "77771115100");
    assert.equal(out?.reservation?.messageLang, "RU");
    assert.equal(out?.reservation?.seatingOptions.length, 1);
    assert.equal(out?.reservation?.seatingOptions[0]?.translations[0]?.lang, "RU");

    c.reservation.enabled = false;
    assert.equal(buildLinksPublicContact(c), undefined);
  });

  it("exposes the service fee only when enabled and above zero", () => {
    const c = emptyLinkPageContact();
    c.serviceFee = { enabled: true, percent: 0 };
    assert.equal(buildLinksPublicContact(c), undefined);

    c.serviceFee = { enabled: false, percent: 10 };
    assert.equal(buildLinksPublicContact(c), undefined);

    c.serviceFee = { enabled: true, percent: 10.555 };
    assert.deepEqual(buildLinksPublicContact(c)?.serviceFee, { percent: 10.56 });
  });

  it("exposes offers only when enabled, with an item and a WhatsApp number", () => {
    const c = emptyLinkPageContact();
    c.reservation.whatsappPhone = "+7 777 111 51 00"; // reservation itself stays off
    c.offers = {
      enabled: true,
      banner: {
        title: " Deals ",
        subtitle: "",
        accentColor: "#aa3300",
        imageUrl: "",
        translations: [{ lang: "ru", title: "Акции", subtitle: "" }],
      },
      items: [
        {
          id: "o1",
          title: "2 for 1",
          description: "",
          details: " Full text ",
          images: ["https://cdn.example.com/a.jpg", " "],
          message: "Hi!",
          translations: [{ lang: "ru", title: "2 по цене 1", description: "", details: "Текст" }],
        },
        { id: "o2", title: "  ", description: "", details: "", images: [], message: "", translations: [] },
      ],
    };
    const out = buildLinksPublicContact(c);
    assert.equal(out?.offers?.items[0]?.details, "Full text");
    assert.deepEqual(out?.offers?.items[0]?.images, ["https://cdn.example.com/a.jpg"]);
    assert.equal(out?.offers?.items[0]?.translations[0]?.details, "Текст");
    assert.equal(out?.reservation, undefined);
    assert.equal(out?.offers?.whatsappPhone, "77771115100");
    assert.equal(out?.offers?.banner.title, "Deals");
    assert.equal(out?.offers?.banner.translations[0]?.lang, "RU");
    assert.equal(out?.offers?.items.length, 1);

    c.offers.enabled = false;
    assert.equal(buildLinksPublicContact(c), undefined);
    c.offers.enabled = true;
    c.reservation.whatsappPhone = "";
    assert.equal(buildLinksPublicContact(c), undefined);
    c.reservation.whatsappPhone = "77771115100";
    c.offers.items = [];
    assert.equal(buildLinksPublicContact(c), undefined);
  });

  it("exposes the review url when set", () => {
    const c = emptyLinkPageContact();
    assert.equal(buildLinksPublicContact(c), undefined);
    c.review.url = "  https://guest-menu.loyaltering.online/loc-1/review ";
    assert.deepEqual(buildLinksPublicContact(c)?.review, {
      url: "https://guest-menu.loyaltering.online/loc-1/review",
    });
  });
});

describe("buildLinksPublicThemeMedia", () => {
  it("returns undefined when empty", () => {
    assert.equal(buildLinksPublicThemeMedia(emptyLinkPageThemeMedia(), "https://cdn.example.com"), undefined);
    assert.equal(buildLinksPublicThemeMedia(null, "https://cdn.example.com"), undefined);
  });

  it("expands R2 keys to public URLs", () => {
    const media = emptyLinkPageThemeMedia();
    media.heroImageUrl = "link-pages/media/r1/hero.jpg";
    media.introVideoUrl = "https://cdn.example.com/already-absolute.mp4";
    media.tileImageUrls = [
      "link-pages/media/r1/tile-1.jpg",
      " ",
      "link-pages/media/r1/tile-2.jpg",
    ];
    const out = buildLinksPublicThemeMedia(media, "https://cdn.example.com");
    assert.equal(out?.heroImageUrl, "https://cdn.example.com/link-pages/media/r1/hero.jpg");
    assert.equal(out?.introVideoUrl, "https://cdn.example.com/already-absolute.mp4");
    assert.deepEqual(out?.tileImageUrls, [
      "https://cdn.example.com/link-pages/media/r1/tile-1.jpg",
      "https://cdn.example.com/link-pages/media/r1/tile-2.jpg",
    ]);
    assert.equal(out?.featureImageUrl, undefined);
  });
});
