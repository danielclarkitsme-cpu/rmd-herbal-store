// Starting data, copied from the current Shopify store (rmdherbal.org.in) on 1 Jan 2027.
// After the first run everything lives in the Cloudflare D1 database and is edited from the admin dashboard.

const CDN = 'https://cdn.shopify.com/s/files/1/0636/0036/1585/files/';
const T = 'rn-image_picker_lib_temp_';
const img = (name) => CDN + name;
const tmp = (id, ext = 'jpg') => img(`${T}${id}.${ext}`);

const SLEEVE_NOTE =
  'Important: this is a reusable silicone sleeve, not a contraceptive. It does not prevent pregnancy and does not protect against sexually transmitted infections. For protection, use a regular latex condom.';

export const SEED_CATEGORIES = [
  { slug: 'silicone-condoms', name: 'Silicone condoms', blurb: 'Reusable silicone sleeves for comfort and sensation' },
  { slug: 'massagers-toys', name: 'Massagers & toys', blurb: 'Personal massagers and pleasure products' },
  { slug: 'rings-more', name: 'Rings & more', blurb: 'Rings and add-ons for men' },
];

const p = (o) => ({
  id: o.handle,
  sku: o.sku,
  handle: o.handle,
  oldHandles: o.oldHandles || [],
  title: o.title,
  category: o.category,
  price: o.price,
  mrp: o.mrp,
  images: o.images,
  description: o.description,
  note: o.note || '',
  badge: o.badge || '',
  optionName: o.optionName || '',
  variants: o.variants || [],
  available: o.available !== false,
  stock: null, // null = not counted. Put a number in admin to count stock.
  featured: o.featured !== false,
  active: true,
  sort: o.sort,
});

export const SEED_PRODUCTS = [
  p({
    sort: 1, handle: 'brown-bt-condom', sku: 'RMD-BT', title: 'Brown BT Condom', category: 'silicone-condoms', price: 449, mrp: 2499,
    badge: 'Best price',
    images: [tmp('c388400d-8afe-4186-8eda-dbfe2d708a8a', 'png'), tmp('7f666112-6309-4f05-a17c-aa0b28987251', 'png'), img('992.jpg'), img('991.jpg')],
    description: 'A reusable, stretchy silicone sleeve made for extra comfort and sensation. Wash with mild soap and warm water before and after every use.',
    note: SLEEVE_NOTE,
  }),
  p({
    sort: 2, handle: 'crystal-condom', sku: 'RMD-CRY', title: 'Crystal Condom', category: 'silicone-condoms', price: 699, mrp: 1499,
    images: [tmp('5c497c69-8cf0-4aad-92e5-b32b12b46cda'), tmp('f673e01f-1153-4da0-b843-7f8585fbebce'), tmp('64736f21-5ed9-40f4-b75f-7609920b71aa', 'png')],
    description: 'A soft, see-through silicone sleeve. Pick the finish you like: Clear, White or Dots. Wash with mild soap and warm water before and after every use.',
    note: SLEEVE_NOTE,
    optionName: 'Style',
    variants: [
      { id: 'clear', title: 'Clear', price: 699, mrp: 1499, available: true },
      { id: 'white', title: 'White', price: 699, mrp: 1499, available: true },
      { id: 'dots', title: 'Dots', price: 699, mrp: 1499, available: true },
    ],
  }),
  p({
    sort: 3, handle: 'dragon-condom', sku: 'RMD-DRG', title: 'Dragon Condom', category: 'silicone-condoms', price: 999, mrp: 3999,
    images: [tmp('04f64305-2b18-4bfb-a7f6-e0ea11984a57'), tmp('f7dc5585-05b8-4388-a2fc-d21d14b2ad08')],
    description: 'A reusable silicone sleeve with a dragon-style design. Wash with mild soap and warm water before and after every use.',
    note: SLEEVE_NOTE,
  }),
  p({
    sort: 4, handle: 'belt-condom', sku: 'RMD-BLT', title: 'Belt Condom', category: 'silicone-condoms', price: 1999, mrp: 4499,
    images: [tmp('a0db5651-388d-4eeb-bacb-298c62bbd345'), tmp('caf1b7a6-53dc-40c1-a6a9-09ce608310d7'), tmp('c14e495b-d49d-42ae-ae83-dc4222aee664'), img('993.jpg')],
    description: 'A belt-style reusable silicone sleeve. Wash with mild soap and warm water before and after every use.',
    note: SLEEVE_NOTE,
  }),
  p({
    sort: 5, handle: 'elephant-condom', sku: 'RMD-ELE', title: 'Elephant Condom', category: 'silicone-condoms', price: 1999, mrp: 4499,
    images: [tmp('ef99253b-b28d-4af4-bf85-1882da6a0957'), tmp('a0db5651-388d-4eeb-bacb-298c62bbd345'), tmp('e061e129-7a7b-4a66-833e-6c778928f97d'), img('99.jpg')],
    description: 'A reusable silicone sleeve with an elephant-style design. Wash with mild soap and warm water before and after every use.',
    note: SLEEVE_NOTE,
  }),
  p({
    sort: 6, handle: 'premium-belt', sku: 'RMD-PBLT', title: 'Premium Belt', category: 'silicone-condoms', price: 1899, mrp: 5499,
    images: [tmp('8c7490f0-a853-4a85-831d-7e34febc913e'), tmp('63a30a52-36b9-4f2d-9d3a-158aba5f0d05'), tmp('063bd7a4-1255-4584-ab7d-6fce1ae30c5a', 'png'), tmp('9063c259-54ce-4c00-ad7f-c8908b421bff')],
    description: 'Our premium belt-style silicone sleeve. Wash with mild soap and warm water before and after every use.',
    note: SLEEVE_NOTE,
  }),
  p({
    sort: 7, handle: 'vibrator', sku: 'RMD-VIB', title: 'Vibrator', category: 'massagers-toys', price: 1199, mrp: 3499,
    images: [tmp('9f015f6f-00cf-48f6-9a81-f74d1141148e'), tmp('306d4e7a-9e12-49ec-9445-c11cd2a4aaa9'), tmp('574f8b86-b99a-4d1d-ba9b-486c69c47d08'), tmp('72176b5a-9da8-4db5-a075-8704378fe1a1'), tmp('ee0dcf6b-660f-47fc-90cc-79fd953a8dc5')],
    description: 'A personal massager for relaxation and pleasure. Clean it after every use and follow the care card inside the box.',
  }),
  p({
    sort: 8, handle: 'torch', oldHandles: ['untitled-17sept_14-08'], sku: 'RMD-TRC', title: 'Torch', category: 'massagers-toys', price: 2999, mrp: 5499,
    images: [tmp('105c2ee5-c8ed-474b-9ad7-0804d00bfcf4'), tmp('597e6b8d-7400-49d8-b71f-17d5912a359b'), tmp('a7688275-e1a5-4e40-b00c-676a96d92e13'), tmp('2953a304-d2d9-406a-a406-b838f117bb61')],
    description: 'A torch-style personal pleasure product for men. Clean it after every use and follow the care card inside the box.',
  }),
  p({
    sort: 9, handle: 'dildo-for-women', oldHandles: ['dildo-for-girls'], sku: 'RMD-DLD', title: 'Dildo for Women', category: 'massagers-toys', price: 2500, mrp: 4999,
    available: false, featured: false,
    images: [tmp('78585a19-04f0-45c3-8909-54f69ad05fc0'), tmp('f272ccbc-5355-4b11-9fa1-5e14b8fb4829')],
    description: 'A personal pleasure product for women. Clean it after every use and follow the care card inside the box.',
    optionName: 'Size',
    variants: [{ id: '4-to-12', title: '4 to 12', price: 2500, mrp: 4999, available: false }],
  }),
  p({
    sort: 10, handle: 'penis-ring', oldHandles: ['pennis-ring'], sku: 'RMD-RNG', title: 'Penis Ring', category: 'rings-more', price: 699, mrp: 1999,
    images: [tmp('7c29418d-5f38-42f8-b7bd-16c7f0886735'), tmp('a368c215-c5ad-4689-a6c6-9a272df51b19')],
    description: 'A comfort-fit ring for men. Wash with mild soap and warm water before and after every use.',
  }),
];

