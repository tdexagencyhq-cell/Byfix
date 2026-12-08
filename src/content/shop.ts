export const SHOP = {
  name: "BYFIX SDN BHD",
  phone: "011-5894 9041",
  phoneLink: "tel:+601158949041",
  // TODO owner: alamat kedai sebenar (set SHOP_ADDRESS untuk menggantikan).
  address: process.env.SHOP_ADDRESS || "Alamat kedai akan dikemas kini",
} as const;
