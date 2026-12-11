// Shared (client + server) address helpers.

export type AddressLike = {
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  zip: string;
};

export type FlaggableAddress = AddressLike & {
  homeType: "Home" | "Vacation";
  verification: string | null;
  dpvMatchCode: string | null;
  vacant: boolean;
  noStat: boolean;
};

/** The address we mail to: the current Home address, else the first current one. */
export function mailingAddress<T extends { homeType: string }>(
  current: T[]
): T | undefined {
  return current.find((a) => a.homeType === "Home") ?? current[0];
}

export function formatAddress(a: AddressLike): string[] {
  return [a.line1, a.line2, `${a.city}, ${a.state} ${a.zip}`].filter(
    (l): l is string => Boolean(l)
  );
}

/** Human-readable USPS warnings for an address. */
export function addressFlags(a: FlaggableAddress): string[] {
  const flags: string[] = [];
  if (a.dpvMatchCode === "N" || a.verification === "No Match")
    flags.push("USPS can't find this address");
  if (a.dpvMatchCode === "S") flags.push("Unit number not confirmed");
  if (a.dpvMatchCode === "D") flags.push("Missing unit number");
  if (a.vacant) flags.push("USPS says vacant");
  if (a.noStat) flags.push("USPS says not receiving mail");
  if (a.verification === "Unverified") flags.push("Not verified");
  return flags;
}

export const currentYear = () => new Date().getFullYear();