export const DEFAULT_SETTINGS = {
  storeName: 'RMD Herbal',
  founderName: 'Dr. Malik',
  founderImage: img('WhatsApp_Image_2025-09-28_at_15.30.35_8e726623.jpg'),
  heroImage: img('WhatsApp_Image_2025-09-28_at_15.30.35_8e726623.jpg'),
  phone: '9412572226',
  whatsapp: '919412572226',
  email: 'furqanmalik5600@gmail.com',
  returnAddress: '',
  notifyEmail: 'furqanmalik5600@gmail.com',
  announcement: 'Flat 20% off your first order',
  deliveryText: 'Delivered in 3–7 working days',
  // Money rules (₹). All checked again on the server when an order is placed.
  shippingFee: 0,
  freeShippingAbove: 0,
  codFee: 0,
  minOrder: 0,
  firstOrderDiscount: { enabled: true, percent: 20, maxAmount: 0 },
  // Fake-order protection
  maxOrdersPerPhonePerDay: 3,
  maxOrdersPerIpPerHour: 8,
  maxQtyPerItem: 10,
  blockedPhones: [],
  blockedPincodes: [],
  storeOpen: true,
  closedMessage: 'We are not taking new orders right now. Please check back soon.',
  // Shipping
  discreetName: 'Personal Care Product',
  useDiscreetName: true,
  parcelWeightKg: 0.3,
  parcelLength: 15,
  parcelBreadth: 12,
  parcelHeight: 6,
  shiprocketPickup: 'Primary',
  // Tracking
  metaPixelId: '1524667808746222',
  categories: SEED_CATEGORIES,
};

export const PUBLIC_SETTING_KEYS = [
  'storeName', 'founderName', 'founderImage', 'heroImage', 'phone', 'whatsapp', 'email', 'announcement', 'deliveryText',
  'shippingFee', 'freeShippingAbove', 'codFee', 'minOrder', 'firstOrderDiscount', 'maxQtyPerItem', 'storeOpen', 'closedMessage',
  'metaPixelId', 'categories',
];
