import type { TaxType } from "@/utils/taxRates";

export type Category =
  | "Star"
  | "Core"
  | "Strategic Growth Drivers"
  | "Non-Strategic"
  | "Complementary"
  | "Commodity";

export const CATEGORIES: Category[] = [
  "Star",
  "Core",
  "Strategic Growth Drivers",
  "Non-Strategic",
  "Complementary",
  "Commodity",
];

export interface CategoryDiscountRates {
  Cash: number;
  BG: number;
  Credit: number;
}

export const DEFAULT_CATEGORY_DISCOUNTS: Record<Category, CategoryDiscountRates> = {
  Star: { Cash: 9.25, BG: 8.00, Credit: 6.75 },
  Core: { Cash: 9.25, BG: 8.00, Credit: 6.75 },
  "Strategic Growth Drivers": { Cash: 10.25, BG: 9.00, Credit: 7.75 },
  "Non-Strategic": { Cash: 8.85, BG: 7.60, Credit: 6.35 },
  Complementary: { Cash: 8.80, BG: 7.60, Credit: 6.35 },
  Commodity: { Cash: 8.85, BG: 7.60, Credit: 6.35 },
};

export interface Product {
  code: string;
  name: string;
  category: Category;
  packSize: string;
  pricePerPack: number;
  taxType?: TaxType;
  archived?: boolean;
  unitSize?: string;
  baseName?: string;
  lastPriceUpdate?: string;
}

