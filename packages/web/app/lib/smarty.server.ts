import type { AddressLike } from "./address";

export type VerifiedAddress = AddressLike & {
  verification: string;
  dpvMatchCode: string | null;
  vacant: boolean;
  noStat: boolean;
};

export type VerifyResult =
  /** USPS knows this exact address. */
  | { status: "verified"; address: VerifiedAddress }
  /** Building found but the apartment/unit is missing or wrong. */
  | { status: "needs_unit"; address: VerifiedAddress; message: string }
  | { status: "no_match"; message: string }
  /** Smarty isn't configured (local dev without keys) or is unreachable. */
  | { status: "unverified"; address: VerifiedAddress; message: string };

type SmartyCandidate = {
  delivery_line_1: string;
  delivery_line_2?: string;
  components: {
    city_name: string;
    state_abbreviation: string;
    zipcode: string;
    plus4_code?: string;
  };
  analysis: {
    dpv_match_code?: string;
    dpv_vacant?: string;
    dpv_no_stat?: string;
  };
};

const clean = (s: string | null | undefined) => (s ?? "").trim();

function asEntered(input: AddressLike): VerifiedAddress {
  return {
    line1: clean(input.line1),
    line2: clean(input.line2) || null,
    city: clean(input.city),
    state: clean(input.state).toUpperCase(),
    zip: clean(input.zip),
    verification: "Unverified",
    dpvMatchCode: null,
    vacant: false,
    noStat: false
  };
}

/** Check an address against USPS data with the Smarty US Street API. */
export async function verifyAddress(
  env: Env,
  input: AddressLike
): Promise<VerifyResult> {
  const { SMARTY_URL: baseUrl } = env;
  const { SMARTY_AUTH_ID: authId, SMARTY_AUTH_TOKEN: authToken } = env;
  if (!baseUrl || !authId || !authToken) {
    return {
      status: "unverified",
      address: asEntered(input),
      message: "Address checking isn't set up, so this was saved as entered."
    };
  }

  let candidates: SmartyCandidate[];
  try {
    candidates = await lookup(baseUrl, authId, authToken, input);
  } catch (error) {
    // One line: an outage is expected now and then, and the stack is always
    // this same call.
    console.error(
      `Smarty lookup failed: ${error instanceof Error ? error.message : String(error)}`
    );
    return {
      status: "unverified",
      address: asEntered(input),
      message: "We couldn't check this address right now."
    };
  }

  const c = candidates[0];
  const dpv = c?.analysis.dpv_match_code ?? "";
  if (!c || !dpv || dpv === "N") {
    return {
      status: "no_match",
      message:
        "We couldn't find that address with the Postal Service. Please double-check it."
    };
  }

  const zip = c.components.plus4_code
    ? `${c.components.zipcode}-${c.components.plus4_code}`
    : c.components.zipcode;
  const address: VerifiedAddress = {
    line1: c.delivery_line_1,
    line2: c.delivery_line_2 || null,
    city: c.components.city_name,
    state: c.components.state_abbreviation,
    zip,
    verification:
      c.analysis.dpv_vacant === "Y" ? "Match-Vacant" : "Match-Mailable",
    dpvMatchCode: dpv,
    vacant: c.analysis.dpv_vacant === "Y",
    noStat: c.analysis.dpv_no_stat === "Y"
  };

  if (dpv === "D") {
    return {
      status: "needs_unit",
      address,
      message:
        "This building has several units. Please add your apartment or unit number."
    };
  }
  if (dpv === "S") {
    return {
      status: "needs_unit",
      address,
      message:
        "We found the building, but not that apartment or unit number. Please check it."
    };
  }
  return { status: "verified", address };
}

/**
 * One US Street API call. `baseUrl` is SMARTY_URL: Smarty itself in
 * production, the e2e package's stand-in server in local tests. The app
 * makes the same request either way.
 */
async function lookup(
  baseUrl: string,
  authId: string,
  authToken: string,
  input: AddressLike
): Promise<SmartyCandidate[]> {
  const url = new URL("/street-address", baseUrl);
  url.search = new URLSearchParams({
    "auth-id": authId,
    "auth-token": authToken,
    street: clean(input.line1),
    secondary: clean(input.line2),
    city: clean(input.city),
    state: clean(input.state),
    zipcode: clean(input.zip),
    candidates: "1",
    match: "enhanced"
  }).toString();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Smarty responded ${res.status}`);
  return res.json();
}
