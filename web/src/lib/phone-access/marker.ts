/**
 * Cookie the phone gateway sets next to a paired phone's (httpOnly) login cookie, so the page can
 * tell it's on a phone and leave out computer-only things. Display only: what a phone may do is
 * decided by the gateway and isPhoneRequest(), never by this.
 */
export const PHONE_MARKER_COOKIE = "shortlisted_on_phone";

export function hasPhoneMarker(cookieHeader: string): boolean {
  return cookieHeader.split(";").some((part) => part.trim() === `${PHONE_MARKER_COOKIE}=1`);
}

/** Browser only: whether the app is open on a paired phone. */
export function isPairedPhoneInBrowser(): boolean {
  return typeof document !== "undefined" && hasPhoneMarker(document.cookie);
}