export const DEFAULT_PRODUCTS: Product[] = [
  { code: "23814", name: "Actara WG 24gm",              category: "Non-Strategic",          packSize: "100",  pricePerPack: 500   },
  { code: "58825", name: "Ally Max 28.6% SG 14 gm",     category: "Core",                   packSize: "120",  pricePerPack: 1150  },
  { code: "52672", name: "Ally Max 28.6% SG 42 gm",     category: "Core",                   packSize: "10",   pricePerPack: 3300  },
  { code: "63591", name: "Amistar Top 200ml",            category: "Core",                   packSize: "20",   pricePerPack: 1550  },
  { code: "64391", name: "Amistar Top 600 ml",           category: "Core",                   packSize: "12",   pricePerPack: 4400  },
  { code: "65788", name: "AMPLIGO",                      category: "Star",                   packSize: "20",   pricePerPack: 2800  },
  { code: "45059", name: "Axial XL 050 EC 1 Lt",        category: "Core",                   packSize: "12",   pricePerPack: 4700  },
  { code: "45060", name: "Axial XL 050 EC 330 ml",      category: "Core",                   packSize: "20",   pricePerPack: 1650  },
  { code: "73285", name: "Bifenthrin lt",                category: "Commodity",              packSize: "12",   pricePerPack: 3000  },
  { code: "63048", name: "BROMOXYNIL + MCPA 1 Lt",      category: "Non-Strategic",          packSize: "12",   pricePerPack: 3650  },
  { code: "40185", name: "Celest 100 FS 1 Lt",          category: "Non-Strategic",          packSize: "20",   pricePerPack: 3400  },
  { code: "70646", name: "Chlorpyrifos",                 category: "Commodity",              packSize: "12",   pricePerPack: 2500  },
  { code: "64148", name: "Copper Oxychloride 50 WP",    category: "Non-Strategic",          packSize: "20",   pricePerPack: 1750  },
  { code: "76440", name: "Cruiser 350 FS 100 ml",       category: "Core",                   packSize: "20",   pricePerPack: 1100  },
  { code: "40077", name: "Cultar 250 SC Lt",             category: "Complementary",          packSize: "12",   pricePerPack: 4500  },
  { code: "49600", name: "Curacron 500 EC 1 Lt",        category: "Non-Strategic",          packSize: "12",   pricePerPack: 3300  },
  { code: "64943", name: "Dragon 400 gm",                category: "Commodity",              packSize: "20",   pricePerPack: 1400  },
  { code: "42465", name: "Dual Gold 5 Lt",              category: "Core",                   packSize: "4",    pricePerPack: 19000 },
  { code: "42468", name: "Dual Gold 800 ml",            category: "Core",                   packSize: "12",   pricePerPack: 3200  },
  { code: "69031", name: "Dumei 50% WG",                category: "Commodity",              packSize: "20",   pricePerPack: 4500  },
  { code: "43747", name: "Dynasty CST 125 FS 30 ml",   category: "Complementary",          packSize: "20",   pricePerPack: 400   },
  { code: "70029", name: "Elestel Neo",                  category: "Commodity",              packSize: "20",   pricePerPack: 3700  },
  { code: "51462", name: "Enrich 2 kg",                 category: "Core",                   packSize: "4",    pricePerPack: 650   },
  { code: "88779", name: "Enrich 8 kg",                 category: "Core",                   packSize: "2",    pricePerPack: 4500  },
  { code: "64837", name: "GENGWEI 1 LT",                category: "Commodity",              packSize: "12",   pricePerPack: 2300  },
  { code: "69937", name: "Glyphosate 480 SL",           category: "Commodity",              packSize: "12",   pricePerPack: 2000  },
  { code: "76471", name: "Imidacloprid 20 SL 500 ml",  category: "Commodity",              packSize: "20",   pricePerPack: 2000  },
  { code: "87833", name: "Incipio 120ml",               category: "Strategic Growth Drivers", packSize: "20", pricePerPack: 4300  },
  { code: "80280", name: "Isabion 500ml",               category: "Star",                   packSize: "20",   pricePerPack: 2000  },
  { code: "80279", name: "Isabion lt",                  category: "Star",                   packSize: "12",   pricePerPack: 3900  },
  { code: "51886", name: "Karate 025 EC 1 Lt",         category: "Non-Strategic",          packSize: "12",   pricePerPack: 3400  },
  { code: "51889", name: "Karate 025 EC 250 ml",       category: "Non-Strategic",          packSize: "20",   pricePerPack: 950   },
  { code: "52432", name: "Knockout 25SP 100 gm",       category: "Commodity",              packSize: "30",   pricePerPack: 1100  },
  { code: "42898", name: "Logran 16 gm",               category: "Complementary",          packSize: "20",   pricePerPack: 600   },
  { code: "35274", name: "Match 050 EC 1 Lt",          category: "Core",                   packSize: "12",   pricePerPack: 3700  },
  { code: "35276", name: "Match 050 EC 200 ml",        category: "Core",                   packSize: "20",   pricePerPack: 900   },
  { code: "68454", name: "Miravis Duo 200SC 200ml",    category: "Star",                   packSize: "20",   pricePerPack: 1700  },
  { code: "67617", name: "Miravis Duo 200SC 400ml",    category: "Star",                   packSize: "20",   pricePerPack: 3300  },
  { code: "64385", name: "Naya NPK 1 Kg",              category: "Commodity",              packSize: "10",   pricePerPack: 1100  },
  { code: "64386", name: "Naya NPK 8 Kg",              category: "Commodity",              packSize: "8",    pricePerPack: 6000  },
  { code: "62904", name: "Naya Potash 1 Lt",           category: "Commodity",              packSize: "12",   pricePerPack: 1750  },
  { code: "72454", name: "Naya Potash 5lt",            category: "Commodity",              packSize: "4",    pricePerPack: 8800  },
  { code: "90293", name: "Naya Sop",                   category: "Commodity",              packSize: "1",    pricePerPack: 11500 },
  { code: "64867", name: "Naya Zinc Plus 3 Kg",        category: "Commodity",              packSize: "5",    pricePerPack: 2500  },
  { code: "70526", name: "Orondis Opti 40.6 SC 400ml", category: "Star",                  packSize: "20",   pricePerPack: 1600  },
  { code: "71355", name: "Pendimethalin",               category: "Commodity",              packSize: "12",   pricePerPack: 1500  },
  { code: "68438", name: "Plenum 50 wg 120 gm",        category: "Core",                   packSize: "30",   pricePerPack: 1500  },
  { code: "42140", name: "Plenum 50 WG 80 gm",         category: "Core",                   packSize: "60",   pricePerPack: 800   },
  { code: "71391", name: "Polo 500 SC 1 Lt",           category: "Core",                   packSize: "12",   pricePerPack: 7300  },
  { code: "71360", name: "Polo 500 SC 200 ml",         category: "Core",                   packSize: "20",   pricePerPack: 1550  },
  { code: "49534", name: "Polytrin C 440 EC 1 Lt",     category: "Core",                   packSize: "12",   pricePerPack: 3800  },
  { code: "49536", name: "Polytrin C 440 EC 500 ml",   category: "Core",                   packSize: "20",   pricePerPack: 2000  },
  { code: "20587", name: "Primextra Gold 400 ml",       category: "Core",                   packSize: "20",   pricePerPack: 850   },
  { code: "41132", name: "Primextra Gold 800 ml",       category: "Core",                   packSize: "12",   pricePerPack: 1050  },
  { code: "61814", name: "Proclaim 019 EC 1 Lt",        category: "Non-Strategic",          packSize: "12",   pricePerPack: 5700  },
  { code: "61815", name: "Proclaim 019 Ec 200 ml",      category: "Non-Strategic",          packSize: "20",   pricePerPack: 1300  },
  { code: "65269", name: "Promix 1 Lt",                 category: "Commodity",              packSize: "12",   pricePerPack: 1200  },
  { code: "65572", name: "Pyriproxifen 108 EC 1 Lt",   category: "Commodity",              packSize: "12",   pricePerPack: 3500  },
  { code: "63662", name: "Quantis 800 ml",              category: "Star",                   packSize: "12",   pricePerPack: 1600  },
  { code: "36572", name: "Revus 240 ml",                category: "Non-Strategic",          packSize: "20",   pricePerPack: 2500  },
  { code: "64782", name: "Revus 960 ml",                category: "Non-Strategic",          packSize: "20",   pricePerPack: 9400  },
  { code: "87071", name: "Revus Start Pepite",          category: "Star",                   packSize: "30",   pricePerPack: 2950  },
  { code: "36412", name: "Rifit 400 ml",                category: "Core",                   packSize: "20",   pricePerPack: 1300  },
  { code: "60713", name: "Score 250 ml",                category: "Core",                   packSize: "20",   pricePerPack: 1800  },
  { code: "88217", name: "Simodis 280ml",               category: "Strategic Growth Drivers", packSize: "20", pricePerPack: 5500  },
  { code: "63719", name: "Solvigo 108 SC 1 Lt",        category: "Core",                   packSize: "12",   pricePerPack: 4000  },
  { code: "62112", name: "Solvigo 108 SC 500 ml",      category: "Core",                   packSize: "20",   pricePerPack: 2100  },
  { code: "27731", name: "Thiovit Jet 1 Kg",           category: "Core",                   packSize: "10",   pricePerPack: 1150  },
  { code: "64002", name: "Thiovit Jet 8 Kg",           category: "Core",                   packSize: "2",    pricePerPack: 8500  },
  { code: "64424", name: "Tilt 1 Lt",                  category: "Core",                   packSize: "12",   pricePerPack: 4800  },
  { code: "61280", name: "Tilt 200 ml",                category: "Core",                   packSize: "20",   pricePerPack: 1100  },
  { code: "17768", name: "Topas 1 Lt",                 category: "Complementary",          packSize: "12",   pricePerPack: 6500  },
  { code: "17769", name: "Topas 250 ml",               category: "Complementary",          packSize: "20",   pricePerPack: 1800  },
  { code: "68706", name: "Vibrance Duo 050FS",         category: "Star",                   packSize: "20",   pricePerPack: 1150  },
  { code: "52582", name: "Virtako 0.6 GR 4 Kg",       category: "Core",                   packSize: "4",    pricePerPack: 1550  },
  { code: "68437", name: "Virtako 0.6 GR 8 Kg",       category: "Core",                   packSize: "2",    pricePerPack: 2950  },
  { code: "65648", name: "Virtako 40 WG 40 gm",       category: "Core",                   packSize: "60",   pricePerPack: 1250  },
  { code: "71000", name: "Virtako 40 WG 80 gm",       category: "Core",                   packSize: "30",   pricePerPack: 2400  },
  { code: "52206", name: "Voliam Flexi 300 SC 80 ml", category: "Core",                   packSize: "20",   pricePerPack: 1250  },
  { code: "73449", name: "Walter Super",               category: "Commodity",              packSize: "20",   pricePerPack: 1350  },
  { code: "66499", name: "Winsta 30% WP 100gm",       category: "Commodity",              packSize: "20",   pricePerPack: 850   },
  { code: "71630", name: "Winsta 30% WP 90gm",        category: "Commodity",              packSize: "50",   pricePerPack: 1400  },
];

