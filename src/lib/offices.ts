export interface OfficeLocation {
  id: string;
  label: string;
  city: string;
  state: string;
  address: string;
}

export const OFFICE_LOCATIONS: OfficeLocation[] = [
  {
    id: "mumbai-hq",
    label: "Mumbai · HQ (Thane, Maharashtra)",
    city: "Mumbai / Thane",
    state: "Maharashtra",
    address:
      "1st Floor, C Wing, MBC Tech Park,\nMBC Compound, Sainath Nagar,\nKasarvadavli, Ghodbunder Road, Thane West,\nMumbai - 400615, Maharashtra, India",
  },
  {
    id: "kochi",
    label: "Kochi (Kerala)",
    city: "Kochi",
    state: "Kerala",
    address:
      "32/15778, Springs Cascade, Opp. EMC Hospital,\nPeringatt Road, Palarivattom,\nErnakulam - 682025, Kerala, India",
  },
  {
    id: "hyderabad",
    label: "Hyderabad (Telangana)",
    city: "Hyderabad",
    state: "Telangana",
    address:
      "4th Floor, House Bearing No: 8-4-369/1/1/2,\nHemavathi Nagar, Meter Factory Road,\nErragadda, Hyderabad - 500018, Telangana, India",
  },
  {
    id: "indore",
    label: "Indore (Madhya Pradesh)",
    city: "Indore",
    state: "Madhya Pradesh",
    address:
      "101, A, Trade Centre, 18th, South Tukoganj,\nNear Crown Plaza Hotel,\nIndore - 452001, Madhya Pradesh, India",
  },
  {
    id: "kolkata",
    label: "Kolkata (West Bengal)",
    city: "Kolkata",
    state: "West Bengal",
    address:
      "2nd Floor, Unit No ASO 228, Bharti Astra Tower,\nRajarhat, Newtown,\nKolkata - 700156, West Bengal, India",
  },
  {
    id: "bengaluru",
    label: "Bengaluru (Karnataka)",
    city: "Bengaluru",
    state: "Karnataka",
    address:
      "101, Flat No. 003, NGR Patel Paradise,\nGround Floor, Wasa Layout, Doddanekkundi,\nBangalore - 560037, Karnataka, India",
  },
  {
    id: "chennai",
    label: "Chennai (Tamil Nadu)",
    city: "Chennai",
    state: "Tamil Nadu",
    address:
      "No. 1/181 A, Bajanai Kovil Street,\nInjambakkam,\nChennai - 600115, Tamil Nadu, India",
  },
  {
    id: "noida",
    label: "Noida (Uttar Pradesh)",
    city: "Noida",
    state: "Uttar Pradesh",
    address:
      "Office No. 201, Block -A, Plot No. 82,\nSector - 63,\nNoida - 201307, Uttar Pradesh, India",
  },
  {
    id: "ahmedabad",
    label: "Ahmedabad (Gujarat)",
    city: "Ahmedabad",
    state: "Gujarat",
    address:
      "Office No 39 S.F, J B Tower, Opp Doordarshan Kendra,\nDrive In Road, Thaltej,\nAhmedabad - 380054, Gujarat, India",
  },
  {
    id: "pune",
    label: "Pune (Maharashtra)",
    city: "Pune",
    state: "Maharashtra",
    address:
      "No. 145, The Capital Commercial Building,\nNear Mega Center, Pune-Solapur Road,\nMagarpatta Chowk, Hadapsar,\nPune - 411028, Maharashtra, India",
  },
  {
    id: "goa",
    label: "Goa (Panjim)",
    city: "Goa",
    state: "Goa",
    address:
      "House No M-53/11, Flat No: S-Iv,\nSoares Apts., Mollar Corlim,\nPanjim - 403110, Goa, India",
  },
  {
    id: "bhubaneswar",
    label: "Bhubaneswar (Odisha)",
    city: "Bhubaneswar",
    state: "Odisha",
    address:
      "Plot No. A/114, Sahid Nagar, Janpath Road,\nNear BMC Bhawani Mall, Saheed Nagar,\nBhubaneswar - 751007, Odisha, India",
  },
];

export const DEFAULT_OFFICE_ID = "mumbai-hq";

export function getOfficeById(id?: string | null): OfficeLocation {
  return (
    OFFICE_LOCATIONS.find((o) => o.id === id) || OFFICE_LOCATIONS[0]
  );
}
