// Site configuration. Edit REPO_URL once the public GitHub repository exists.
export const REPO_URL = "https://github.com/kanishk208/Vyoma";

// Image surveys offered in the sky view (HiPS IDs served by the CDS network).
export const SURVEYS = [
  { key: "dss", short: "Visible", id: "CDS/P/DSS2/color", label: "DSS2 optical color", credit: "DSS2 · STScI/NASA, colored by CDS" },
  { key: "mellinger", short: "Milky Way", id: "CDS/P/Mellinger/color", label: "Mellinger all-sky", credit: "Mellinger all-sky panorama · Axel Mellinger" },
  { key: "panstarrs", short: "Pan-STARRS", id: "CDS/P/PanSTARRS/DR1/color-z-zg-g", label: "Pan-STARRS DR1", credit: "Pan-STARRS1 · STScI (northern sky)" },
  { key: "legacy", short: "Legacy", id: "CDS/P/DESI-Legacy-Surveys/DR10/color", label: "DESI Legacy Surveys DR10", credit: "DESI Legacy Imaging Surveys DR10" },
  { key: "euclid", short: "Euclid", id: "CDS/P/Euclid/Q1/color", label: "Euclid Q1", credit: "ESA/Euclid/Euclid Consortium/NASA, Q1-2025 · CC BY-NC 3.0 IGO",
    fly: { ra: 269.7329, dec: 66.0177, fov: 10 } },
  { key: "2mass", short: "Infrared", id: "CDS/P/2MASS/color", label: "2MASS near-infrared", credit: "2MASS · UMass/IPAC-Caltech/NASA/NSF" },
  { key: "planck", short: "Microwave", id: "CDS/P/PLANCK/R2/HFI/color", label: "Planck HFI", credit: "Planck HFI · ESA/Planck Collaboration" },
];

export const CUTOUT_SURVEY = "CDS/P/DSS2/color";
