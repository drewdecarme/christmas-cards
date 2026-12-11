import type { AddressLike } from "~/lib/address";

/** Street address inputs shared by the confirm page and the admin. */
export function AddressFields({
  defaults
}: {
  defaults?: Partial<AddressLike> | null;
}) {
  return (
    <div className="address-fields">
      <label className="span-2">
        Street address
        <input
          name="line1"
          required
          autoComplete="address-line1"
          defaultValue={defaults?.line1 ?? ""}
        />
      </label>
      <label className="span-2">
        <span>
          Apartment, suite or unit <span className="muted">(optional)</span>
        </span>
        <input
          name="line2"
          autoComplete="address-line2"
          defaultValue={defaults?.line2 ?? ""}
        />
      </label>
      <label>
        City
        <input
          name="city"
          required
          autoComplete="address-level2"
          defaultValue={defaults?.city ?? ""}
        />
      </label>
      <div className="row">
        <label>
          State
          <input
            name="state"
            required
            maxLength={2}
            size={3}
            autoComplete="address-level1"
            defaultValue={defaults?.state ?? ""}
          />
        </label>
        <label>
          ZIP
          <input
            name="zip"
            required
            inputMode="numeric"
            autoComplete="postal-code"
            defaultValue={defaults?.zip ?? ""}
          />
        </label>
      </div>
    </div>
  );
}

/** Hidden copies of an address, to carry a reviewed address into the next submit. */
export function HiddenAddress({ address }: { address: AddressLike }) {
  return (
    <>
      <input type="hidden" name="line1" value={address.line1} />
      <input type="hidden" name="line2" value={address.line2 ?? ""} />
      <input type="hidden" name="city" value={address.city} />
      <input type="hidden" name="state" value={address.state} />
      <input type="hidden" name="zip" value={address.zip} />
    </>
  );
}
