// Synchronized reference bundle mirrored directly from shared/fixtures/reference_genes.json
import refJson from "../../../shared/fixtures/reference_genes.json";

export const REF_VERSIONS = refJson.versions;
export const ACMG_SF_V33_GENES = new Set<string>(refJson.acmg_sf_v33_genes);
export const CHIP_TIER1_GENES = new Set<string>(refJson.chip_tier1_genes);
export const CHIP_CONTEXT_GENES = new Set<string>(refJson.chip_context_genes);
export const BONA_FIDE_TSG_GENES = new Set<string>(refJson.bona_fide_tsg_genes);
export const ONCOGENE_GENES = new Set<string>(refJson.oncogene_genes);
export const GENE_CONSTRAINTS = refJson.gene_constraints as Record<
  string,
  { chrom: string; loeuf_v4: number | null; loeuf_v2: number | null; pli: number; missense_z: number; decile: number; mane: string }
>;

export function getCancerGeneRole(gene: string): "TSG" | "Oncogene" | "Dual" | "None" {
  const g = gene.toUpperCase();
  const isTsg = BONA_FIDE_TSG_GENES.has(g);
  const isOnc = ONCOGENE_GENES.has(g);
  if (isTsg && isOnc) return "Dual";
  if (isTsg) return "TSG";
  if (isOnc) return "Oncogene";
  return "None";
}
