import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyLinkPageContact } from "../link-page-contact.ts";
import { buildLinksPublicContact } from "./links-public-export.ts";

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

  it("exposes the review url when set", () => {
    const c = emptyLinkPageContact();
    assert.equal(buildLinksPublicContact(c), undefined);
    c.review.url = "  https://guest-menu.loyaltering.online/loc-1/review ";
    assert.deepEqual(buildLinksPublicContact(c)?.review, {
      url: "https://guest-menu.loyaltering.online/loc-1/review",
    });
  });
});
