// Sample values for the network and validators pages' preview widgets. Not chain data.
// See ./README.md.

/** R-DIR-6. Where the top tier's validators run. Places and hosts are roles, not real ones. */
export interface PreviewShare {
  name: string;
  validators: number;
}
export const PREVIEW_HOSTING: { countries: readonly PreviewShare[]; providers: readonly PreviewShare[] } = {
  countries: [
    { name: "Country A", validators: 12 },
    { name: "Country B", validators: 7 },
    { name: "Country C", validators: 5 },
    { name: "Country D", validators: 3 },
    { name: "3 others", validators: 3 },
  ],
  providers: [
    { name: "Host A", validators: 9 },
    { name: "Host B", validators: 8 },
    { name: "Host C", validators: 6 },
    { name: "Host D", validators: 4 },
    { name: "2 others", validators: 3 },
  ],
};
