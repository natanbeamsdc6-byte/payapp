import { describe, it, expect } from "vitest";
import { profileFromHtml, userInfo } from "./paypal.server";

const URL = "https://www.paypal.com/paypalme/VitezNatan";

// A trimmed copy of what PayPal really puts in the page: the profile JSON with
// "/" escaped as \u002F, plus the og:title fallback.
const PROFILE_PAGE = `<html><head>
<meta property="og:title" content="Pay Vitez Natan using PayPal.Me">
<meta property="og:image" content="https://www.paypalobjects.com/webstatic/paypalme/images/social/pplogo384.png">
</head><body><script>{"recipientSlugDetails":{"slugDetails":{"userInfo":{"givenName":"Vitez","familyName":"Natan","displayName":"Vitez Natan","displayAddress":"","profilePhotoUrl":"https:\\u002F\\u002Fpics.paypal.com\\u002F00\\u002Fs\\u002Fabc\\u002Fimage_58.jpg"}}}}</script></body></html>`;

const TITLE_ONLY_PAGE = `<html><head>
<meta property="og:title" content="Pay Some One using PayPal.Me">
</head><body></body></html>`;

const GENERIC_PAGE = `<html><head>
<meta property="og:title" content="PayPal - The safer, faster way to pay">
</head><body></body></html>`;

describe("userInfo", () => {
  it("reads the embedded profile JSON", () => {
    expect(userInfo(PROFILE_PAGE)?.displayName).toBe("Vitez Natan");
  });
  it("returns null when the page has no profile JSON", () => {
    expect(userInfo(GENERIC_PAGE)).toBeNull();
  });
});

describe("profileFromHtml", () => {
  it("returns name, photo and profile url from the embedded profile", () => {
    expect(profileFromHtml(PROFILE_PAGE, "VitezNatan", URL)).toEqual({
      status: "found",
      username: "VitezNatan",
      name: "Vitez Natan",
      photoUrl: "https://pics.paypal.com/00/s/abc/image_58.jpg",
      location: null,
      profileUrl: URL,
    });
  });
  it("falls back to og:title for the name and shows no photo", () => {
    const r = profileFromHtml(TITLE_ONLY_PAGE, "SomeOne", "https://www.paypal.com/paypalme/SomeOne");
    expect(r).toMatchObject({ status: "found", name: "Some One", photoUrl: null });
  });
  it("treats a page with no profile as not found", () => {
    expect(profileFromHtml(GENERIC_PAGE, "zzqqxx91827", "https://www.paypal.com/paypalme/zzqqxx91827")).toEqual({
      status: "not_found",
      username: "zzqqxx91827",
    });
  });
  it("drops a photo url that is not https", () => {
    const page = PROFILE_PAGE.replace("https:\\u002F\\u002Fpics", "http:\\u002F\\u002Fpics");
    const r = profileFromHtml(page, "VitezNatan", URL);
    expect(r).toMatchObject({ status: "found", photoUrl: null });
  });
  it("keeps a location when the profile makes one public", () => {
    const page = PROFILE_PAGE.replace('"displayAddress":""', '"displayAddress":"Budapest, HU"');
    const r = profileFromHtml(page, "VitezNatan", URL);
    expect(r).toMatchObject({ status: "found", location: "Budapest, HU" });
  });
});