export const CATEGORY_COLORS: Record<Category, { bg: string; text: string; dot: string }> = {
  Star: { bg: "#F4EFE2", text: "#8A6D1B", dot: "#B89535" },
  Core: { bg: "#EAF0F6", text: "#2C527A", dot: "#4A78A8" },
  "Strategic Growth Drivers": { bg: "#E9F2EC", text: "#355E3B", dot: "#4f7942" },
  "Non-Strategic": { bg: "#F4EAEF", text: "#7A3452", dot: "#A35274" },
  Complementary: { bg: "#EFEBF5", text: "#5A3E7A", dot: "#7A5BA0" },
  Commodity: { bg: "#EFECE9", text: "#5C4E46", dot: "#857369" },
};

export const CATEGORY_COLORS_DARK: Record<Category, { bg: string; text: string; dot: string }> = {
  Star: { bg: "#2B2416", text: "#D9BD6C", dot: "#B89535" },
  Core: { bg: "#172330", text: "#8BB0D6", dot: "#4A78A8" },
  "Strategic Growth Drivers": { bg: "#17261B", text: "#8BB892", dot: "#4f7942" },
  "Non-Strategic": { bg: "#2B1822", text: "#D18CA9", dot: "#A35274" },
  Complementary: { bg: "#221A30", text: "#B69CD6", dot: "#7A5BA0" },
  Commodity: { bg: "#24201D", text: "#B8ACA5", dot: "#857369" },
};
