/**
 * Ratios financiers BCE / INPI — jeu « ratios_inpi_bce » (DGE) sur data.economie.gouv.fr (Opendatasoft, Explore API v2.1).
 * Source : comptes annuels déposés (RNCS, INPI), traités par la DNUM du ministère du Travail (base commune entreprise).
 * Doc : métadonnées du jeu https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/ratios_inpi_bce
 * (formules de chaque ratio par type de bilan C/K/S, en codes de la liasse). Accès libre, Licence Ouverte 2.0.
 */
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { json, prune, readOnly } from "../format.js";
import { request } from "../http.js";

const DATASET = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/ratios_inpi_bce";
const SERVICE = "Ratios financiers BCE/INPI (data.economie.gouv.fr)";
const SOURCE = "Ratios financiers BCE/INPI (DGE, comptes déposés au RNCS/INPI), data.economie.gouv.fr, Licence Ouverte 2.0";
const TYPES: Record<string, string> = { C: "complet", S: "simplifié", K: "consolidé" };

export function registerFinances(server: McpServer) {
  server.registerTool(
    "finances_ratios",
    {
      title: "Ratios financiers d'une entreprise (comptes déposés)",
      description:
        "Ratios financiers par exercice d'une entreprise (SIREN), calculés par l'État à partir des comptes annuels déposés au greffe (RNCS, INPI) : " +
        "chiffre d'affaires, marge brute, EBE, résultat d'exploitation (ebit), résultat net, taux d'endettement, liquidité, autonomie financière, vétusté, " +
        "CAF/CA, capacité de remboursement, BFR d'exploitation, délais clients et fournisseurs, rotation des stocks. Montants en euros ; ratios en % ou en jours. " +
        "Indique le type de bilan (complet, simplifié, consolidé) et la confidentialité du dépôt. formules=true renvoie la formule officielle de chaque ratio (codes de la liasse). " +
        "Absence de résultat : comptes non déposés, confidentiels ou pas encore traités — ne pas l'interpréter comme un signal défavorable. Sans clé.",
      inputSchema: z.strictObject({
        siren: z.string().regex(/^\d{3}\s?\d{3}\s?\d{3}$/, "SIREN à 9 chiffres"),
        exercices: z.number().int().min(1).max(20).default(5).describe("Nombre d'exercices, du plus récent au plus ancien"),
        formules: z.boolean().default(false),
      }),
      annotations: readOnly,
    },
    async (a, ctx) => {
      const siren = a.siren.replace(/\s/g, "");
      const d = await request<{ total_count: number; results: Array<Record<string, unknown>> }>(`${DATASET}/records`, {
        service: SERVICE,
        query: { where: `siren="${siren}"`, order_by: "date_cloture_exercice desc", limit: a.exercices },
        signal: ctx.mcpReq.signal,
      });
      const exercices = d.results.map(({ siren: _s, type_bilan, confidentiality, ...r }) =>
        prune({ ...r, type_bilan: TYPES[String(type_bilan)] ?? type_bilan, confidentialite: confidentiality }),
      );
      let formules: Record<string, string> | undefined;
      if (a.formules) {
        const meta = await request<{ fields: Array<{ name: string; description?: string | null }> }>(DATASET, { service: SERVICE, signal: ctx.mcpReq.signal });
        formules = Object.fromEntries(meta.fields.filter((f) => f.description).map((f) => [f.name, String(f.description).replace(/\s*\n\s*/g, " ")]));
      }
      return json({
        source: SOURCE,
        siren,
        exercices_disponibles: d.total_count,
        exercices,
        ...(exercices.length ? {} : { message: "Aucun ratio publié pour ce SIREN : comptes non déposés, confidentiels, ou pas encore intégrés au jeu de données." }),
        ...(formules ? { formules } : {}),
      });
    },
  );
}
